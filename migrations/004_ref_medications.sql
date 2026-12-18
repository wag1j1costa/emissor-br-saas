-- ============================================================================
-- Migration 004: Catálogo Passivo de Nomenclatura de Medicamentos (DCB / Anvisa)
-- Uso exclusivo para padronização de grafia e enquadramento regulatório (Simples/RET/RCE).
-- NUNCA armazena ou sugere doses, posologias ou indicações diagnósticas automáticas.
-- ============================================================================

CREATE TABLE IF NOT EXISTS ref_medications (
  id TEXT PRIMARY KEY,
  dcb_name TEXT NOT NULL, -- Denominação Comum Brasileira / Nome genérico
  presentation TEXT NOT NULL, -- Concentração e forma farmacêutica
  therapeutic_class TEXT NOT NULL,
  regulatory_modality TEXT NOT NULL CHECK (regulatory_modality IN ('SIMPLES', 'RETENCAO_RET', 'CONTROLE_ESPECIAL_RCE')),
  anvisa_source TEXT NOT NULL DEFAULT 'DCB / Dados Abertos Anvisa',
  search_text TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ref_meds_modality ON ref_medications (regulatory_modality);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT ON ref_medications TO app_user;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Ignorando GRANT ref_medications em PG gerenciado.';
END
$$;
