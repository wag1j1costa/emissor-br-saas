-- ============================================================================
-- Migration 002: Tabelas de Referência Fiscal (LC 116, Códigos Municipais,
-- CFOP, CST/CSOSN, IBS/CBS NT 2025.002, NCM, CNAE e Municípios IBGE)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ref_municipalities (
  ibge_code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  state_uf TEXT NOT NULL,
  nfse_nacional_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  search_text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ref_cnae (
  code TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  activity_group TEXT NOT NULL, -- servicos | comercio | misto | saude | industria
  mei_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  simples_anexo TEXT, -- I | II | III | IV | V
  subject_to_fator_r BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  search_text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ref_lc116_services (
  code TEXT PRIMARY KEY, -- Ex.: 14.01
  c_trib_nac TEXT NOT NULL, -- Ex.: 140101 (Padrão Nacional NFS-e)
  item_group TEXT NOT NULL,
  description TEXT NOT NULL,
  typical_iss_min NUMERIC(5,2) NOT NULL DEFAULT 2.00,
  typical_iss_max NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  retention_possible BOOLEAN NOT NULL DEFAULT FALSE,
  search_text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ref_municipal_services (
  id TEXT PRIMARY KEY,
  city_ibge TEXT NOT NULL,
  city_name TEXT NOT NULL,
  state_uf TEXT NOT NULL,
  municipal_code TEXT NOT NULL,
  lc116_code TEXT NOT NULL,
  description TEXT NOT NULL,
  default_iss_rate NUMERIC(5,2) NOT NULL DEFAULT 2.00,
  search_text TEXT NOT NULL,
  UNIQUE (city_ibge, municipal_code)
);

CREATE TABLE IF NOT EXISTS ref_cfop (
  code TEXT PRIMARY KEY,
  direction TEXT NOT NULL CHECK (direction IN ('ENTRADA', 'SAIDA')),
  scope TEXT NOT NULL CHECK (scope IN ('INTERNA', 'INTERESTADUAL', 'EXTERIOR')),
  description TEXT NOT NULL,
  operation_kind TEXT NOT NULL,
  search_text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ref_tax_codes (
  id TEXT PRIMARY KEY,
  tax_family TEXT NOT NULL CHECK (tax_family IN ('CSOSN', 'CST_ICMS', 'CST_PIS_COFINS', 'CST_IPI', 'IBS_CBS')),
  code TEXT NOT NULL,
  description TEXT NOT NULL,
  regime_scope TEXT NOT NULL, -- SIMPLES_MEI | REGIME_NORMAL | TODOS | TRANSICAO_2026
  extra_code TEXT, -- Ex.: cClassTrib para IBS/CBS
  search_text TEXT NOT NULL,
  UNIQUE (tax_family, code)
);

CREATE TABLE IF NOT EXISTS ref_ncm (
  code TEXT PRIMARY KEY, -- 8 dígitos
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  cest TEXT,
  default_cfop TEXT DEFAULT '5102',
  search_text TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ref_mun_search ON ref_municipalities (state_uf, name);
CREATE INDEX IF NOT EXISTS idx_ref_cnae_search ON ref_cnae (activity_group, mei_allowed);
CREATE INDEX IF NOT EXISTS idx_ref_lc116_group ON ref_lc116_services (item_group);
CREATE INDEX IF NOT EXISTS idx_ref_mun_srv_city ON ref_municipal_services (city_ibge, lc116_code);
CREATE INDEX IF NOT EXISTS idx_ref_cfop_dir ON ref_cfop (direction, scope);
CREATE INDEX IF NOT EXISTS idx_ref_tax_family ON ref_tax_codes (tax_family);
CREATE INDEX IF NOT EXISTS idx_ref_ncm_cat ON ref_ncm (category);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    GRANT SELECT ON ref_municipalities, ref_cnae, ref_lc116_services, ref_municipal_services, ref_cfop, ref_tax_codes, ref_ncm TO app_user;
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Ignorando GRANT em tabelas de referência em PG gerenciado.';
END
$$;
