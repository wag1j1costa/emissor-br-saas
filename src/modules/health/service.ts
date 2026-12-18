import { withOrgContext, type TenantContext } from '@/lib/db';
import { newId, randomToken } from '@/lib/security/crypto';
import { SIMULATION_BANNER } from '@/modules/fiscal/coverage-matrix';
import { AuthError } from '@/lib/auth/session';

export interface SncrRequestPayload {
  modality: 'CONTROLE_ESPECIAL_RCE' | 'RETENCAO_RET';
  council: 'CRM' | 'CRO';
  councilUf: string;
  councilNumber: string;
  environment: 'demo' | 'homologacao' | 'producao';
}

export interface SncrResponse {
  status: 'numbered_simulated' | 'numbered_homolog' | 'unavailable_blocked';
  sncrNumber?: string;
  qrVerificationUrl?: string;
  isSimulated: boolean;
  message: string;
  endpointUsed: string;
}

/**
 * Contrato oficial da API do SNCR (Anvisa — RDC 1.000/2025 e RDC 1.046/2026).
 * - Abrange APENAS modalidades controladas/retenção (NÃO é emissor universal de receitas simples).
 * - Produção bloqueada por padrão.
 * - Falha externa nunca vira número oficial.
 */
export async function requestSncrNumbering(payload: SncrRequestPayload): Promise<SncrResponse> {
  const homologBase =
    process.env.SNCR_HOMOLOG_BASE_URL || 'https://api-gateway.hmg.apps.anvisa.gov.br/api-sncr/api/v1';
  const prodBase =
    process.env.SNCR_PROD_BASE_URL || 'https://api-gateway.prd.apps.anvisa.gov.br/api-sncr/api/v1';

  if (payload.environment === 'producao') {
    const allowed = process.env.ALLOW_CLINICAL_PRODUCTION === 'true';
    if (!allowed || !process.env.SNCR_CLIENT_ID || !process.env.SNCR_CLIENT_SECRET) {
      return {
        status: 'unavailable_blocked',
        isSimulated: false,
        endpointUsed: prodBase,
        message:
          'API SNCR em Produção está bloqueada até adesão institucional da plataforma na Anvisa, credenciais válidas e habilitação do prescritor.',
      };
    }
  }

  if (payload.environment === 'homologacao') {
    if (!process.env.SNCR_CLIENT_ID || !process.env.SNCR_CLIENT_SECRET) {
      return {
        status: 'unavailable_blocked',
        isSimulated: false,
        endpointUsed: homologBase,
        message:
          'Credenciais de homologação SNCR (SNCR_CLIENT_ID / SNCR_CLIENT_SECRET) não configuradas. A falha não foi convertida em sucesso simulado.',
      };
    }
  }

  // Simulador determinístico para ambiente DEMO (sempre claramente marcado como simulação)
  const simNum = `SIM-SNCR-${payload.council}${payload.councilUf}-${Date.now().toString().slice(-8)}`;
  return {
    status: 'numbered_simulated',
    sncrNumber: simNum,
    isSimulated: true,
    endpointUsed: `${homologBase} (SIMULADOR LOCAL)`,
    message: `${SIMULATION_BANNER} — Numeração SNCR fictícia gerada apenas para demonstração local (QR Code oficial omitido).`,
  };
}

/**
 * Fluxo A — Receita Saúde (IN RFB nº 2.240/2024):
 * Registra recibo por pagamento/parcela para profissionais PF (médicos/dentistas).
 * Separa claramente pagador (ex.: responsável) vs beneficiário (paciente) vs profissional.
 */
export async function recordReceitaSaudeReceipt(
  tenant: TenantContext,
  input: {
    appointmentId?: string | null;
    professionalId: string;
    payerContactId: string;
    beneficiaryContactId: string;
    installmentNumber: number;
    installmentsTotal: number;
    paymentDate: string; // YYYY-MM-DD
    amount: number;
    officialPortalReceiptRef?: string | null;
    reconciliationNote?: string | null;
  },
) {
  return withOrgContext(tenant, async (db) => {
    const profRes = await db.query<{ practice_mode: string; full_name: string }>(
      'SELECT practice_mode, full_name FROM health_professionals WHERE id = $1',
      [input.professionalId],
    );
    if (profRes.rows.length === 0) {
      throw new Error('Profissional de saúde não encontrado.');
    }
    if (profRes.rows[0].practice_mode !== 'PF') {
      throw new Error(
        'Receita Saúde aplica-se apenas a profissionais Pessoa Física (IN RFB nº 2.240/2024). Para Clínica/Profissional PJ utilize o fluxo de emissão de NFS-e.',
      );
    }

    const id = newId('rsau');
    const reconciled = Boolean(input.officialPortalReceiptRef && input.officialPortalReceiptRef.trim() !== '');
    await db.query(
      `INSERT INTO receita_saude_receipts (
        id, org_id, appointment_id, professional_id, payer_contact_id, beneficiary_contact_id,
        installment_number, installments_total, payment_date, amount,
        reconciliation_status, official_portal_receipt_ref, reconciliation_note, is_simulated
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [
        id,
        tenant.orgId,
        input.appointmentId ?? null,
        input.professionalId,
        input.payerContactId,
        input.beneficiaryContactId,
        input.installmentNumber,
        input.installmentsTotal,
        input.paymentDate,
        input.amount,
        reconciled ? 'reconciled_manual' : 'pending_official_portal',
        input.officialPortalReceiptRef ?? null,
        input.reconciliationNote ??
          'Sem API oficial pública aberta da RFB: emita no aplicativo Receita Saúde / e-CAC e informe o número para conciliação manual.',
        !reconciled,
      ],
    );

    return {
      id,
      reconciliationStatus: reconciled ? 'reconciled_manual' : 'pending_official_portal',
      officialChannelUrl: 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/receita-saude',
    };
  });
}

/**
 * Fluxo B — Prescrições médicas e odontológicas (SOMENTE profissional habilitado + hasClinicalAccess).
 * - Nenhuma sugestão automática de medicamento, dose ou diagnóstico.
 * - Exige atendimento vinculado e assinatura pessoal (nunca reutiliza certificado fiscal e-CNPJ).
 */
export async function createClinicalPrescription(
  tenant: TenantContext,
  input: {
    appointmentId: string;
    professionalId: string;
    patientContactId: string;
    modality: 'SIMPLES' | 'CONTROLE_ESPECIAL_RCE' | 'RETENCAO_RET';
    environment?: 'demo' | 'homologacao' | 'producao';
    contentItems: Array<{ medication: string; dosage: string; instructions: string }>;
    signNow?: boolean;
  },
) {
  if (!tenant.hasClinicalAccess) {
    throw new AuthError('Acesso clínico negado. Somente profissional de saúde habilitado pode prescrever.', 403, 'CLINICAL_FORBIDDEN');
  }

  if (!input.contentItems || input.contentItems.length === 0) {
    throw new Error('O conteúdo da prescrição deve ser digitado integralmente pelo profissional habilitado.');
  }

  return withOrgContext(tenant, async (db) => {
    const profRes = await db.query<{
      id: string;
      council: 'CRM' | 'CRO';
      council_uf: string;
      council_number: string;
      personal_icp_cert_subject: string | null;
    }>(
      'SELECT id, council, council_uf, council_number, personal_icp_cert_subject FROM health_professionals WHERE id = $1',
      [input.professionalId],
    );
    if (profRes.rows.length === 0) throw new Error('Profissional prescritor não encontrado.');
    const prof = profRes.rows[0];

    const env = input.environment || 'demo';
    const sncrRequired = input.modality !== 'SIMPLES';
    let sncrNumber: string | null = null;
    let sncrStatus = 'not_applicable';

    if (sncrRequired && input.signNow) {
      const sncr = await requestSncrNumbering({
        modality: input.modality as 'CONTROLE_ESPECIAL_RCE' | 'RETENCAO_RET',
        council: prof.council,
        councilUf: prof.council_uf,
        councilNumber: prof.council_number,
        environment: env,
      });
      if (sncr.status === 'unavailable_blocked') {
        throw new Error(sncr.message);
      }
      sncrNumber = sncr.sncrNumber ?? null;
      sncrStatus = sncr.status;
    }

    if (input.signNow && env !== 'demo' && !prof.personal_icp_cert_subject) {
      throw new Error(
        'Assinatura clínica fora de demonstração exige certificado pessoal ICP-Brasil (e-CPF) do profissional. O certificado fiscal da clínica nunca é reutilizado automaticamente.',
      );
    }

    const id = newId('rx');
    const status = input.signNow ? (env === 'demo' ? 'signed_simulated' : 'signed_icp') : 'draft';
    const deliveryToken = input.signNow ? randomToken(18) : null;

    await db.query(
      `INSERT INTO clinical_prescriptions (
        id, org_id, appointment_id, professional_id, patient_contact_id, modality, environment,
        is_simulated, status, content_items, sncr_required, sncr_number, sncr_status,
        signature_type, signed_by_professional_id, signed_at, delivery_token
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        id,
        tenant.orgId,
        input.appointmentId,
        input.professionalId,
        input.patientContactId,
        input.modality,
        env,
        env === 'demo',
        status,
        JSON.stringify(input.contentItems),
        sncrRequired,
        sncrNumber,
        sncrStatus,
        input.signNow ? (env === 'demo' ? 'SIMULATED_DEMO' : 'ICP_BRASIL_PERSONAL') : null,
        input.signNow ? prof.id : null,
        input.signNow ? new Date().toISOString() : null,
        deliveryToken,
      ],
    );

    if (tenant.userId) {
      await db.query(
        `INSERT INTO clinical_access_logs (id, org_id, user_id, resource_type, resource_id, action, details)
         VALUES ($1,$2,$3,'prescription',$4,$5,$6)`,
        [
          newId('clog'),
          tenant.orgId,
          tenant.userId,
          id,
          input.signNow ? 'SIGN' : 'CREATE',
          `Modalidade=${input.modality}; Env=${env}`,
        ],
      );
    }

    return {
      id,
      status,
      isSimulated: env === 'demo',
      sncrNumber,
      sncrStatus,
      banner: env === 'demo' ? SIMULATION_BANNER : undefined,
    };
  });
}

/**
 * Fluxo C — Atestados e Declarações:
 * - CID oculto por padrão; inclusão exige hipótese autorizadora explícita.
 * - Conectores externos (Atesta CFM / CFO) DESLIGADOS por padrão conforme docs/fontes.md.
 * - Quando conector desligado, gera APENAS rascunho interno claramente marcado (ou registra
 *   referência de documento emitido externamente em canal oficial válido) — NUNCA forja atestado válido.
 */
export async function createClinicalAttestation(
  tenant: TenantContext,
  input: {
    appointmentId: string;
    professionalId: string;
    patientContactId: string;
    docKind: 'ATESTADO_MEDICO' | 'ATESTADO_ODONTOLOGICO' | 'DECLARACAO_COMPARECIMENTO' | 'DECLARACAO_ACOMPANHAMENTO';
    issueDate: string;
    periodText: string;
    purpose: string;
    leaveDays: number;
    includeCid?: boolean;
    cidCode?: string | null;
    cidLegalBasis?: string | null;
    externalChannelRef?: string | null;
  },
) {
  if (!tenant.hasClinicalAccess) {
    throw new AuthError('Acesso clínico negado. Somente profissional de saúde habilitado pode emitir atestados.', 403, 'CLINICAL_FORBIDDEN');
  }

  const includeCid = Boolean(input.includeCid);
  if (includeCid) {
    if (!input.cidCode || !input.cidLegalBasis || input.cidLegalBasis.trim().length < 10) {
      throw new Error(
        'O CID é oculto por padrão. Para incluí-lo, informe o código CID e registre explicitamente a hipótese autorizadora (ex.: solicitação/autorização expressa do paciente ou dever legal).',
      );
    }
  }

  const atestaEnabled = process.env.ENABLE_ATESTA_CFM_CONNECTOR === 'true';
  const cfoEnabled = process.env.ENABLE_CFO_EXTERNAL_CONNECTOR === 'true';
  const isMedical = input.docKind === 'ATESTADO_MEDICO';
  const connectorActive = isMedical ? atestaEnabled : cfoEnabled;

  // Conector indisponível/desligado -> status 'internal_draft' (ou 'external_registered' se emitido fora)
  const hasExternalRef = Boolean(input.externalChannelRef && input.externalChannelRef.trim() !== '');
  const status = hasExternalRef ? 'external_registered' : 'internal_draft';
  const connectorStatus = connectorActive
    ? 'connector_enabled'
    : isMedical
      ? 'atesta_cfm_disabled_pending_validation'
      : 'cfo_external_portal_only';

  return withOrgContext(tenant, async (db) => {
    const id = newId('att');
    await db.query(
      `INSERT INTO clinical_attestations (
        id, org_id, appointment_id, professional_id, patient_contact_id, doc_kind,
        issue_date, period_text, purpose, leave_days, include_cid, cid_code, cid_legal_basis,
        connector_status, external_channel_ref, status, is_simulated
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,TRUE)`,
      [
        id,
        tenant.orgId,
        input.appointmentId,
        input.professionalId,
        input.patientContactId,
        input.docKind,
        input.issueDate,
        input.periodText,
        input.purpose,
        input.leaveDays || 0,
        includeCid,
        includeCid ? input.cidCode : null,
        includeCid ? input.cidLegalBasis : null,
        connectorStatus,
        input.externalChannelRef ?? null,
        status,
      ],
    );

    if (tenant.userId) {
      await db.query(
        `INSERT INTO clinical_access_logs (id, org_id, user_id, resource_type, resource_id, action, details)
         VALUES ($1,$2,$3,'attestation',$4,'CREATE',$5)`,
        [newId('clog'), tenant.orgId, tenant.userId, id, `Kind=${input.docKind}; Status=${status}`],
      );
    }

    return {
      id,
      status,
      connectorStatus,
      isSimulated: true,
      banner: `${SIMULATION_BANNER} — RASCUNHO INTERNO / CONECTOR EXTERNO DESLIGADO`,
      officialGuidance: isMedical
        ? 'Conector Atesta CFM desligado por padrão (revalidação normativa/judicial pendente). Utilize canal válido do CFM ou assinatura ICP-Brasil pessoal externa e registre a referência aqui.'
        : 'Para emissão oficial odontológica com validade jurídica, utilize prescricao.cfo.org.br com e-CPF ICP-Brasil e registre a referência externa aqui.',
    };
  });
}
