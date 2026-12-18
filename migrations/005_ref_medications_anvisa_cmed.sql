-- ============================================================================
-- Migration 005: Ampliação do Catálogo Passivo de Medicamentos (Anvisa CMED)
-- Suporta carga completa da tabela oficial de Dados Abertos da Anvisa
-- (TA_PRECO_MEDICAMENTO.csv), incluindo nomes comerciais de referência para busca
-- e tarja regulatória, mantendo estritamente zero sugestão de dose/diagnóstico.
-- ============================================================================

ALTER TABLE ref_medications
  ADD COLUMN IF NOT EXISTS brand_aliases TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tarja TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS anvisa_registry TEXT;

CREATE INDEX IF NOT EXISTS idx_ref_meds_dcb ON ref_medications (dcb_name);
