import { ensureMigrated, withSystemContext } from '@/lib/db';
import { encryptVaultSecret, hashPassword, newId } from '@/lib/security/crypto';
import { computeCnpjCheckDigits } from '@/modules/validators/br';
import { isDemoModeEnabled } from '@/lib/env';
import { generateLocalTestCertificate } from '@/lib/security/test-certs';
import { ensureReferenceCatalogsSeeded } from '@/modules/references/service';

export async function ensureBasePlans() {
  await ensureMigrated();

  await withSystemContext(async (db) => {
    const plans = [
      { id: 'plan_starter', code: 'starter', name: 'Essencial MEI & Técnico', price: 49.9, users: 2, issuers: 1, docs: 50, health: false, nfe: false },
      { id: 'plan_pro', code: 'pro', name: 'Profissional Serviços & Comércio', price: 119.9, users: 8, issuers: 3, docs: 500, health: false, nfe: true },
      { id: 'plan_clinica', code: 'clinica', name: 'Saúde & Clínicas Multi-Emissor', price: 189.9, users: 15, issuers: 5, docs: 1000, health: true, nfe: true },
    ];
    for (const p of plans) {
      await db.query(
        `INSERT INTO subscription_plans (id, code, name, monthly_price, max_users, max_issuers, max_monthly_docs, includes_health, includes_nfe, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE)
         ON CONFLICT (code) DO NOTHING`,
        [p.id, p.code, p.name, p.price, p.users, p.issuers, p.docs, p.health, p.nfe],
      );
    }
  });
}

export async function seedDatabase(options?: { forceDemo?: boolean }) {
  await ensureBasePlans();
  await ensureReferenceCatalogsSeeded();

  // Em produção, nunca cria contas de demonstração sem opt-in explícito (ENABLE_DEMO_ACCOUNTS=true)
  if (!options?.forceDemo && !isDemoModeEnabled()) {
    return;
  }

  await withSystemContext(async (db) => {
    // Verifica se seed demo já existe
    const already = await db.query("SELECT id FROM users WHERE email = 'tecnico@demo.emissor.local'");
    if (already.rows.length > 0) {
      return;
    }

    // Helper para gerar CNPJ alfanumérico 2026 sintético válido
    const alphaBase = '12ABC34501DE';
    const alphaDv = computeCnpjCheckDigits(alphaBase);
    const alphaCnpjClean = `${alphaBase}${alphaDv}`;
    const alphaCnpjFormatted = `12.ABC.345/01DE-${alphaDv}`;

    // =========================================================================
    // ORG 1: CARLOS SILVA INSTALAÇÕES MEI (TÉCNICO + COMÉRCIO PEÇAS)
    // =========================================================================
    const orgTecId = 'org_demo_tecnico';
    const usrTecId = 'usr_demo_tecnico';
    const usrContTecId = 'usr_demo_contador_tec';
    const usrAdminId = 'usr_demo_admin';

    await db.query(
      `INSERT INTO users (id, email, name, password_hash, email_verified, is_platform_admin)
       VALUES
         ($1, 'tecnico@demo.emissor.local', 'Carlos Silva (Técnico MEI Demo)', $4, TRUE, FALSE),
         ($2, 'contador@demo.emissor.local', 'Roberto Contábil (Contador Demo)', $4, TRUE, FALSE),
         ($3, 'admin@demo.emissor.local', 'Operações Plataforma (Admin)', $5, TRUE, TRUE)`,
      [usrTecId, usrContTecId, usrAdminId, hashPassword('Demo@1234'), hashPassword('Admin@1234')],
    );

    await db.query(
      `INSERT INTO organizations (id, name, slug, activity_profile, health_module_enabled, onboarding_completed, is_demo_sandbox)
       VALUES ($1, 'Carlos Silva Instalações MEI (Fictícia)', 'carlos-instalacoes-mei', 'misto', FALSE, TRUE, TRUE)`,
      [orgTecId],
    );

    await db.query(
      `INSERT INTO memberships (id, org_id, user_id, role, clinical_access_granted, status)
       VALUES
         ('mem_tec_owner', $1, $2, 'owner', FALSE, 'active'),
         ('mem_tec_acc', $1, $3, 'accountant', FALSE, 'active'),
         ('mem_tec_admin', $1, $4, 'admin', FALSE, 'active')`,
      [orgTecId, usrTecId, usrContTecId, usrAdminId],
    );

    const periodEnd = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await db.query(
      `INSERT INTO org_subscriptions (id, org_id, plan_id, status, current_period_end, document_recovery_allowed)
       VALUES ('sub_demo_tec', $1, 'plan_pro', 'active', $2, TRUE)`,
      [orgTecId, periodEnd],
    );

    const issuerTecId = 'iss_demo_tecnico';
    const tecCert = generateLocalTestCertificate({
      commonName: 'CARLOS SILVA INSTALACOES ELETRICAS MEI',
      document: '11222333000181',
      purpose: 'fiscal_a1_test',
    });
    await db.query(
      `INSERT INTO issuers (
        id, org_id, person_type, document, legal_name, trade_name, tax_regime, activity_type,
        cnae_primary, municipal_registration, state_registration, city_name, city_ibge, state_uf,
        zip_code, address_line, fiscal_environment, production_accredited, nfse_provider, csc_id, csc_token_encrypted
      ) VALUES (
        $1, $2, 'PJ', '11222333000181', 'CARLOS SILVA INSTALACOES ELETRICAS MEI', 'Carlos Instalações',
        'MEI', 'misto', '4322-3/02', '987654', '110042490114', 'São Paulo', '3550308', 'SP',
        '01310-100', 'Av. Paulista, 1000 (Fictício)', 'demo', FALSE, 'NFSE_NACIONAL', '000001', $3
      )`,
      [issuerTecId, orgTecId, encryptVaultSecret('SIM-CSC-TOKEN-2026-DEV-ONLY')],
    );

    await db.query(
      `INSERT INTO issuer_certificates (
        id, org_id, issuer_id, purpose, cert_type, subject_cn, serial_number,
        valid_from, valid_until, pfx_encrypted, passphrase_encrypted, status
      ) VALUES ('cert_demo_tec', $1, $2, 'fiscal_geral', 'SIMULATED_TEST', $3, $4, $5, $6, $7, $8, 'active')`,
      [
        orgTecId,
        issuerTecId,
        tecCert.subjectCn,
        tecCert.serialNumber,
        tecCert.validFrom,
        tecCert.validUntil,
        tecCert.privateKeyEncrypted,
        tecCert.passphraseEncrypted,
      ],
    );

    // Contatos da Org 1
    const cliAlfaId = 'cnt_demo_alfa';
    const cliAlpha2026Id = 'cnt_demo_alpha2026';
    await db.query(
      `INSERT INTO contacts (id, org_id, person_type, roles, name, trade_name, document, document_clean, email, phone, city_name, city_ibge, state_uf, tags, origin)
       VALUES
         ($1, $3, 'PJ', '["cliente","pagador"]', 'Alfa Logística e Armazenagem Ltda (Fictícia)', 'Alfa Logística', '27.865.757/0001-02', '27865757000102', 'financeiro@alfa-ficticia.test', '(11) 99999-1001', 'São Paulo', '3550308', 'SP', '["recorrente","contrato"]', 'Indicação'),
         ($2, $3, 'PJ', '["cliente"]', 'Nova Era Tecnologia Alfanumérica Ltda (Fictícia)', 'Nova Era Tech', $4, $5, 'fiscal@novaera-ficticia.test', '(11) 99999-1002', 'Campinas', '3509502', 'SP', '["cnpj-2026"]', 'Site')`,
      [cliAlfaId, cliAlpha2026Id, orgTecId, alphaCnpjFormatted, alphaCnpjClean],
    );

    // Catálogo da Org 1 (Serviço OK, Serviço sem código municipal para demo de rejeição, Peça produto)
    await db.query(
      `INSERT INTO catalog_items (
        id, org_id, item_type, name, public_description, internal_notes, sku, unit, unit_price, cost_price,
        stock_qty, ncm, cfop_default, cst_csosn_default, duration_minutes, lc116_code, municipal_service_code,
        municipal_city_ibge, iss_rate, iss_retained_default
      ) VALUES
        ('cat_srv_inst', $1, 'SERVICE', 'Instalação e Manutenção Elétrica Predial', 'Serviço técnico de instalação elétrica e revisão de quadro de distribuição', 'Levar multímetro e alicate amperímetro (interno)', 'SRV-001', 'HR', 450.00, 120.00, 0, NULL, NULL, NULL, 120, '14.01', '07498', '3550308', 0, FALSE),
        ('cat_srv_semcod', $1, 'SERVICE', 'Instalação de Ar-Condicionado Split (Sem Cód. Municipal)', 'Instalação técnica de unidade evaporadora e condensadora', 'Usado para demonstrar correção de rejeição E0160', 'SRV-002', 'UN', 600.00, 150.00, 0, NULL, NULL, NULL, 180, '14.01', NULL, '3550308', 0, FALSE),
        ('cat_prd_comp', $1, 'PRODUCT', 'Compressor Rotativo 12.000 BTUs (Peça)', 'Compressor rotativo 220V para reposição em climatização', 'Fornecedor fictício Sul Peças', 'PEC-12K', 'UN', 820.00, 540.00, 8, '84143011', '5102', '102', NULL, NULL, NULL, NULL, NULL, FALSE)`,
      [orgTecId],
    );

    // Funil e OS mista de exemplo
    await db.query(
      `INSERT INTO commercial_deals (id, org_id, contact_id, title, stage, valid_until, total_amount, notes)
       VALUES ('deal_demo_1', $1, $2, 'Manutenção preventiva trimestral — Galpão B', 'proposta', CURRENT_DATE + 15, 1270.00, 'Proposta com peças e mão de obra separadas')`,
      [orgTecId, cliAlfaId],
    );

    await db.query(
      `INSERT INTO service_orders (
        id, org_id, issuer_id, contact_id, deal_id, order_number, status, scheduled_for,
        equipment_info, warranty_days, parts_items, labor_items, travel_fee,
        total_parts, total_labor, total_amount, internal_notes
      ) VALUES (
        'os_demo_1', $1, $2, $3, 'deal_demo_1', 'OS-2026-001', 'completed', NOW(),
        'Split Inverter 12.000 BTUs — Sala Servidores', 90,
        '[{"description":"Compressor Rotativo 12.000 BTUs","quantity":1,"unitPrice":820,"ncm":"84143011","cfop":"5102","cstCsosn":"102"}]',
        '[{"description":"Mão de obra troca de compressor e carga de gás","quantity":1,"unitPrice":350,"lc116Code":"14.01","municipalServiceCode":"07498"}]',
        100.00, 820.00, 450.00, 1270.00,
        'Equipamento testado após vácuo.'
      )`,
      [orgTecId, issuerTecId, cliAlfaId],
    );

    // Modelo favorito recorrente
    await db.query(
      `INSERT INTO fiscal_templates (id, org_id, issuer_id, name, model, is_favorite, recurrence_day, requires_review, payload_json)
       VALUES (
         'tpl_demo_mensal', $1, $2, 'Mensalidade Manutenção Alfa Logística', 'NFSE', TRUE, 5, TRUE,
         '{"recipientContactId":"cnt_demo_alfa","publicDescription":"Manutenção preventiva elétrica mensal conforme contrato","grossAmount":450,"lc116Code":"14.01","municipalServiceCode":"07498"}'
       )`,
      [orgTecId, issuerTecId],
    );

    // LGPD Org 1
    await db.query(
      `INSERT INTO lgpd_processing_records (id, org_id, data_category, purpose, legal_basis, retention_years, retention_lock_reason)
       VALUES ('lgpd_tec_1', $1, 'Notas Fiscais e Cadastros Comerciais', 'Emissão fiscal e cobrança', 'Cumprimento de obrigação legal (Art. 7º, II, LGPD)', 5, 'Guarda fiscal obrigatória por 5 anos (CTN)')`,
      [orgTecId],
    );

    // =========================================================================
    // ORG 2: SAÚDE — DRA. MARINA PF (RECEITA SAÚDE) + CLÍNICA ODONTOVIDA PJ
    // =========================================================================
    const orgSaudeId = 'org_demo_saude';
    const usrDraId = 'usr_demo_dra';
    const usrAtendId = 'usr_demo_atendente';
    const usrContSaudeId = 'usr_demo_contador_saude';

    await db.query(
      `INSERT INTO users (id, email, name, password_hash, email_verified)
       VALUES
         ($1, 'dra.marina@demo.emissor.local', 'Dra. Marina Costa (Dentista CRO-SP Demo)', $4, TRUE),
         ($2, 'atendente@demo.emissor.local', 'Juliana Recepção (Atendente Demo)', $4, TRUE),
         ($3, 'contador.clinica@demo.emissor.local', 'Fernanda Contadora (Contador Demo)', $4, TRUE)`,
      [usrDraId, usrAtendId, usrContSaudeId, hashPassword('Demo@1234')],
    );

    await db.query(
      `INSERT INTO organizations (id, name, slug, activity_profile, health_module_enabled, onboarding_completed, is_demo_sandbox)
       VALUES ($1, 'Consultório Dra. Marina & Clínica OdontoVida (Fictícia)', 'odontovida-demo', 'saude', TRUE, TRUE, TRUE)`,
      [orgSaudeId],
    );

    await db.query(
      `INSERT INTO memberships (id, org_id, user_id, role, clinical_access_granted, status)
       VALUES
         ('mem_sau_dra', $1, $2, 'health_professional', TRUE, 'active'),
         ('mem_sau_atend', $1, $3, 'attendant', FALSE, 'active'),
         ('mem_sau_acc', $1, $4, 'accountant', FALSE, 'active')`,
      [orgSaudeId, usrDraId, usrAtendId, usrContSaudeId],
    );

    await db.query(
      `INSERT INTO org_subscriptions (id, org_id, plan_id, status, current_period_end, document_recovery_allowed)
       VALUES ('sub_demo_saude', $1, 'plan_clinica', 'active', $2, TRUE)`,
      [orgSaudeId, periodEnd],
    );

    // 2 Emissores na Org 2: PF (Receita Saúde) e PJ (Clínica NFS-e)
    const clinicaCert = generateLocalTestCertificate({
      commonName: 'CLINICA ODONTOVIDA LTDA',
      document: '34028316000103',
      purpose: 'fiscal_a1_test',
    });
    await db.query(
      `INSERT INTO issuers (
        id, org_id, person_type, document, legal_name, trade_name, tax_regime, activity_type,
        cnae_primary, municipal_registration, city_name, city_ibge, state_uf, fiscal_environment, production_accredited
      ) VALUES
        ('iss_demo_dra_pf', $1, 'PF', '52998224725', 'MARINA COSTA (CIRURGIA-DENTISTA PF)', 'Consultório Dra. Marina PF', 'AUTONOMO_PF', 'saude_odontologia', '8630-5/04', '334455', 'São Paulo', '3550308', 'SP', 'demo', FALSE),
        ('iss_demo_clinica_pj', $1, 'PJ', '34028316000103', 'CLINICA ODONTOVIDA SERVICOS ODONTOLOGICOS LTDA', 'Clínica OdontoVida PJ', 'SIMPLES_NACIONAL', 'saude_clinica', '8630-5/04', '556677', 'São Paulo', '3550308', 'SP', 'demo', FALSE)`,
      [orgSaudeId],
    );

    await db.query(
      `INSERT INTO issuer_certificates (
        id, org_id, issuer_id, purpose, cert_type, subject_cn, serial_number,
        valid_from, valid_until, pfx_encrypted, passphrase_encrypted, status
      ) VALUES ('cert_demo_clinica_pj', $1, 'iss_demo_clinica_pj', 'fiscal_nfse', 'SIMULATED_TEST', $2, $3, $4, $5, $6, $7, 'active')`,
      [
        orgSaudeId,
        clinicaCert.subjectCn,
        clinicaCert.serialNumber,
        clinicaCert.validFrom,
        clinicaCert.validUntil,
        clinicaCert.privateKeyEncrypted,
        clinicaCert.passphraseEncrypted,
      ],
    );

    // Profissional de saúde (com certificado pessoal ICP-Brasil separado do fiscal)
    await db.query(
      `INSERT INTO health_professionals (
        id, org_id, user_id, issuer_id, practice_mode, full_name, cpf, council, council_uf, council_number,
        specialty, verification_status, personal_icp_cert_subject, personal_icp_cert_valid_until
      ) VALUES (
        'prof_demo_marina', $1, $2, 'iss_demo_dra_pf', 'PF', 'Dra. Marina Costa', '52998224725',
        'CRO', 'SP', '998877', 'Odontopediatria e Ortodontia', 'unverified_typed',
        'CN=MARINA COSTA:52998224725 (e-CPF ICP-Brasil SIMULADO)', NOW() + INTERVAL '365 days'
      )`,
      [orgSaudeId, usrDraId],
    );

    // Paciente menor + Responsável financeira (pagadora distinta do beneficiário!)
    await db.query(
      `INSERT INTO contacts (id, org_id, person_type, roles, name, document, document_clean, email, phone, city_name, state_uf)
       VALUES
         ('cnt_sau_paciente', $1, 'PF', '["paciente"]', 'Lucas Mendes (Paciente Menor Fictício)', '39053344705', '39053344705', NULL, '(11) 98888-2001', 'São Paulo', 'SP'),
         ('cnt_sau_responsavel', $1, 'PF', '["responsavel","pagador","cliente"]', 'Ana Mendes (Responsável Financeira Fictícia)', '11144477735', '11144477735', 'ana.mendes@ficticio.test', '(11) 98888-2002', 'São Paulo', 'SP')`,
      [orgSaudeId],
    );

    await db.query(
      `INSERT INTO contact_relationships (id, org_id, source_contact_id, target_contact_id, relation_type)
       VALUES ('rel_sau_1', $1, 'cnt_sau_responsavel', 'cnt_sau_paciente', 'responsavel_financeiro')`,
      [orgSaudeId],
    );

    await db.query(
      `INSERT INTO catalog_items (
        id, org_id, item_type, name, public_description, unit, unit_price, duration_minutes, lc116_code, municipal_service_code, municipal_city_ibge, iss_rate
      ) VALUES
        ('cat_sau_consulta', $1, 'SERVICE', 'Tratamento Odontológico Preventivo', 'Serviços odontológicos ambulatoriais (sem detalhamento clínico)', 'UN', 1000.00, 60, '04.12', '04120', '3550308', 2.0)`,
      [orgSaudeId],
    );

    // Atendimento clínico agendado em 2 parcelas
    await db.query(
      `INSERT INTO health_appointments (
        id, org_id, professional_id, patient_contact_id, payer_contact_id, scheduled_at,
        duration_minutes, status, billing_mode, total_amount, installments_count, private_clinical_summary
      ) VALUES (
        'appt_demo_1', $1, 'prof_demo_marina', 'cnt_sau_paciente', 'cnt_sau_responsavel', NOW(),
        50, 'attended', 'PF_RECEITA_SAUDE', 1000.00, 2,
        'Avaliação clínica de rotina — dado restrito ao profissional de saúde.'
      )`,
      [orgSaudeId],
    );

    // LGPD Org 2 (Prontuário 20 anos Lei 13.787/2018 + Fiscal 5 anos)
    await db.query(
      `INSERT INTO lgpd_processing_records (id, org_id, data_category, purpose, legal_basis, retention_years, retention_lock_reason)
       VALUES
         ('lgpd_sau_1', $1, 'Prontuário, Receitas e Atestados (Dados Sensíveis)', 'Tutela da saúde por profissional habilitado', 'Tutela da saúde (Art. 11, II, f, LGPD)', 20, 'Guarda legal mínima de 20 anos (Lei nº 13.787/2018)'),
         ('lgpd_sau_2', $1, 'Recibos Receita Saúde e NFS-e', 'Obrigação fiscal e tributária', 'Cumprimento de obrigação legal (Art. 7º, II, LGPD)', 5, 'Guarda tributária mínima de 5 anos (CTN)')`,
      [orgSaudeId],
    );

    // Registro inicial na auditoria (sem dados clínicos)
    await db.query(
      `INSERT INTO audit_logs (id, org_id, user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, 'DEMO_SEED_COMPLETED', 'system', 'seed', '{"orgs":2,"simulatedOnly":true}')`,
      [newId('aud'), orgTecId, usrTecId],
    );
  });
}

if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('[EmissorBR] Seed de demonstração concluído com sucesso.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[EmissorBR] Erro no seed:', err);
      process.exit(1);
    });
}
