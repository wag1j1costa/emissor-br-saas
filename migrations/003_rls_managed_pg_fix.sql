-- ============================================================================
-- Migration 003: Compatibilidade RLS com PostgreSQL Gerenciado (Render/Neon/Supabase)
-- Permite transações de sistema explicitamente autorizadas (`app.system_bypass = 'true'`),
-- mantendo isolamento rigoroso em `withOrgContext` (que força `app.system_bypass = 'false'`).
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
  org_tables TEXT[] := ARRAY[
    'issuers', 'issuer_regime_history', 'issuer_certificates', 'issuer_sequences',
    'contacts', 'contact_relationships', 'crm_tasks',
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
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I USING (current_setting(''app.system_bypass'', true) = ''true'' OR org_id = current_setting(''app.current_org_id'', true)) WITH CHECK (current_setting(''app.system_bypass'', true) = ''true'' OR org_id = current_setting(''app.current_org_id'', true))',
      tbl
    );
  END LOOP;

  FOREACH tbl IN ARRAY clinical_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS clinical_isolation ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY clinical_isolation ON %I USING (current_setting(''app.system_bypass'', true) = ''true'' OR (org_id = current_setting(''app.current_org_id'', true) AND current_setting(''app.has_clinical_access'', true) = ''true'')) WITH CHECK (current_setting(''app.system_bypass'', true) = ''true'' OR (org_id = current_setting(''app.current_org_id'', true) AND current_setting(''app.has_clinical_access'', true) = ''true''))',
      tbl
    );
  END LOOP;

  DROP POLICY IF EXISTS attachments_isolation ON attachments;
  CREATE POLICY attachments_isolation ON attachments
    USING (
      current_setting('app.system_bypass', true) = 'true'
      OR (
        org_id = current_setting('app.current_org_id', true)
        AND (is_clinical = FALSE OR current_setting('app.has_clinical_access', true) = 'true')
      )
    )
    WITH CHECK (
      current_setting('app.system_bypass', true) = 'true'
      OR (
        org_id = current_setting('app.current_org_id', true)
        AND (is_clinical = FALSE OR current_setting('app.has_clinical_access', true) = 'true')
      )
    );
END
$$;
