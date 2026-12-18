-- ============================================================================
-- Migration 001: EmissorBR SaaS — Schema Completo + Isolamento RLS
-- Compatível com PostgreSQL 16+ e PGlite
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user NOLOGIN NOBYPASSRLS;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Managed PostgreSQL sem privilégio CREATEROLE: RLS continuará aplicado via FORCE ROW LEVEL SECURITY na role da conexão.';
END
$$;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 1. USUÁRIOS, SESSÕES, ORGANIZAÇÕES E RBAC
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verify_token TEXT,
  password_reset_token TEXT,
  password_reset_expires_at TIMESTAMPTZ,
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  mfa_recovery_codes_hash JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  activity_profile TEXT NOT NULL DEFAULT 'servicos', -- servicos | comercio | misto | saude
  health_module_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  training_mode BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  onboarding_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_demo_sandbox BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'attendant', 'finance', 'accountant', 'health_professional')),
  clinical_access_granted BOOLEAN NOT NULL DEFAULT FALSE, -- Owner NÃO recebe acesso clínico automático
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS invitations (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'attendant', 'finance', 'accountant', 'health_professional')),
  token TEXT NOT NULL UNIQUE,
  invited_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  token_hash TEXT NOT NULL UNIQUE,
  mfa_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. EMISSORES, REGIME, CERTIFICADOS E NUMERAÇÃO CONCORRENTE
-- ============================================================================

CREATE TABLE IF NOT EXISTS issuers (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_type TEXT NOT NULL CHECK (person_type IN ('PF', 'PJ')),
  document TEXT NOT NULL, -- CPF ou CNPJ numérico/alfanumérico armazenado como TEXTO
  legal_name TEXT NOT NULL,
  trade_name TEXT,
  tax_regime TEXT NOT NULL CHECK (tax_regime IN ('MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL', 'AUTONOMO_PF')),
  activity_type TEXT NOT NULL DEFAULT 'servicos', -- servicos | comercio | misto | saude_medicina | saude_odontologia | saude_clinica
  cnae_primary TEXT,
  cnae_secondary JSONB NOT NULL DEFAULT '[]'::jsonb,
  municipal_registration TEXT,
  state_registration TEXT,
  city_name TEXT NOT NULL,
  city_ibge TEXT NOT NULL,
  state_uf TEXT NOT NULL,
  zip_code TEXT,
  address_line TEXT,
  fiscal_environment TEXT NOT NULL DEFAULT 'demo' CHECK (fiscal_environment IN ('demo', 'homologacao', 'producao')),
  production_accredited BOOLEAN NOT NULL DEFAULT FALSE,
  nfse_provider TEXT NOT NULL DEFAULT 'NFSE_NACIONAL',
  csc_id TEXT,
  csc_token_encrypted TEXT,
  default_series_nfse TEXT NOT NULL DEFAULT '1',
  default_series_nfe TEXT NOT NULL DEFAULT '1',
  default_series_nfce TEXT NOT NULL DEFAULT '1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, document)
);

CREATE TABLE IF NOT EXISTS issuer_regime_history (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  issuer_id TEXT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  tax_regime TEXT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issuer_certificates (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  issuer_id TEXT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('fiscal_nfse', 'fiscal_nfe', 'fiscal_nfce', 'fiscal_geral')),
  cert_type TEXT NOT NULL CHECK (cert_type IN ('A1', 'A3', 'GOV_BR', 'SIMULATED_TEST')),
  subject_cn TEXT NOT NULL,
  serial_number TEXT,
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  pfx_encrypted TEXT,
  passphrase_encrypted TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issuer_sequences (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  issuer_id TEXT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  model TEXT NOT NULL CHECK (model IN ('NFSE', 'NFE_55', 'NFCE_65')),
  environment TEXT NOT NULL CHECK (environment IN ('demo', 'homologacao', 'producao')),
  series TEXT NOT NULL,
  last_number INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (issuer_id, model, environment, series)
);

-- ============================================================================
-- 3. CRM, CONTATOS, CATÁLOGO, FUNIL E ORDENS DE SERVIÇO
-- ============================================================================

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  person_type TEXT NOT NULL CHECK (person_type IN ('PF', 'PJ')),
  roles JSONB NOT NULL DEFAULT '["cliente"]'::jsonb, -- cliente | paciente | responsavel | pagador | fornecedor
  name TEXT NOT NULL,
  trade_name TEXT,
  document TEXT, -- CPF ou CNPJ numérico/alfanumérico como TEXTO
  document_clean TEXT, -- Normalizado maiúsculo sem pontuação para prevenção de duplicidade
  email TEXT,
  phone TEXT,
  municipal_registration TEXT,
  state_registration TEXT,
  zip_code TEXT,
  address_line TEXT,
  address_number TEXT,
  district TEXT,
  city_name TEXT,
  city_ibge TEXT,
  state_uf TEXT,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  origin TEXT,
  internal_notes TEXT,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_org_doc_unique
  ON contacts (org_id, document_clean)
  WHERE document_clean IS NOT NULL AND document_clean <> '' AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS contact_relationships (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  source_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  target_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL CHECK (relation_type IN ('responsavel_financeiro', 'responsavel_legal', 'beneficiario', 'tomador_padrao', 'contato_empresa')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_tasks (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_date TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'cancelled')),
  assigned_to TEXT REFERENCES users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL, -- contact | fiscal_document | service_order | clinical_record | receita_saude
  entity_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  is_clinical BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS catalog_items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('SERVICE', 'PRODUCT')),
  name TEXT NOT NULL,
  public_description TEXT NOT NULL, -- Texto transmitido na nota
  internal_notes TEXT, -- Observações internas NUNCA transmitidas
  sku TEXT,
  unit TEXT NOT NULL DEFAULT 'UN',
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  cost_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  stock_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  origin_code TEXT DEFAULT '0',
  ncm TEXT,
  gtin TEXT,
  cest TEXT,
  cfop_default TEXT,
  cst_csosn_default TEXT,
  duration_minutes INTEGER,
  lc116_code TEXT, -- Classificação nacional de serviço (LC 116 / cTribNac)
  municipal_service_code TEXT, -- Código do serviço no município
  municipal_city_ibge TEXT,
  iss_rate NUMERIC(6,4),
  iss_retained_default BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS commercial_deals (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead', 'proposta', 'aprovado', 'em_execucao', 'faturado', 'perdido')),
  valid_until DATE,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  approved_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_orders (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  issuer_id TEXT REFERENCES issuers(id),
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  deal_id TEXT REFERENCES commercial_deals(id),
  order_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'scheduled', 'in_progress', 'completed', 'invoiced', 'cancelled')),
  scheduled_for TIMESTAMPTZ,
  equipment_info TEXT,
  warranty_days INTEGER NOT NULL DEFAULT 90,
  parts_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  labor_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  travel_fee NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_parts NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_labor NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  mixed_operation_plan JSONB,
  linked_fiscal_doc_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  internal_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. MOTOR FISCAL, DOCUMENTOS, EVENTOS, MODELOS E FILA PERSISTENTE
-- ============================================================================

CREATE TABLE IF NOT EXISTS fiscal_documents (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  issuer_id TEXT NOT NULL REFERENCES issuers(id) ON DELETE RESTRICT,
  model TEXT NOT NULL CHECK (model IN ('NFSE', 'NFE_55', 'NFCE_65')),
  environment TEXT NOT NULL CHECK (environment IN ('demo', 'homologacao', 'producao')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  operation_nature TEXT NOT NULL DEFAULT 'Prestação de Serviços',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'validated', 'queued', 'processing', 'uncertain',
    'authorized', 'rejected', 'cancelled', 'substituted'
  )),
  idempotency_key TEXT NOT NULL,
  dps_id TEXT,
  series TEXT NOT NULL DEFAULT '1',
  number INTEGER,
  access_key TEXT,
  protocol TEXT,
  competence TEXT NOT NULL, -- YYYY-MM
  issue_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  service_city_ibge TEXT,
  service_city_name TEXT,
  recipient_contact_id TEXT REFERENCES contacts(id),
  payer_contact_id TEXT REFERENCES contacts(id),
  beneficiary_contact_id TEXT REFERENCES contacts(id),
  recipient_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  public_description TEXT NOT NULL DEFAULT '',
  gross_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  deduction_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  iss_rate NUMERIC(6,4) NOT NULL DEFAULT 0,
  iss_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  iss_retained BOOLEAN NOT NULL DEFAULT FALSE,
  retentions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  retentions_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  ibs_cbs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  net_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  freight_mode TEXT,
  payment_method TEXT DEFAULT 'PIX',
  payment_received NUMERIC(14,2),
  change_amount NUMERIC(14,2) DEFAULT 0,
  contingency_mode BOOLEAN NOT NULL DEFAULT FALSE,
  source_service_order_id TEXT REFERENCES service_orders(id),
  replaced_document_id TEXT REFERENCES fiscal_documents(id),
  friendly_error TEXT,
  technical_error JSONB,
  xml_storage_key TEXT,
  auxiliary_pdf_html TEXT,
  provider_name TEXT NOT NULL DEFAULT 'SIMULADOR_LOCAL',
  provider_request_log JSONB,
  provider_response_log JSONB,
  authorized_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, idempotency_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fiscal_docs_unique_number
  ON fiscal_documents (issuer_id, model, environment, series, number)
  WHERE number IS NOT NULL;

CREATE TABLE IF NOT EXISTS fiscal_document_items (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  fiscal_document_id TEXT NOT NULL REFERENCES fiscal_documents(id) ON DELETE CASCADE,
  catalog_item_id TEXT REFERENCES catalog_items(id),
  item_type TEXT NOT NULL CHECK (item_type IN ('SERVICE', 'PRODUCT')),
  description TEXT NOT NULL,
  quantity NUMERIC(14,3) NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'UN',
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  lc116_code TEXT,
  municipal_service_code TEXT,
  ncm TEXT,
  cfop TEXT,
  cst_csosn TEXT,
  cest TEXT,
  gtin TEXT,
  tax_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS fiscal_events (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  fiscal_document_id TEXT NOT NULL REFERENCES fiscal_documents(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('VALIDATE', 'TRANSMIT', 'QUERY', 'RECONCILE', 'CANCEL', 'SUBSTITUTE', 'CCE', 'INUTILIZACAO', 'CONTINGENCY')),
  status TEXT NOT NULL,
  justification TEXT,
  protocol TEXT,
  friendly_message TEXT,
  technical_payload JSONB,
  created_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fiscal_templates (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  issuer_id TEXT NOT NULL REFERENCES issuers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  model TEXT NOT NULL CHECK (model IN ('NFSE', 'NFE_55', 'NFCE_65')),
  is_favorite BOOLEAN NOT NULL DEFAULT TRUE,
  recurrence_day INTEGER, -- 1..28 se recorrente
  requires_review BOOLEAN NOT NULL DEFAULT TRUE,
  last_generated_competence TEXT,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL, -- fiscal_transmit | fiscal_reconcile | webhook_process | accountant_export
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'done', 'failed', 'dead_letter')),
  idempotency_key TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  result JSONB,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_pending ON jobs (status, run_at);

-- ============================================================================
-- 5. MÓDULO SAÚDE (DOMÍNIO CLÍNICO ESTRITAMENTE ISOLADO)
-- ============================================================================

CREATE TABLE IF NOT EXISTS health_professionals (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id),
  issuer_id TEXT REFERENCES issuers(id),
  practice_mode TEXT NOT NULL CHECK (practice_mode IN ('PF', 'PJ', 'CLINICA_MULTI')),
  full_name TEXT NOT NULL,
  cpf TEXT NOT NULL,
  council TEXT NOT NULL CHECK (council IN ('CRM', 'CRO')),
  council_uf TEXT NOT NULL,
  council_number TEXT NOT NULL,
  specialty TEXT,
  rqe TEXT,
  verification_status TEXT NOT NULL DEFAULT 'unverified_typed' CHECK (verification_status IN ('unverified_typed', 'pending_review', 'verified_manual', 'verified_council')),
  personal_icp_cert_subject TEXT, -- Certificado pessoal ICP-Brasil (NUNCA reutilizar e-CNPJ fiscal)
  personal_icp_cert_valid_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS health_appointments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  professional_id TEXT NOT NULL REFERENCES health_professionals(id) ON DELETE RESTRICT,
  patient_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  payer_contact_id TEXT REFERENCES contacts(id),
  scheduled_at TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 40,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'confirmed', 'attended', 'no_show', 'cancelled', 'return')),
  billing_mode TEXT NOT NULL CHECK (billing_mode IN ('PF_RECEITA_SAUDE', 'PJ_NFSE')),
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  installments_count INTEGER NOT NULL DEFAULT 1,
  private_clinical_summary TEXT, -- Isolado: nunca vai para nota fiscal nem logs
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receita_saude_receipts (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  appointment_id TEXT REFERENCES health_appointments(id) ON DELETE SET NULL,
  professional_id TEXT NOT NULL REFERENCES health_professionals(id) ON DELETE RESTRICT,
  payer_contact_id TEXT NOT NULL REFERENCES contacts(id),
  beneficiary_contact_id TEXT NOT NULL REFERENCES contacts(id),
  installment_number INTEGER NOT NULL DEFAULT 1,
  installments_total INTEGER NOT NULL DEFAULT 1,
  payment_date DATE NOT NULL,
  amount NUMERIC(14,2) NOT NULL,
  reconciliation_status TEXT NOT NULL DEFAULT 'pending_official_portal' CHECK (reconciliation_status IN ('pending_official_portal', 'reconciled_manual', 'cancelled')),
  official_portal_receipt_ref TEXT,
  reconciliation_note TEXT,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clinical_prescriptions (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  appointment_id TEXT NOT NULL REFERENCES health_appointments(id) ON DELETE RESTRICT,
  professional_id TEXT NOT NULL REFERENCES health_professionals(id) ON DELETE RESTRICT,
  patient_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  modality TEXT NOT NULL CHECK (modality IN ('SIMPLES', 'CONTROLE_ESPECIAL_RCE', 'RETENCAO_RET')),
  environment TEXT NOT NULL DEFAULT 'demo' CHECK (environment IN ('demo', 'homologacao', 'producao')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'signed_simulated', 'signed_icp', 'delivered', 'revoked')),
  content_items JSONB NOT NULL DEFAULT '[]'::jsonb, -- Definido EXCLUSIVAMENTE pelo profissional habilitado
  sncr_required BOOLEAN NOT NULL DEFAULT FALSE,
  sncr_number TEXT,
  sncr_status TEXT DEFAULT 'not_applicable',
  signature_type TEXT, -- ICP_BRASIL_PERSONAL | SIMULATED_DEMO
  signed_by_professional_id TEXT REFERENCES health_professionals(id),
  signed_at TIMESTAMPTZ,
  delivery_token TEXT,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clinical_attestations (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  appointment_id TEXT NOT NULL REFERENCES health_appointments(id) ON DELETE RESTRICT,
  professional_id TEXT NOT NULL REFERENCES health_professionals(id) ON DELETE RESTRICT,
  patient_contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE RESTRICT,
  doc_kind TEXT NOT NULL CHECK (doc_kind IN ('ATESTADO_MEDICO', 'ATESTADO_ODONTOLOGICO', 'DECLARACAO_COMPARECIMENTO', 'DECLARACAO_ACOMPANHAMENTO')),
  issue_date DATE NOT NULL,
  period_text TEXT NOT NULL,
  purpose TEXT NOT NULL,
  leave_days INTEGER NOT NULL DEFAULT 0,
  include_cid BOOLEAN NOT NULL DEFAULT FALSE, -- Oculto por padrão
  cid_code TEXT,
  cid_legal_basis TEXT, -- Obrigatório se include_cid = true
  connector_status TEXT NOT NULL DEFAULT 'external_connector_disabled',
  external_channel_ref TEXT,
  status TEXT NOT NULL DEFAULT 'internal_draft' CHECK (status IN ('internal_draft', 'external_registered', 'revoked')),
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  signed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clinical_access_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  resource_type TEXT NOT NULL, -- prescription | attestation | appointment | receita_saude
  resource_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('VIEW', 'CREATE', 'SIGN', 'DELIVER', 'REVOKE', 'DENIED')),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. FINANCEIRO (CONTA CORRENTE SEPARADA DA ASSINATURA DO SAAS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS financial_entries (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('RECEIVABLE', 'PAYABLE')),
  contact_id TEXT REFERENCES contacts(id),
  fiscal_document_id TEXT REFERENCES fiscal_documents(id),
  appointment_id TEXT REFERENCES health_appointments(id),
  description TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Serviços',
  competence TEXT NOT NULL, -- YYYY-MM (regime de competência)
  due_date DATE NOT NULL,
  installment_number INTEGER NOT NULL DEFAULT 1,
  installments_total INTEGER NOT NULL DEFAULT 1,
  amount NUMERIC(14,2) NOT NULL,
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'paid', 'overdue', 'reversed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_payments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL REFERENCES financial_entries(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  payment_date DATE NOT NULL, -- Regime de caixa
  amount NUMERIC(14,2) NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'PIX',
  is_reversal BOOLEAN NOT NULL DEFAULT FALSE,
  reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (org_id, idempotency_key)
);

-- ============================================================================
-- 7. ASSINATURAS SAAS, WEBHOOKS, LGPD E AUDITORIA
-- ============================================================================

CREATE TABLE IF NOT EXISTS subscription_plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  monthly_price NUMERIC(14,2) NOT NULL,
  max_users INTEGER NOT NULL,
  max_issuers INTEGER NOT NULL,
  max_monthly_docs INTEGER NOT NULL,
  includes_health BOOLEAN NOT NULL DEFAULT FALSE,
  includes_nfe BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS org_subscriptions (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
  status TEXT NOT NULL CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled')),
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  document_recovery_allowed BOOLEAN NOT NULL DEFAULT TRUE, -- NUNCA bloquear recuperação de docs após cancelamento
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  external_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, external_event_id)
);

CREATE TABLE IF NOT EXISTS lgpd_processing_records (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  data_category TEXT NOT NULL,
  purpose TEXT NOT NULL,
  legal_basis TEXT NOT NULL,
  retention_years INTEGER NOT NULL,
  retention_lock_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lgpd_consents (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id),
  purpose TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  channel TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lgpd_subject_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id),
  request_type TEXT NOT NULL CHECK (request_type IN ('ACESSO', 'CORRECAO', 'PORTABILIDADE', 'ELIMINACAO', 'REVOGACAO')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fulfilled', 'blocked_legal_retention', 'rejected')),
  legal_retention_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb, -- Nunca gravar dados clínicos ou segredos
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. ÍNDICES DE PERFORMANCE
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships (user_id);
CREATE INDEX IF NOT EXISTS idx_issuers_org ON issuers (org_id);
CREATE INDEX IF NOT EXISTS idx_contacts_org_name ON contacts (org_id, name);
CREATE INDEX IF NOT EXISTS idx_fiscal_docs_org_status ON fiscal_documents (org_id, status, competence);
CREATE INDEX IF NOT EXISTS idx_fiscal_docs_org_env ON fiscal_documents (org_id, environment);
CREATE INDEX IF NOT EXISTS idx_financial_entries_org_due ON financial_entries (org_id, due_date, status);
CREATE INDEX IF NOT EXISTS idx_health_appts_org_prof ON health_appointments (org_id, professional_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_date ON audit_logs (org_id, created_at DESC);

-- ============================================================================
-- 9. ROW-LEVEL SECURITY (RLS) POR ORGANIZAÇÃO E ISOLAMENTO CLÍNICO
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT USAGE ON SCHEMA public TO app_user;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Ignorando GRANT app_user em PostgreSQL gerenciado.';
END
$$;

DO $$
DECLARE
  tbl TEXT;
  org_tables TEXT[] := ARRAY[
    'issuers', 'issuer_regime_history', 'issuer_certificates', 'issuer_sequences',
    'contacts', 'contact_relationships', 'crm_tasks', 'attachments',
    'catalog_items', 'commercial_deals', 'service_orders',
    'fiscal_documents', 'fiscal_document_items', 'fiscal_events', 'fiscal_templates',
    'jobs', 'financial_entries', 'financial_payments',
    'org_subscriptions', 'lgpd_processing_records', 'lgpd_consents', 'lgpd_subject_requests',
    'health_professionals', 'health_appointments', 'receita_saude_receipts'
  ];
  clinical_tables TEXT[] := ARRAY[
    'clinical_prescriptions', 'clinical_attestations', 'clinical_access_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY org_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I USING (org_id = current_setting(''app.current_org_id'', true)) WITH CHECK (org_id = current_setting(''app.current_org_id'', true))',
      tbl
    );
  END LOOP;

  -- Tabelas clínicas exigem AMBOS: mesma organização E permissão clínica explícita
  FOREACH tbl IN ARRAY clinical_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS clinical_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY clinical_isolation ON %I USING (org_id = current_setting(''app.current_org_id'', true) AND current_setting(''app.has_clinical_access'', true) = ''true'') WITH CHECK (org_id = current_setting(''app.current_org_id'', true) AND current_setting(''app.has_clinical_access'', true) = ''true'')',
      tbl
    );
  END LOOP;

  -- Anexos clínicos também bloqueados sem permissão clínica
  DROP POLICY IF EXISTS org_isolation ON attachments;
  CREATE POLICY attachments_isolation ON attachments
    USING (
      org_id = current_setting('app.current_org_id', true)
      AND (is_clinical = FALSE OR current_setting('app.has_clinical_access', true) = 'true')
    )
    WITH CHECK (
      org_id = current_setting('app.current_org_id', true)
      AND (is_clinical = FALSE OR current_setting('app.has_clinical_access', true) = 'true')
    );
END
$$;
