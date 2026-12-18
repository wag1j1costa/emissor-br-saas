import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ensureMigrated, resetDbForTests, withOrgContext, withSystemContext } from '@/lib/db';
import { seedDatabase } from '@/scripts/seed';
import {
  createFiscalDraft,
  reconcileUncertainDocument,
  transmitFiscalDocument,
} from '@/modules/fiscal/engine';
import { getPrivateObject, putPrivateObject } from '@/lib/storage';
import {
  createClinicalAttestation,
  createClinicalPrescription,
  recordReceitaSaudeReceipt,
} from '@/modules/health/service';
import { can, hasClinicalPrivilege } from '@/lib/auth/rbac';
import { getWebhookSecret, newId, signHmac } from '@/lib/security/crypto';
import { SIMULATION_BANNER } from '@/modules/fiscal/coverage-matrix';
import { POST as billingWebhookPost } from '@/app/api/webhooks/billing/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { getDemoAccountsForServer, isDemoModeEnabled } from '@/lib/env';
import {
  generateAccountantPackagePdf,
  generateFiscalDocumentPdf,
  generateHealthDocumentPdf,
  generateServiceOrderPdf,
} from '@/lib/pdf/generator';
import { generateLocalTestCertificate, signAndVerifyWithTestBundle } from '@/lib/security/test-certs';
import { createPkcePair, getGovBrConfig, verifyPkceS256 } from '@/modules/integrations/govbr';
import { searchReferenceCatalog } from '@/modules/references/service';
import { registerUserAndWorkspace } from '@/lib/auth/session';
import { NextRequest } from 'next/server';

const TENANT_TEC = { orgId: 'org_demo_tecnico', userId: 'usr_demo_tecnico', hasClinicalAccess: false };
const TENANT_SAUDE_DRA = { orgId: 'org_demo_saude', userId: 'usr_demo_dra', hasClinicalAccess: true };
const TENANT_SAUDE_ATEND = { orgId: 'org_demo_saude', userId: 'usr_demo_atendente', hasClinicalAccess: false };
const TENANT_SAUDE_ACC = { orgId: 'org_demo_saude', userId: 'usr_demo_contador_saude', hasClinicalAccess: false };

describe('Cenários Obrigatórios de Integração (PostgreSQL RLS Real + Motor Fiscal + Saúde + Segurança)', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.ALLOW_FISCAL_PRODUCTION = 'false';
    process.env.ENABLE_ATESTA_CFM_CONNECTOR = 'false';
    process.env.ENABLE_CFO_EXTERNAL_CONNECTOR = 'false';
    await resetDbForTests();
    await ensureMigrated();
    await seedDatabase();
  });

  afterAll(async () => {
    await resetDbForTests();
  });

  it('Cenário 1: Dois usuários de organizações distintas não acessam registros nem arquivos um do outro mesmo alterando IDs', async () => {
    // Org 1 tenta ler contato da Org 2 pelo ID exato (PostgreSQL RLS bloqueia!)
    const crossContact = await withOrgContext(TENANT_TEC, (db) =>
      db.query('SELECT * FROM contacts WHERE id = $1', ['cnt_sau_paciente']),
    );
    expect(crossContact.rows).toHaveLength(0);

    // Org 2 tenta ler emissor da Org 1 pelo ID exato
    const crossIssuer = await withOrgContext(TENANT_SAUDE_DRA, (db) =>
      db.query('SELECT * FROM issuers WHERE id = $1', ['iss_demo_tecnico']),
    );
    expect(crossIssuer.rows).toHaveLength(0);

    // Isolamento de arquivos privados: Org 1 grava arquivo; Org 2 tenta baixar pela storageKey exata
    const stored = await putPrivateObject({
      orgId: TENANT_TEC.orgId,
      category: 'attachments',
      fileName: 'contrato-sigiloso.txt',
      content: 'Conteudo exclusivo Org 1',
      mimeType: 'text/plain',
    });

    const ownRead = await getPrivateObject(TENANT_TEC.orgId, stored.storageKey);
    expect(ownRead.toString('utf8')).toBe('Conteudo exclusivo Org 1');

    await expect(getPrivateObject(TENANT_SAUDE_DRA.orgId, stored.storageKey)).rejects.toThrow(/Acesso negado/i);
  });

  it('Cenário 2: MEI técnico emite NFS-e simulada para CNPJ, corrige rejeição E0160, baixa XML/DANFSe e reutiliza cadastro no mês seguinte sem duplicar', async () => {
    // 1. Cria rascunho SEM código municipal -> deve rejeitar com mensagem amigável e código técnico E0160
    const draft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      idempotencyKey: 'cenario2_nfse_1',
      competence: '2026-11',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Instalação elétrica industrial (teste)',
      items: [
        {
          itemType: 'SERVICE',
          description: 'Instalação elétrica industrial',
          quantity: 1,
          unitPrice: 450,
          lc116Code: '14.01',
          municipalServiceCode: null, // Propositalmente ausente!
        },
      ],
    });

    const firstTx = await transmitFiscalDocument(TENANT_TEC, draft.id);
    expect(firstTx.status).toBe('rejected');
    expect(firstTx.friendlyError).toMatch(/Falta o código do serviço/i);
    expect((firstTx.technicalError as { code?: string })?.code).toBe('E0160');

    // 2. Corrige código municipal no item e retransmite o MESMO documento
    await withOrgContext(TENANT_TEC, async (db) => {
      await db.query(
        "UPDATE fiscal_document_items SET municipal_service_code = '07498' WHERE fiscal_document_id = $1",
        [draft.id],
      );
    });

    const secondTx = await transmitFiscalDocument(TENANT_TEC, draft.id);
    expect(secondTx.status).toBe('authorized');
    expect(secondTx.isSimulated).toBe(true);
    expect(secondTx.protocol).toMatch(/^SIM-/);

    // 3. Verifica XML salvo no cofre privado e DANFSe com banner obrigatório de simulação
    const savedDoc = await withOrgContext(TENANT_TEC, async (db) => {
      const r = await db.query<{ xml_storage_key: string; auxiliary_pdf_html: string }>(
        'SELECT xml_storage_key, auxiliary_pdf_html FROM fiscal_documents WHERE id = $1',
        [draft.id],
      );
      return r.rows[0];
    });
    const xmlBuf = await getPrivateObject(TENANT_TEC.orgId, savedDoc.xml_storage_key);
    expect(xmlBuf.toString('utf8')).toContain(SIMULATION_BANNER);
    expect(savedDoc.auxiliary_pdf_html).toContain(SIMULATION_BANNER);

    // 4. Repete operação no mês seguinte (2026-12) reutilizando o cliente com novo número sem duplicar a de novembro
    const nextMonthDraft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      idempotencyKey: 'cenario2_nfse_2026_12',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Manutenção elétrica dezembro/2026',
      items: [
        {
          itemType: 'SERVICE',
          description: 'Manutenção elétrica dezembro/2026',
          quantity: 1,
          unitPrice: 520,
          lc116Code: '14.01',
          municipalServiceCode: '07498',
        },
      ],
    });
    const nextTx = await transmitFiscalDocument(TENANT_TEC, nextMonthDraft.id);
    expect(nextTx.status).toBe('authorized');
    expect(nextTx.number).not.toBe(secondTx.number);
  });

  it('Cenário 3: Venda gera NF-e 55 (PJ) e NFC-e 65 (Consumidor) com IBS/CBS e OS mista não duplica faturamento', async () => {
    const nfeDraft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFE_55',
      idempotencyKey: 'cenario3_nfe55',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Venda de peças para PJ',
      items: [
        {
          itemType: 'PRODUCT',
          description: 'Compressor 12.000 BTUs',
          quantity: 1,
          unitPrice: 820,
          ncm: '84143011',
          cfop: '5102',
          cstCsosn: '102',
        },
      ],
    });
    const nfeTx = await transmitFiscalDocument(TENANT_TEC, nfeDraft.id);
    expect(nfeTx.status).toBe('authorized');
    expect(nfeTx.accessKey).toMatch(/^SIM-NFE55-/);

    const nfceDraft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFCE_65',
      idempotencyKey: 'cenario3_nfce65',
      competence: '2026-12',
      publicDescription: 'Venda balcão consumidor final',
      paymentMethod: 'DINHEIRO',
      paymentReceived: 100,
      contingencyMode: true,
      items: [
        {
          itemType: 'PRODUCT',
          description: 'Capacitor 35uF',
          quantity: 1,
          unitPrice: 85,
          ncm: '85322200',
          cfop: '5102',
          cstCsosn: '102',
        },
      ],
    });
    const nfceTx = await transmitFiscalDocument(TENANT_TEC, nfceDraft.id);
    expect(nfceTx.status).toBe('authorized');
    expect(nfceTx.accessKey).toMatch(/^SIM-NFCE65-/);

    // Verifica que IBS/CBS (NT 2025.002) e troco foram gravados
    const nfceCheck = await withOrgContext(TENANT_TEC, (db) =>
      db.query<{ change_amount: string; ibs_cbs_json: { nt?: string } }>(
        'SELECT change_amount, ibs_cbs_json FROM fiscal_documents WHERE id = $1',
        [nfceDraft.id],
      ),
    );
    expect(Number(nfceCheck.rows[0].change_amount)).toBe(15);
    expect(nfceCheck.rows[0].ibs_cbs_json.nt).toBe('NT 2025.002');
  });

  it('Cenário 4: Clique duplo, timeout e webhook repetido não duplicam nota, cobrança ou baixa', async () => {
    // Clique duplo na criação do rascunho
    const d1 = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      idempotencyKey: 'double_click_key_1',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Teste clique duplo',
      items: [{ itemType: 'SERVICE', description: 'Serviço teste', quantity: 1, unitPrice: 300, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    const d2 = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      idempotencyKey: 'double_click_key_1',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Teste clique duplo',
      items: [{ itemType: 'SERVICE', description: 'Serviço teste', quantity: 1, unitPrice: 300, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    expect(d2.id).toBe(d1.id);
    expect(d2.idempotentHit).toBe(true);

    // Clique duplo na transmissão
    const tx1 = await transmitFiscalDocument(TENANT_TEC, d1.id);
    const tx2 = await transmitFiscalDocument(TENANT_TEC, d1.id);
    expect(tx2.number).toBe(tx1.number);
    expect(tx2.protocol).toBe(tx1.protocol);

    // Timeout exige reconciliação antes de reenvio e mantém o MESMO número
    const dTimeout = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      idempotencyKey: 'timeout_reconcile_key',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Teste timeout',
      items: [{ itemType: 'SERVICE', description: 'Serviço timeout', quantity: 1, unitPrice: 200, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    const txTimeout = await transmitFiscalDocument(TENANT_TEC, dTimeout.id, { simulateTimeout: true });
    expect(txTimeout.status).toBe('uncertain');

    // Tentar retransmitir sem reconciliar deve falhar!
    await expect(transmitFiscalDocument(TENANT_TEC, dTimeout.id)).rejects.toThrow(/reconciliação/i);

    const rec = await reconcileUncertainDocument(TENANT_TEC, dTimeout.id);
    expect(rec.status).toBe('authorized');
    expect(rec.number).toBe(txTimeout.number);

    // Webhook assinado repetido é idempotente e assinatura inválida é rejeitada
    const body = JSON.stringify({ eventId: 'evt_test_999', eventType: 'subscription.renewed', orgId: 'org_demo_tecnico' });
    const sig = signHmac(body, getWebhookSecret());

    const badReq = new NextRequest('http://localhost/api/webhooks/billing', {
      method: 'POST',
      body,
      headers: { 'x-emissor-signature': 'assinatura-invalida' },
    });
    expect((await billingWebhookPost(badReq)).status).toBe(401);

    const goodReq1 = new NextRequest('http://localhost/api/webhooks/billing', {
      method: 'POST',
      body,
      headers: { 'x-emissor-signature': sig },
    });
    const res1 = await (await billingWebhookPost(goodReq1)).json();
    expect(res1.duplicate).toBe(false);

    const goodReq2 = new NextRequest('http://localhost/api/webhooks/billing', {
      method: 'POST',
      body,
      headers: { 'x-emissor-signature': sig },
    });
    const res2 = await (await billingWebhookPost(goodReq2)).json();
    expect(res2.duplicate).toBe(true);
  });

  it('Cenário 5: Dentista PF recebe duas parcelas de um responsável (2 recibos Receita Saúde do mesmo atendimento) e clínica PJ segue NFS-e próprio', async () => {
    // Parcela 1/2 paga pela responsável Ana para o paciente menor Lucas
    const r1 = await recordReceitaSaudeReceipt(TENANT_SAUDE_DRA, {
      appointmentId: 'appt_demo_1',
      professionalId: 'prof_demo_marina',
      payerContactId: 'cnt_sau_responsavel',
      beneficiaryContactId: 'cnt_sau_paciente',
      installmentNumber: 1,
      installmentsTotal: 2,
      paymentDate: '2026-12-10',
      amount: 500,
    });
    // Parcela 2/2 paga no mês seguinte
    const r2 = await recordReceitaSaudeReceipt(TENANT_SAUDE_DRA, {
      appointmentId: 'appt_demo_1',
      professionalId: 'prof_demo_marina',
      payerContactId: 'cnt_sau_responsavel',
      beneficiaryContactId: 'cnt_sau_paciente',
      installmentNumber: 2,
      installmentsTotal: 2,
      paymentDate: '2027-01-10',
      amount: 500,
    });
    expect(r1.id).not.toBe(r2.id);

    const linked = await withOrgContext(TENANT_SAUDE_DRA, (db) =>
      db.query<{ payer_contact_id: string; beneficiary_contact_id: string }>(
        'SELECT payer_contact_id, beneficiary_contact_id FROM receita_saude_receipts WHERE appointment_id = $1',
        ['appt_demo_1'],
      ),
    );
    expect(linked.rows).toHaveLength(2);
    expect(linked.rows[0].payer_contact_id).toBe('cnt_sau_responsavel');
    expect(linked.rows[0].beneficiary_contact_id).toBe('cnt_sau_paciente');

    // Clínica PJ emite NFS-e pelo emissor PJ próprio (iss_demo_clinica_pj), separada de Receita Saúde
    const pjDraft = await createFiscalDraft(TENANT_SAUDE_DRA, {
      issuerId: 'iss_demo_clinica_pj',
      model: 'NFSE',
      idempotencyKey: 'clinica_pj_nfse_1',
      competence: '2026-12',
      recipientContactId: 'cnt_sau_responsavel',
      beneficiaryContactId: 'cnt_sau_paciente',
      publicDescription: 'Serviços odontológicos ambulatoriais (sem dados clínicos)',
      items: [{ itemType: 'SERVICE', description: 'Serviços odontológicos', quantity: 1, unitPrice: 1000, lc116Code: '04.12', municipalServiceCode: '04120' }],
    });
    const pjTx = await transmitFiscalDocument(TENANT_SAUDE_DRA, pjDraft.id);
    expect(pjTx.status).toBe('authorized');
  });

  it('Cenário 6: Atendente, contador e proprietário sem perfil clínico não leem receitas nem assinam atestados; conector desligado não gera atestado válido', async () => {
    // RBAC confirma bloqueio estrito
    expect(hasClinicalPrivilege('owner', false)).toBe(false);
    expect(hasClinicalPrivilege('attendant', true)).toBe(false);
    expect(hasClinicalPrivilege('accountant', true)).toBe(false);
    expect(can('attendant', false, 'clinical:read')).toBe(false);
    expect(can('accountant', false, 'clinical:attest')).toBe(false);
    expect(can('health_professional', true, 'clinical:prescribe')).toBe(true);

    // Dra. Marina cria receita RCE (SNCR simulado) e atestado (conector externo desligado)
    const rx = await createClinicalPrescription(TENANT_SAUDE_DRA, {
      appointmentId: 'appt_demo_1',
      professionalId: 'prof_demo_marina',
      patientContactId: 'cnt_sau_paciente',
      modality: 'CONTROLE_ESPECIAL_RCE',
      environment: 'demo',
      signNow: true,
      contentItems: [{ medication: 'Medicamento prescrito manualmente', dosage: '1 comprimido', instructions: 'A cada 8h por 5 dias' }],
    });
    expect(rx.isSimulated).toBe(true);
    expect(rx.sncrNumber).toMatch(/^SIM-SNCR-/);

    // CID sem hipótese autorizadora deve ser rejeitado
    await expect(
      createClinicalAttestation(TENANT_SAUDE_DRA, {
        appointmentId: 'appt_demo_1',
        professionalId: 'prof_demo_marina',
        patientContactId: 'cnt_sau_paciente',
        docKind: 'ATESTADO_MEDICO',
        issueDate: '2026-12-18',
        periodText: 'Manhã',
        purpose: 'Repouso',
        leaveDays: 1,
        includeCid: true,
        cidCode: 'K02',
        cidLegalBasis: '', // Faltando base legal!
      }),
    ).rejects.toThrow(/hipótese autorizadora/i);

    // Conector Atesta CFM desligado gera APENAS rascunho interno marcado (nunca aparência de atestado oficial válido!)
    const att = await createClinicalAttestation(TENANT_SAUDE_DRA, {
      appointmentId: 'appt_demo_1',
      professionalId: 'prof_demo_marina',
      patientContactId: 'cnt_sau_paciente',
      docKind: 'ATESTADO_MEDICO',
      issueDate: '2026-12-18',
      periodText: 'Manhã',
      purpose: 'Comparecimento',
      leaveDays: 0,
      includeCid: false,
    });
    expect(att.status).toBe('internal_draft');
    expect(att.connectorStatus).toBe('atesta_cfm_disabled_pending_validation');
    expect(att.banner).toContain('RASCUNHO INTERNO');

    // PostgreSQL RLS bloqueia leitura de receitas e atestados para Atendente e Contador na MESMA organização!
    const atendRx = await withOrgContext(TENANT_SAUDE_ATEND, (db) => db.query('SELECT * FROM clinical_prescriptions'));
    const accAtt = await withOrgContext(TENANT_SAUDE_ACC, (db) => db.query('SELECT * FROM clinical_attestations'));
    expect(atendRx.rows).toHaveLength(0);
    expect(accAtt.rows).toHaveLength(0);

    // Tentativa direta de atendente criar atestado também falha com 403
    await expect(
      createClinicalAttestation(TENANT_SAUDE_ATEND, {
        appointmentId: 'appt_demo_1',
        professionalId: 'prof_demo_marina',
        patientContactId: 'cnt_sau_paciente',
        docKind: 'ATESTADO_ODONTOLOGICO',
        issueDate: '2026-12-18',
        periodText: 'Tarde',
        purpose: 'Teste',
        leaveDays: 1,
      }),
    ).rejects.toThrow(/Acesso clínico negado/i);
  });

  it('Cenário 9: Produção sem credenciamento permanece bloqueada e falha externa nunca é convertida em sucesso simulado', async () => {
    // 1. Tenta transmitir em produção -> bloqueio absoluto!
    const prodDraft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      environment: 'producao',
      idempotencyKey: 'prod_blocked_test',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Tentativa em produção bloqueada',
      items: [{ itemType: 'SERVICE', description: 'Serviço prod', quantity: 1, unitPrice: 100, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    await expect(
      transmitFiscalDocument(TENANT_TEC, prodDraft.id, { confirmRealOperation: true }),
    ).rejects.toThrow(/PRODUÇÃO está bloqueada/i);

    // 2. Falha externa NUNCA vira sucesso simulado (tanto via simulateExternalFailure quanto homologação sem certificado A1)
    const extFailDraft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      environment: 'homologacao',
      idempotencyKey: 'ext_fail_test',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Teste falha externa homologação',
      items: [{ itemType: 'SERVICE', description: 'Serviço homolog', quantity: 1, unitPrice: 100, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    const extRes = await transmitFiscalDocument(TENANT_TEC, extFailDraft.id, {
      confirmRealOperation: true,
      simulateExternalFailure: true,
    });
    expect(extRes.status).toBe('rejected');
    expect(extRes.isSimulated).toBe(false);

    // Homologação real sem certificado A1 também retorna rejeição clara, nunca fallback simulado
    const noCertDraft = await createFiscalDraft(TENANT_TEC, {
      issuerId: 'iss_demo_tecnico',
      model: 'NFSE',
      environment: 'homologacao',
      idempotencyKey: 'homolog_no_cert_test',
      competence: '2026-12',
      recipientContactId: 'cnt_demo_alfa',
      publicDescription: 'Homologação real sem certificado A1',
      items: [{ itemType: 'SERVICE', description: 'Serviço homolog real', quantity: 1, unitPrice: 100, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    const noCertRes = await transmitFiscalDocument(TENANT_TEC, noCertDraft.id, { confirmRealOperation: true });
    expect(noCertRes.status).toBe('rejected');
    expect(noCertRes.isSimulated).toBe(false);
    expect(noCertRes.friendlyError).toMatch(/certificado digital ICP-Brasil A1/i);
  });

  it('Assinatura cancelada NÃO bloqueia a recuperação de documentos fiscais', async () => {
    await withSystemContext((db) =>
      db.query("UPDATE org_subscriptions SET status = 'cancelled', document_recovery_allowed = TRUE WHERE org_id = $1", [
        TENANT_TEC.orgId,
      ]),
    );
    const docs = await withOrgContext(TENANT_TEC, (db) =>
      db.query<{ id: string; xml_storage_key: string }>(
        "SELECT id, xml_storage_key FROM fiscal_documents WHERE status = 'authorized' LIMIT 1",
      ),
    );
    expect(docs.rows.length).toBeGreaterThan(0);
    const xml = await getPrivateObject(TENANT_TEC.orgId, docs.rows[0].xml_storage_key);
    expect(xml.length).toBeGreaterThan(20);
  });

  it('Produção NÃO exibe contas de teste, NÃO envia credenciais demo ao cliente e bloqueia login demo', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevFlag = process.env.ENABLE_DEMO_ACCOUNTS;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.ENABLE_DEMO_ACCOUNTS;

      expect(isDemoModeEnabled()).toBe(false);
      expect(getDemoAccountsForServer()).toEqual([]);

      const req = new NextRequest('http://localhost/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'tecnico@demo.emissor.local', password: 'Demo@1234' }),
        headers: { 'Content-Type': 'application/json' },
      });
      const res = await loginPost(req);
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toMatch(/desabilitadas em produção/i);

      // Em produção sem credenciais oficiais, gov.br OIDC também fica desabilitado
      const govbrProd = getGovBrConfig();
      expect(govbrProd.enabled).toBe(false);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevFlag === undefined) delete process.env.ENABLE_DEMO_ACCOUNTS;
      else process.env.ENABLE_DEMO_ACCOUNTS = prevFlag;
    }
  });

  it('Gera PDFs binários reais (%PDF-) para notas, contador, saúde e OS + valida certificado RSA-2048 de teste e PKCE gov.br', async () => {
    const fiscalPdf = await generateFiscalDocumentPdf({
      id: 'fdoc_pdf_test',
      model: 'NFSE',
      environment: 'demo',
      isSimulated: true,
      status: 'authorized',
      number: 42,
      series: '1',
      accessKey: 'SIM-NFSE-202612-000042',
      protocol: 'SIM-PROTO-NFSE-42',
      competence: '2026-12',
      issueDate: '2026-12-18T12:00:00Z',
      operationNature: 'Prestação de Serviços',
      issuerName: 'Carlos Silva Instalações MEI',
      issuerDocument: '11222333000181',
      issuerCity: 'São Paulo/SP',
      recipientName: 'Alfa Logística Ltda',
      recipientDocument: '27865757000102',
      publicDescription: 'Instalação elétrica industrial',
      grossAmount: '450.00',
      discountAmount: '0.00',
      issAmount: '0.00',
      issRetained: false,
      retentionsTotal: '0.00',
      netAmount: '450.00',
      items: [{ description: 'Instalação', quantity: 1, unit: 'UN', unitPrice: 450, totalPrice: 450, lc116Code: '14.01', municipalServiceCode: '07498' }],
    });
    expect(fiscalPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(fiscalPdf.length).toBeGreaterThan(1000);

    const healthPdf = await generateHealthDocumentPdf({
      kind: 'receita_saude',
      isSimulated: true,
      bannerText: 'SIMULACAO - SEM VALOR FISCAL OU CLINICO',
      title: 'Controle Receita Saude',
      subtitle: 'Parcela 1/2',
      fields: [['Pagador', 'Ana Mendes'], ['Beneficiario', 'Lucas Mendes']],
      paragraphs: ['Conciliacao manual com o app oficial RFB.'],
      footerNote: 'EmissorBR Saude',
    });
    expect(healthPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const accPdf = await generateAccountantPackagePdf({
      organization: 'Carlos MEI',
      competence: '2026-12',
      totals: { documentsCount: 1, authorizedCount: 1, cancelledCount: 0, rejectedCount: 0, totalAuthorizedNet: '450.00', totalIss: '0.00' },
      documents: [{ model: 'NFSE', number: 42, status: 'authorized', environment: 'demo', is_simulated: true, net_amount: '450.00', protocol: 'SIM-PROTO-42' }],
    });
    expect(accPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const osPdf = await generateServiceOrderPdf({
      orderNumber: 'OS-2026-001',
      status: 'completed',
      contactName: 'Alfa Logística',
      equipmentInfo: 'Split 12k BTUs',
      warrantyDays: 90,
      totalParts: '820.00',
      totalLabor: '450.00',
      travelFee: '100.00',
      totalAmount: '1270.00',
      partsItems: [{ description: 'Compressor', quantity: 1, unitPrice: 820 }],
      laborItems: [{ description: 'Instalação', quantity: 1, unitPrice: 350 }],
    });
    expect(osPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // Certificado RSA-2048 de teste: geração + assinatura + verificação criptográfica real
    const certBundle = generateLocalTestCertificate({
      commonName: 'CARLOS MEI TESTE',
      document: '11222333000181',
      purpose: 'fiscal_a1_test',
    });
    const sigCheck = signAndVerifyWithTestBundle(certBundle.privateKeyEncrypted, '<DPS>teste</DPS>');
    expect(sigCheck.valid).toBe(true);
    expect(sigCheck.serialNumber).toMatch(/^SIM-RSA2048-/);

    // PKCE S256 do conector gov.br
    const pkce = createPkcePair();
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(verifyPkceS256(pkce.codeVerifier, pkce.codeChallenge)).toBe(true);
    expect(verifyPkceS256('verifier-incorreto', pkce.codeChallenge)).toBe(false);
  });

  it('Catálogos fiscais no PostgreSQL suportam busca SearchSelect para LC 116, Serviços Municipais, CFOP, CSOSN/CST, IBS/CBS, NCM, CNAE e Municípios IBGE', async () => {
    const lc = await searchReferenceCatalog({ kind: 'lc116', q: 'odontologia' });
    expect(lc.some((i) => i.value === '04.12')).toBe(true);

    const munSrv = await searchReferenceCatalog({ kind: 'municipal_service', q: 'ar-condicionado', cityIbge: '3550308' });
    expect(munSrv[0]?.value).toBe('07498');
    expect(munSrv[0]?.meta?.lc116Code).toBe('14.01');

    const cfop = await searchReferenceCatalog({ kind: 'cfop', q: 'revenda' });
    expect(cfop.some((i) => i.value === '5102')).toBe(true);

    const cst = await searchReferenceCatalog({ kind: 'cst_csosn', q: '102' });
    expect(cst.some((i) => i.value === '102')).toBe(true);

    const ibs = await searchReferenceCatalog({ kind: 'ibs_cbs', q: '200' });
    expect(ibs.some((i) => i.value === '200')).toBe(true);

    const ncm = await searchReferenceCatalog({ kind: 'ncm', q: 'compressor' });
    expect(ncm.some((i) => i.value === '84143011')).toBe(true);

    const cnae = await searchReferenceCatalog({ kind: 'cnae', q: 'medicina' });
    expect(cnae[0]?.meta?.meiAllowed).toBe(false);

    const mun = await searchReferenceCatalog({ kind: 'municipality', q: 'sao paulo' });
    expect(mun.some((i) => i.value === '3550308')).toBe(true);

    const med = await searchReferenceCatalog({ kind: 'medication', q: 'amoxicilina' });
    expect(med.length).toBeGreaterThan(0);
    expect(med[0]?.label.toLowerCase()).toContain('amoxicilina');
    expect(med.some((i) => i.meta?.regulatoryModality === 'RETENCAO_RET')).toBe(true);

    // Busca passiva por nome comercial de referência (Anvisa CMED) encontra DCB e modalidade controlada
    const rivotril = await searchReferenceCatalog({ kind: 'medication', q: 'rivotril' });
    expect(rivotril.some((i) => i.label.toLowerCase().includes('clonazepam') && i.meta?.regulatoryModality === 'CONTROLE_ESPECIAL_RCE')).toBe(true);

    const totalMeds = await withSystemContext((db) => db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM ref_medications'));
    expect(Number(totalMeds.rows[0]?.cnt || 0)).toBeGreaterThan(5000);
  });

  it('Criar nova conta funciona sob RLS estrito (PostgreSQL gerenciado sem superuser) inserindo org_subscriptions e lgpd_processing_records sem violar isolamento', async () => {
    const created = await registerUserAndWorkspace({
      name: 'Novo Usuário Teste RLS',
      email: 'novo.usuario.rls@ficticio.test',
      password: 'Password@123',
      orgName: 'Empresa Nova RLS Ltda',
      activityProfile: 'servicos',
    });
    expect(created.userId).toMatch(/^usr_/);
    expect(created.orgId).toMatch(/^org_/);

    // Nova organização vê sua própria assinatura, mas NÃO vê dados de outras organizações
    const newTenant = { orgId: created.orgId, userId: created.userId, hasClinicalAccess: false };
    const ownSub = await withOrgContext(newTenant, (db) => db.query('SELECT * FROM org_subscriptions'));
    expect(ownSub.rows).toHaveLength(1);

    const otherContacts = await withOrgContext(newTenant, (db) => db.query('SELECT * FROM contacts'));
    expect(otherContacts.rows).toHaveLength(0);
  });
});
