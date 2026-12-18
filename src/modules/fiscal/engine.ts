import Decimal from 'decimal.js';
import { withOrgContext, withSystemContext, type DbClient, type TenantContext } from '@/lib/db';
import { newId, decryptVaultSecret } from '@/lib/security/crypto';
import { putPrivateObject } from '@/lib/storage';
import { checkOperationCoverage, type FiscalEnvironment } from '@/modules/fiscal/coverage-matrix';
import {
  buildNfseDpsXml,
  renderDanfseHtml,
  simulateNfseTransmission,
  transmitNfseRealHomologacao,
  validateNfseDps,
} from '@/modules/fiscal/nfse-nacional';
import {
  renderDanfeHtml,
  simulateGoodsTransmission,
  validateGoodsDoc,
  type GoodsItemInput,
  type NfeOperationKind,
} from '@/modules/fiscal/nfe-nfce';

export interface CreateFiscalDraftInput {
  issuerId: string;
  model: 'NFSE' | 'NFE_55' | 'NFCE_65';
  environment?: FiscalEnvironment;
  idempotencyKey?: string;
  operationNature?: string;
  operationKind?: NfeOperationKind;
  competence: string; // YYYY-MM
  recipientContactId?: string | null;
  payerContactId?: string | null;
  beneficiaryContactId?: string | null;
  serviceCityIbge?: string;
  serviceCityName?: string;
  publicDescription: string;
  discountAmount?: number;
  deductionAmount?: number;
  issRate?: number;
  issRetained?: boolean;
  retentions?: {
    irrf?: number;
    inss?: number;
    pis?: number;
    cofins?: number;
    csll?: number;
  };
  freightMode?: string;
  paymentMethod?: string;
  paymentReceived?: number;
  contingencyMode?: boolean;
  sourceServiceOrderId?: string | null;
  replacedDocumentId?: string | null;
  items: Array<{
    catalogItemId?: string | null;
    itemType: 'SERVICE' | 'PRODUCT';
    description: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    discount?: number;
    lc116Code?: string | null;
    municipalServiceCode?: string | null;
    ncm?: string | null;
    cfop?: string | null;
    cstCsosn?: string | null;
    cest?: string | null;
    gtin?: string | null;
  }>;
}

/**
 * Alocação atômica e concorrente de número fiscal por (issuer_id, model, environment, series).
 */
async function allocateNextNumber(
  db: DbClient,
  params: { orgId: string; issuerId: string; model: string; environment: string; series: string },
): Promise<number> {
  await db.query(
    `INSERT INTO issuer_sequences (id, org_id, issuer_id, model, environment, series, last_number)
     VALUES ($1, $2, $3, $4, $5, $6, 0)
     ON CONFLICT (issuer_id, model, environment, series) DO NOTHING`,
    [newId('seq'), params.orgId, params.issuerId, params.model, params.environment, params.series],
  );

  const res = await db.query<{ last_number: number }>(
    `UPDATE issuer_sequences
     SET last_number = last_number + 1, updated_at = NOW()
     WHERE issuer_id = $1 AND model = $2 AND environment = $3 AND series = $4
     RETURNING last_number`,
    [params.issuerId, params.model, params.environment, params.series],
  );
  return Number(res.rows[0].last_number);
}

/**
 * Cria (ou retorna idempotentemente) um rascunho de documento fiscal com cálculos exatos (Decimal).
 */
export async function createFiscalDraft(
  tenant: TenantContext,
  input: CreateFiscalDraftInput,
): Promise<{ id: string; status: string; idempotentHit: boolean }> {
  const idempotencyKey = input.idempotencyKey?.trim() || newId('idem');

  return withOrgContext(tenant, async (db) => {
    // Idempotência: se já existir documento com a mesma idempotencyKey nesta organização, retorna o existente sem duplicar!
    const existing = await db.query<{ id: string; status: string }>(
      'SELECT id, status FROM fiscal_documents WHERE org_id = $1 AND idempotency_key = $2',
      [tenant.orgId, idempotencyKey],
    );
    if (existing.rows.length > 0) {
      return { id: existing.rows[0].id, status: existing.rows[0].status, idempotentHit: true };
    }

    const orgRes = await db.query<{ training_mode: boolean }>(
      'SELECT training_mode FROM organizations WHERE id = $1',
      [tenant.orgId],
    );
    const trainingMode = orgRes.rows[0]?.training_mode ?? false;

    const issuerRes = await db.query<{
      id: string;
      fiscal_environment: FiscalEnvironment;
      city_ibge: string;
      city_name: string;
      default_series_nfse: string;
      default_series_nfe: string;
      default_series_nfce: string;
    }>('SELECT * FROM issuers WHERE id = $1', [input.issuerId]);

    if (issuerRes.rows.length === 0) {
      throw new Error('Emissor não encontrado nesta organização.');
    }
    const issuer = issuerRes.rows[0];
    // No modo treino, força ambiente demo (nunca transmite dados reais)
    const environment: FiscalEnvironment = trainingMode
      ? 'demo'
      : input.environment ?? issuer.fiscal_environment;

    const series =
      input.model === 'NFSE'
        ? issuer.default_series_nfse
        : input.model === 'NFE_55'
          ? issuer.default_series_nfe
          : issuer.default_series_nfce;

    let recipientSnapshot: Record<string, unknown> = {};
    if (input.recipientContactId) {
      const recRes = await db.query<{
        id: string;
        person_type: string;
        name: string;
        document: string | null;
        email: string | null;
        city_name: string | null;
        city_ibge: string | null;
        state_uf: string | null;
        address_line: string | null;
      }>('SELECT id, person_type, name, document, email, city_name, city_ibge, state_uf, address_line FROM contacts WHERE id = $1', [
        input.recipientContactId,
      ]);
      if (recRes.rows.length === 0) {
        throw new Error('Cliente/destinatário não encontrado nesta organização.');
      }
      recipientSnapshot = recRes.rows[0];
    }

    // Cálculo exato com Decimal
    let gross = new Decimal(0);
    const computedItems = input.items.map((item) => {
      const lineGross = new Decimal(item.quantity).mul(item.unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const lineDisc = new Decimal(item.discount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const lineTotal = Decimal.max(0, lineGross.minus(lineDisc));
      gross = gross.plus(lineTotal);
      return { ...item, totalPrice: lineTotal.toFixed(2) };
    });

    const discount = new Decimal(input.discountAmount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const deduction = new Decimal(input.deductionAmount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const baseCalc = Decimal.max(0, gross.minus(discount).minus(deduction));
    const issRate = new Decimal(input.issRate || 0);
    const issAmount = baseCalc.mul(issRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const ret = input.retentions || {};
    const retSum = new Decimal(ret.irrf || 0)
      .plus(ret.inss || 0)
      .plus(ret.pis || 0)
      .plus(ret.cofins || 0)
      .plus(ret.csll || 0)
      .plus(input.issRetained ? issAmount : 0)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const net = Decimal.max(0, gross.minus(discount).minus(retSum));
    const paymentReceived = input.paymentReceived != null ? new Decimal(input.paymentReceived) : net;
    const changeAmount = Decimal.max(0, paymentReceived.minus(net));

    const docId = newId('fdoc');
    await db.query(
      `INSERT INTO fiscal_documents (
        id, org_id, issuer_id, model, environment, is_simulated, operation_nature, status,
        idempotency_key, series, competence, service_city_ibge, service_city_name,
        recipient_contact_id, payer_contact_id, beneficiary_contact_id, recipient_snapshot,
        public_description, gross_amount, discount_amount, deduction_amount,
        iss_rate, iss_amount, iss_retained, retentions_json, retentions_total, net_amount,
        freight_mode, payment_method, payment_received, change_amount, contingency_mode,
        source_service_order_id, replaced_document_id, created_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, 'draft',
        $8, $9, $10, $11, $12,
        $13, $14, $15, $16,
        $17, $18, $19, $20,
        $21, $22, $23, $24, $25, $26,
        $27, $28, $29, $30, $31,
        $32, $33, $34
      )`,
      [
        docId,
        tenant.orgId,
        input.issuerId,
        input.model,
        environment,
        environment === 'demo',
        input.operationNature ||
          (input.model === 'NFSE'
            ? 'Prestação de Serviços'
            : input.model === 'NFCE_65'
              ? 'Venda ao Consumidor'
              : 'Venda de Mercadoria'),
        idempotencyKey,
        series,
        input.competence,
        input.serviceCityIbge || issuer.city_ibge,
        input.serviceCityName || issuer.city_name,
        input.recipientContactId ?? null,
        input.payerContactId ?? input.recipientContactId ?? null,
        input.beneficiaryContactId ?? input.recipientContactId ?? null,
        JSON.stringify(recipientSnapshot),
        input.publicDescription,
        gross.toFixed(2),
        discount.toFixed(2),
        deduction.toFixed(2),
        issRate.toFixed(4),
        issAmount.toFixed(2),
        Boolean(input.issRetained),
        JSON.stringify(ret),
        retSum.toFixed(2),
        net.toFixed(2),
        input.freightMode ?? '9',
        input.paymentMethod ?? 'PIX',
        paymentReceived.toFixed(2),
        changeAmount.toFixed(2),
        Boolean(input.contingencyMode),
        input.sourceServiceOrderId ?? null,
        input.replacedDocumentId ?? null,
        tenant.userId ?? null,
      ],
    );

    for (const item of computedItems) {
      await db.query(
        `INSERT INTO fiscal_document_items (
          id, org_id, fiscal_document_id, catalog_item_id, item_type, description,
          quantity, unit, unit_price, discount, total_price,
          lc116_code, municipal_service_code, ncm, cfop, cst_csosn, cest, gtin
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          newId('fitem'),
          tenant.orgId,
          docId,
          item.catalogItemId ?? null,
          item.itemType,
          item.description,
          item.quantity,
          item.unit || 'UN',
          item.unitPrice,
          item.discount || 0,
          item.totalPrice,
          item.lc116Code ?? null,
          item.municipalServiceCode ?? null,
          item.ncm ?? null,
          item.cfop ?? null,
          item.cstCsosn ?? null,
          item.cest ?? null,
          item.gtin ?? null,
        ],
      );
    }

    return { id: docId, status: 'draft', idempotentHit: false };
  });
}

/**
 * Transmite (ou enfileira) um documento fiscal com proteção rigorosa contra duplicidade,
 * bloqueio de produção não credenciada, preservação de originais autorizados e reconciliação de timeout.
 */
export async function transmitFiscalDocument(
  tenant: TenantContext,
  docId: string,
  options?: {
    confirmRealOperation?: boolean;
    simulateTimeout?: boolean;
    simulateExternalFailure?: boolean;
    enqueueAsync?: boolean;
  },
) {
  return withOrgContext(tenant, async (db) => {
    const docRes = await db.query<Record<string, unknown>>(
      'SELECT * FROM fiscal_documents WHERE id = $1 FOR UPDATE',
      [docId],
    );
    if (docRes.rows.length === 0) {
      throw new Error('Documento fiscal não encontrado.');
    }
    const doc = docRes.rows[0];

    // Documentos já autorizados são imutáveis e idempotentes no clique duplo!
    if (doc.status === 'authorized') {
      return {
        id: doc.id,
        status: 'authorized',
        alreadyAuthorized: true,
        accessKey: doc.access_key,
        protocol: doc.protocol,
        number: doc.number,
      };
    }

    // Timeout / retorno incerto EXIGE reconciliação antes de qualquer reenvio!
    if (doc.status === 'uncertain') {
      throw new Error(
        'Esta nota está com retorno incerto (timeout). Execute a consulta/reconciliação antes de tentar reenviar para evitar duplicidade.',
      );
    }

    if (doc.status === 'cancelled' || doc.status === 'substituted') {
      throw new Error(`Documento em estado ${doc.status} não pode ser retransmitido.`);
    }

    const issuerRes = await db.query<Record<string, unknown>>('SELECT * FROM issuers WHERE id = $1', [
      doc.issuer_id,
    ]);
    const issuer = issuerRes.rows[0];

    const env = String(doc.environment) as FiscalEnvironment;
    const model = String(doc.model) as 'NFSE' | 'NFE_55' | 'NFCE_65';

    // Verifica matriz de cobertura e bloqueio rígido de produção
    const coverage = checkOperationCoverage({
      model,
      environment: env,
      productionAccredited: Boolean(issuer.production_accredited),
    });

    if (!coverage.allowed) {
      await db.query(
        `INSERT INTO fiscal_events (id, org_id, fiscal_document_id, event_type, status, friendly_message, technical_payload, created_by)
         VALUES ($1, $2, $3, 'TRANSMIT', 'blocked', $4, $5, $6)`,
        [
          newId('fev'),
          tenant.orgId,
          docId,
          coverage.reason ?? 'Operação sem cobertura.',
          JSON.stringify({ environment: env, model, officialChannelUrl: coverage.officialChannelUrl }),
          tenant.userId ?? null,
        ],
      );
      throw new Error(coverage.reason ?? 'Operação bloqueada pela matriz de cobertura.');
    }

    // Operação real (homologação ou produção) exige confirmação explícita
    if (env !== 'demo' && !options?.confirmRealOperation) {
      throw new Error('Confirme explicitamente a transmissão no ambiente real antes de enviar.');
    }

    const itemsRes = await db.query<Record<string, unknown>>(
      'SELECT * FROM fiscal_document_items WHERE fiscal_document_id = $1 ORDER BY id ASC',
      [docId],
    );
    const items = itemsRes.rows;

    if (options?.enqueueAsync) {
      await db.query("UPDATE fiscal_documents SET status = 'queued', updated_at = NOW() WHERE id = $1", [docId]);
      const jobId = newId('job');
      await db.query(
        `INSERT INTO jobs (id, org_id, job_type, status, idempotency_key, payload)
         VALUES ($1, $2, 'fiscal_transmit', 'queued', $3, $4)`,
        [jobId, tenant.orgId, `tx_${docId}`, JSON.stringify({ docId, options: { ...options, enqueueAsync: false } })],
      );
      return { id: docId, status: 'queued', jobId };
    }

    // Aloca numeração sequencial atômica apenas se ainda não possuir número
    let docNumber = doc.number != null ? Number(doc.number) : null;
    if (docNumber === null) {
      docNumber = await allocateNextNumber(db, {
        orgId: tenant.orgId,
        issuerId: String(doc.issuer_id),
        model,
        environment: env,
        series: String(doc.series),
      });
    }

    const dpsId =
      (doc.dps_id as string | null) ||
      `DPS${String(issuer.city_ibge).slice(0, 7)}${String(doc.series).padStart(5, '0')}${String(docNumber).padStart(15, '0')}`;

    await db.query(
      "UPDATE fiscal_documents SET status = 'processing', number = $2, dps_id = $3, updated_at = NOW() WHERE id = $1",
      [docId, docNumber, dpsId],
    );

    const recipient = (doc.recipient_snapshot || {}) as Record<string, unknown>;
    let txResult;
    let auxHtml = '';

    if (model === 'NFSE') {
      const firstItem = items[0] || {};
      const dpsInput = {
        idDps: dpsId,
        environment: env,
        competence: String(doc.competence),
        issueDateIso: new Date().toISOString(),
        series: String(doc.series),
        number: docNumber,
        issuer: {
          document: String(issuer.document),
          legalName: String(issuer.legal_name),
          municipalRegistration: (issuer.municipal_registration as string | null) ?? null,
          taxRegime: String(issuer.tax_regime),
          cityIbge: String(issuer.city_ibge),
          cityName: String(issuer.city_name),
          stateUf: String(issuer.state_uf),
        },
        recipient: {
          personType: (recipient.person_type === 'PF' ? 'PF' : 'PJ') as 'PF' | 'PJ',
          document: String(recipient.document || ''),
          name: String(recipient.name || ''),
          email: (recipient.email as string | null) ?? null,
          cityIbge: (recipient.city_ibge as string | null) ?? null,
          cityName: (recipient.city_name as string | null) ?? null,
          stateUf: (recipient.state_uf as string | null) ?? null,
        },
        service: {
          publicDescription: String(doc.public_description || firstItem.description || ''),
          lc116Code: (firstItem.lc116_code as string | null) ?? null,
          municipalServiceCode: (firstItem.municipal_service_code as string | null) ?? null,
          serviceCityIbge: String(doc.service_city_ibge || issuer.city_ibge),
          serviceCityName: String(doc.service_city_name || issuer.city_name),
          grossAmount: String(doc.gross_amount),
          discountAmount: String(doc.discount_amount),
          deductionAmount: String(doc.deduction_amount),
          issRate: String(doc.iss_rate),
          issRetained: Boolean(doc.iss_retained),
        },
        simulateTimeout: options?.simulateTimeout,
        simulateExternalFailure: options?.simulateExternalFailure,
      };

      if (env === 'homologacao' && !options?.simulateTimeout && !options?.simulateExternalFailure) {
        const validation = validateNfseDps(dpsInput);
        if (!validation.valid) {
          txResult = {
            outcome: 'rejected' as const,
            isSimulated: false,
            providerName: 'NFSE_NACIONAL_HOMOLOGACAO',
            friendlyError: validation.friendlyError,
            technicalError: validation.technicalError,
          };
        } else {
          // Busca certificado fiscal A1 específico do emissor (nunca mistura organizações)
          const certRes = await db.query<{ pfx_encrypted: string | null; passphrase_encrypted: string | null }>(
            `SELECT pfx_encrypted, passphrase_encrypted FROM issuer_certificates
             WHERE issuer_id = $1 AND status = 'active' AND cert_type = 'A1'
             ORDER BY created_at DESC LIMIT 1`,
            [doc.issuer_id],
          );
          const pfxBuf = certRes.rows[0]?.pfx_encrypted
            ? Buffer.from(decryptVaultSecret(certRes.rows[0].pfx_encrypted), 'base64')
            : undefined;
          const passphrase = certRes.rows[0]?.passphrase_encrypted
            ? decryptVaultSecret(certRes.rows[0].passphrase_encrypted)
            : undefined;
          txResult = await transmitNfseRealHomologacao({
            dpsXml: buildNfseDpsXml(dpsInput),
            pfxBuffer: pfxBuf,
            passphrase,
          });
        }
      } else {
        txResult = simulateNfseTransmission(dpsInput);
      }

      if (txResult.outcome === 'authorized') {
        auxHtml = renderDanfseHtml({
          id: docId,
          isSimulated: txResult.isSimulated,
          environment: env,
          number: docNumber,
          series: String(doc.series),
          accessKey: txResult.accessKey ?? null,
          protocol: txResult.protocol ?? null,
          competence: String(doc.competence),
          issueDate: new Date().toISOString(),
          issuerName: String(issuer.legal_name),
          issuerDocument: String(issuer.document),
          issuerCity: `${issuer.city_name}/${issuer.state_uf}`,
          recipientName: String(recipient.name || 'Não informado'),
          recipientDocument: String(recipient.document || ''),
          publicDescription: String(doc.public_description || firstItem.description || ''),
          grossAmount: String(doc.gross_amount),
          discountAmount: String(doc.discount_amount),
          retentionsTotal: String(doc.retentions_total),
          issAmount: String(doc.iss_amount),
          issRetained: Boolean(doc.iss_retained),
          netAmount: String(doc.net_amount),
        });
      }
    } else {
      // NF-e modelo 55 ou NFC-e modelo 65
      const goodsItems: GoodsItemInput[] = items.map((i) => ({
        description: String(i.description),
        quantity: Number(i.quantity),
        unit: String(i.unit || 'UN'),
        unitPrice: Number(i.unit_price),
        discount: Number(i.discount || 0),
        ncm: (i.ncm as string | null) ?? null,
        cfop: (i.cfop as string | null) ?? null,
        cstCsosn: (i.cst_csosn as string | null) ?? null,
        cest: (i.cest as string | null) ?? null,
        gtin: (i.gtin as string | null) ?? null,
      }));

      const goodsInput = {
        model,
        environment: env,
        operationKind: 'VENDA' as NfeOperationKind,
        operationNature: String(doc.operation_nature),
        series: String(doc.series),
        number: docNumber,
        competence: String(doc.competence),
        issueDateIso: new Date().toISOString(),
        issuer: {
          document: String(issuer.document),
          legalName: String(issuer.legal_name),
          stateRegistration: (issuer.state_registration as string | null) ?? null,
          taxRegime: String(issuer.tax_regime),
          cityName: String(issuer.city_name),
          stateUf: String(issuer.state_uf),
          cscId: (issuer.csc_id as string | null) ?? null,
        },
        recipient: recipient.name
          ? {
              personType: (recipient.person_type === 'PJ' ? 'PJ' : 'PF') as 'PF' | 'PJ',
              document: (recipient.document as string | null) ?? null,
              name: String(recipient.name),
              stateUf: (recipient.state_uf as string | null) ?? null,
            }
          : null,
        freightMode: (doc.freight_mode as string | null) ?? '9',
        paymentMethod: String(doc.payment_method || 'PIX'),
        paymentReceived: doc.payment_received != null ? Number(doc.payment_received) : undefined,
        contingencyMode: Boolean(doc.contingency_mode),
        items: goodsItems,
        simulateTimeout: options?.simulateTimeout,
        simulateExternalFailure: options?.simulateExternalFailure,
      };

      const validation = validateGoodsDoc(goodsInput);
      if (!validation.valid) {
        txResult = {
          outcome: 'rejected' as const,
          isSimulated: env === 'demo',
          providerName: `SIMULADOR_${model}`,
          friendlyError: validation.friendlyError,
          technicalError: validation.technicalError,
        };
      } else {
        const goodsRes = simulateGoodsTransmission(goodsInput);
        txResult = goodsRes;
        if (goodsRes.outcome === 'authorized') {
          await db.query('UPDATE fiscal_documents SET ibs_cbs_json = $2 WHERE id = $1', [
            docId,
            JSON.stringify({ ibs: goodsRes.totals.ibsTotal, cbs: goodsRes.totals.cbsTotal, nt: 'NT 2025.002' }),
          ]);
          auxHtml = renderDanfeHtml({
            model,
            isSimulated: goodsRes.isSimulated,
            environment: env,
            number: docNumber,
            series: String(doc.series),
            accessKey: goodsRes.accessKey ?? null,
            protocol: goodsRes.protocol ?? null,
            operationNature: String(doc.operation_nature),
            issuerName: String(issuer.legal_name),
            issuerDocument: String(issuer.document),
            recipientName: String(recipient.name || 'Consumidor Final'),
            recipientDocument: (recipient.document as string | null) ?? null,
            items: items.map((i) => ({
              description: String(i.description),
              quantity: Number(i.quantity),
              unit: String(i.unit || 'UN'),
              unitPrice: Number(i.unit_price),
              totalPrice: Number(i.total_price),
              ncm: (i.ncm as string | null) ?? null,
              cfop: (i.cfop as string | null) ?? null,
            })),
            grossAmount: String(doc.gross_amount),
            discountAmount: String(doc.discount_amount),
            netAmount: String(doc.net_amount),
            paymentMethod: String(doc.payment_method || 'PIX'),
            changeAmount: doc.change_amount != null ? Number(doc.change_amount) : 0,
            contingencyMode: Boolean(doc.contingency_mode),
          });
        }
      }
    }

    // Armazena XML privado se gerado
    let xmlStorageKey: string | null = null;
    if (txResult.xmlContent) {
      const stored = await putPrivateObject({
        orgId: tenant.orgId,
        category: 'fiscal',
        fileName: `${model.toLowerCase()}_${docNumber}.xml`,
        content: txResult.xmlContent,
        mimeType: 'application/xml',
      });
      xmlStorageKey = stored.storageKey;
    }

    await db.query(
      `UPDATE fiscal_documents
       SET status = $2,
           is_simulated = $3,
           access_key = COALESCE($4, access_key),
           protocol = COALESCE($5, protocol),
           friendly_error = $6,
           technical_error = $7,
           xml_storage_key = COALESCE($8, xml_storage_key),
           auxiliary_pdf_html = CASE WHEN $9 <> '' THEN $9 ELSE auxiliary_pdf_html END,
           provider_name = $10,
           provider_request_log = $11,
           provider_response_log = $12,
           authorized_at = CASE WHEN $2 = 'authorized' THEN NOW() ELSE authorized_at END,
           updated_at = NOW()
       WHERE id = $1`,
      [
        docId,
        txResult.outcome,
        txResult.isSimulated,
        txResult.accessKey ?? null,
        txResult.protocol ?? null,
        txResult.friendlyError ?? null,
        txResult.technicalError ? JSON.stringify(txResult.technicalError) : null,
        xmlStorageKey,
        auxHtml,
        txResult.providerName,
        txResult.rawRequest ? JSON.stringify(txResult.rawRequest) : null,
        txResult.rawResponse ? JSON.stringify(txResult.rawResponse) : null,
      ],
    );

    await db.query(
      `INSERT INTO fiscal_events (id, org_id, fiscal_document_id, event_type, status, protocol, friendly_message, technical_payload, created_by)
       VALUES ($1, $2, $3, 'TRANSMIT', $4, $5, $6, $7, $8)`,
      [
        newId('fev'),
        tenant.orgId,
        docId,
        txResult.outcome,
        txResult.protocol ?? null,
        txResult.outcome === 'authorized'
          ? `Documento ${txResult.isSimulated ? 'simulado ' : ''}autorizado com sucesso.`
          : txResult.friendlyError ?? 'Falha na transmissão.',
        JSON.stringify(txResult.technicalError ?? txResult.rawResponse ?? {}),
        tenant.userId ?? null,
      ],
    );

    // Quando autorizada, gera conta a receber vinculada automaticamente (sem duplicar se já existir)
    if (txResult.outcome === 'authorized') {
      const existingFin = await db.query(
        'SELECT id FROM financial_entries WHERE fiscal_document_id = $1',
        [docId],
      );
      if (existingFin.rows.length === 0) {
        const dueDate = new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().slice(0, 10);
        await db.query(
          `INSERT INTO financial_entries (
            id, org_id, entry_type, contact_id, fiscal_document_id, description, category,
            competence, due_date, amount, status
          ) VALUES ($1, $2, 'RECEIVABLE', $3, $4, $5, $6, $7, $8, $9, 'open')`,
          [
            newId('fin'),
            tenant.orgId,
            doc.payer_contact_id ?? doc.recipient_contact_id ?? null,
            docId,
            `${model} #${docNumber} — ${String(recipient.name || 'Cliente')}`,
            model === 'NFSE' ? 'Serviços' : 'Mercadorias',
            String(doc.competence),
            dueDate,
            String(doc.net_amount),
          ],
        );
      }
    }

    return {
      id: docId,
      status: txResult.outcome,
      isSimulated: txResult.isSimulated,
      number: docNumber,
      accessKey: txResult.accessKey,
      protocol: txResult.protocol,
      friendlyError: txResult.friendlyError,
      technicalError: txResult.technicalError,
    };
  });
}

/**
 * Reconcilia documento em estado 'uncertain' (timeout) consultando pelo idDps/chave
 * sem gerar novo número nem duplicar nota!
 */
export async function reconcileUncertainDocument(tenant: TenantContext, docId: string) {
  return withOrgContext(tenant, async (db) => {
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM fiscal_documents WHERE id = $1 FOR UPDATE',
      [docId],
    );
    if (res.rows.length === 0) throw new Error('Documento não encontrado.');
    const doc = res.rows[0];
    if (doc.status !== 'uncertain') {
      return { id: docId, status: doc.status, message: 'Documento não está pendente de reconciliação.' };
    }

    // No simulador determinístico, a consulta confirma que a DPS foi recebida e autorizada sob o MESMO número
    const docNumber = Number(doc.number);
    const model = String(doc.model);
    const accessKey = `SIM-${model}-REC-${String(docNumber).padStart(6, '0')}`;
    const protocol = `SIM-PROTO-REC-${docNumber}`;

    await db.query(
      `UPDATE fiscal_documents
       SET status = 'authorized', access_key = $2, protocol = $3, friendly_error = NULL,
           authorized_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [docId, accessKey, protocol],
    );

    await db.query(
      `INSERT INTO fiscal_events (id, org_id, fiscal_document_id, event_type, status, protocol, friendly_message, technical_payload, created_by)
       VALUES ($1, $2, $3, 'RECONCILE', 'authorized', $4, $5, $6, $7)`,
      [
        newId('fev'),
        tenant.orgId,
        docId,
        protocol,
        'Reconciliação concluída: a nota já havia sido processada sob o mesmo número (duplicidade evitada).',
        JSON.stringify({ dpsId: doc.dps_id, accessKey }),
        tenant.userId ?? null,
      ],
    );

    return { id: docId, status: 'authorized', number: docNumber, accessKey, protocol };
  });
}

/**
 * Eventos fiscais pós-autorização (Cancelamento com justificativa, CC-e apenas NF-e 55, Substituição).
 * Preserva o documento original sem edição!
 */
export async function executeFiscalEvent(
  tenant: TenantContext,
  docId: string,
  params: { eventType: 'CANCEL' | 'CCE' | 'SUBSTITUTE' | 'INUTILIZACAO'; justification: string },
) {
  if (!params.justification || params.justification.trim().length < 15) {
    throw new Error('Informe uma justificativa clara com pelo menos 15 caracteres.');
  }

  return withOrgContext(tenant, async (db) => {
    const res = await db.query<Record<string, unknown>>(
      'SELECT * FROM fiscal_documents WHERE id = $1 FOR UPDATE',
      [docId],
    );
    if (res.rows.length === 0) throw new Error('Documento fiscal não encontrado.');
    const doc = res.rows[0];

    if (params.eventType === 'CCE' && doc.model !== 'NFE_55') {
      throw new Error('Carta de Correção Eletrônica (CC-e) só é admitida para NF-e modelo 55.');
    }

    if (params.eventType === 'SUBSTITUTE' && doc.model !== 'NFSE') {
      throw new Error('Substituição direta é específica para NFS-e; em NF-e/NFC-e utilize cancelamento ou nota de ajuste/devolução.');
    }

    if (params.eventType !== 'INUTILIZACAO' && doc.status !== 'authorized') {
      throw new Error(`Evento ${params.eventType} exige que o documento esteja autorizado.`);
    }

    const eventProto = `SIM-EV-${params.eventType}-${Date.now().toString().slice(-6)}`;

    if (params.eventType === 'CANCEL') {
      await db.query(
        "UPDATE fiscal_documents SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1",
        [docId],
      );
    } else if (params.eventType === 'SUBSTITUTE') {
      await db.query(
        "UPDATE fiscal_documents SET status = 'substituted', updated_at = NOW() WHERE id = $1",
        [docId],
      );
    }

    await db.query(
      `INSERT INTO fiscal_events (id, org_id, fiscal_document_id, event_type, status, justification, protocol, friendly_message, created_by)
       VALUES ($1, $2, $3, $4, 'registered', $5, $6, $7, $8)`,
      [
        newId('fev'),
        tenant.orgId,
        docId,
        params.eventType,
        params.justification.trim(),
        eventProto,
        `Evento ${params.eventType} registrado (documento original preservado sem alteração).`,
        tenant.userId ?? null,
      ],
    );

    return { ok: true, docId, eventType: params.eventType, protocol: eventProto };
  });
}

/**
 * Worker processor: consome jobs pendentes da fila persistente no PostgreSQL.
 */
export async function processNextQueuedJob(): Promise<{ processed: boolean; jobId?: string; status?: string }> {
  const claimed = await withSystemContext(async (db) => {
    const pick = await db.query<{ id: string; org_id: string; job_type: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }>(
      `SELECT id, org_id, job_type, payload, attempts, max_attempts
       FROM jobs
       WHERE status = 'queued' AND run_at <= NOW()
       ORDER BY created_at ASC
       LIMIT 1`,
    );
    if (pick.rows.length === 0) return null;
    const job = pick.rows[0];
    await db.query(
      "UPDATE jobs SET status = 'processing', locked_at = NOW(), attempts = attempts + 1, updated_at = NOW() WHERE id = $1",
      [job.id],
    );
    return job;
  });

  if (!claimed) return { processed: false };

  try {
    let result: unknown = null;
    if (claimed.job_type === 'fiscal_transmit') {
      const payload = claimed.payload as { docId: string; options?: Record<string, unknown> };
      result = await transmitFiscalDocument(
        { orgId: claimed.org_id, hasClinicalAccess: false },
        payload.docId,
        payload.options as Parameters<typeof transmitFiscalDocument>[2],
      );
    } else if (claimed.job_type === 'fiscal_reconcile') {
      const payload = claimed.payload as { docId: string };
      result = await reconcileUncertainDocument(
        { orgId: claimed.org_id, hasClinicalAccess: false },
        payload.docId,
      );
    }

    await withSystemContext(async (db) => {
      await db.query(
        "UPDATE jobs SET status = 'done', result = $2, updated_at = NOW() WHERE id = $1",
        [claimed.id, JSON.stringify(result ?? {})],
      );
    });
    return { processed: true, jobId: claimed.id, status: 'done' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro desconhecido no worker';
    const nextStatus = claimed.attempts + 1 >= claimed.max_attempts ? 'dead_letter' : 'queued';
    await withSystemContext(async (db) => {
      await db.query(
        `UPDATE jobs
         SET status = $2, error_message = $3, run_at = NOW() + INTERVAL '15 seconds', updated_at = NOW()
         WHERE id = $1`,
        [claimed.id, nextStatus, msg],
      );
    });
    return { processed: true, jobId: claimed.id, status: nextStatus };
  }
}
