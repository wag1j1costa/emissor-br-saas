# Arquitetura, Modelo de Dados, Permissões, LGPD e Backup/Restauração

## 1. Arquitetura Modular

O **EmissorBR SaaS** é um monólito modular em **TypeScript + Next.js (App Router) + PostgreSQL**, preparado para:
- **PostgreSQL 16** (via `docker-compose.yml` ou gerenciado) com **PGlite** embarcado opcional para desenvolvimento e testes locais zero-setup executando o mesmo SQL, migrações, transações, restrições únicas e **Row-Level Security (RLS)**.
- **Fila persistente (`jobs`) + Worker dedicado** (`npm run worker`) para transmissões assíncronas e reconciliações.
- **Armazenamento privado compatível com S3** (MinIO no `docker-compose.yml` ou AWS S3/R2) com fallback em cofre local cifrado (AES-256-GCM) e URLs temporárias assinadas por HMAC-SHA256 com checagem de organização e privilégio clínico.
- **Cofre de segredos (`src/lib/security/crypto.ts`)**: certificados digitais A1, senhas de certificado, CSC e segredos TOTP MFA cifrados em repouso com AES-256-GCM (`VAULT_MASTER_KEY`).

---

## 2. Diagrama de Entidade-Relacionamento (Dados)

```mermaid
erDiagram
  users ||--o{ memberships : pertence
  organizations ||--o{ memberships : possui
  users ||--o{ sessions : autentica
  organizations ||--o{ issuers : configura
  issuers ||--o{ issuer_certificates : cofre_fiscal
  issuers ||--o{ issuer_sequences : numeracao_atomica
  organizations ||--o{ contacts : crm
  contacts ||--o{ contact_relationships : vinculos
  organizations ||--o{ catalog_items : catalogo
  organizations ||--o{ service_orders : os_tecnica
  issuers ||--o{ fiscal_documents : emite
  fiscal_documents ||--o{ fiscal_document_items : itens
  fiscal_documents ||--o{ fiscal_events : linha_do_tempo
  fiscal_documents ||--o{ financial_entries : gera_recebivel
  financial_entries ||--o{ financial_payments : baixas_estornos
  organizations ||--o{ health_professionals : saude_profissionais
  health_professionals ||--o{ health_appointments : agenda_clinica
  health_appointments ||--o{ receita_saude_receipts : fluxo_a_pf
  health_appointments ||--o{ clinical_prescriptions : fluxo_b_restrito
  health_appointments ||--o{ clinical_attestations : fluxo_c_restrito
  organizations ||--|| org_subscriptions : assinatura_saas
  organizations ||--o{ lgpd_processing_records : registros_lgpd
```

---

## 3. Matriz de Permissões (RBAC + RLS PostgreSQL)

```mermaid
flowchart LR
  subgraph "Papéis por Organização"
    OWN["Proprietário (owner)"]
    ADM["Administrador (admin)"]
    ATD["Atendente (attendant)"]
    FIN["Financeiro (finance)"]
    ACC["Contador (accountant)"]
    PRO["Profissional de Saúde (health_professional)"]
  end

  subgraph "Domínios Protegidos por RLS"
    FISC["Emissão Fiscal & Config (app.current_org_id)"]
    CRM["CRM, Catálogo & Agenda"]
    FINM["Financeiro & Baixas"]
    CLIN["Domínio Clínico: Receitas, Atestados, Anexos Clínicos (app.has_clinical_access = true)"]
  end

  OWN --> FISC
  OWN --> CRM
  OWN --> FINM
  ADM --> FISC
  ADM --> CRM
  ADM --> FINM
  ATD --> CRM
  FIN --> FINM
  ACC --> FISC
  PRO --> CRM
  PRO --> CLIN
```

### Regras críticas de isolamento:
1. **Isolamento multi-tenant no banco (`app_user` com `NOBYPASSRLS`)**: toda consulta de negócio executa `SET LOCAL ROLE app_user`, `SET LOCAL app.current_org_id = '<orgId>'` e `SET LOCAL app.has_clinical_access = 'true'|'false'`.
2. **Proprietário NÃO recebe acesso clínico automático**: `memberships.clinical_access_granted` nasce `FALSE`.
3. **Atendente, Financeiro e Contador NUNCA acessam conteúdo clínico**: bloqueados na camada RBAC (`src/lib/auth/rbac.ts`), nas rotas API (`/api/health/prescriptions`, `/api/health/attestations`) e na política RLS (`clinical_isolation`).
4. **Separação de certificados**: certificado fiscal (`issuer_certificates`) jamais é reutilizado automaticamente para assinar receitas ou atestados clínicos (`health_professionals.personal_icp_cert_subject`).

---

## 4. Responsabilidades LGPD e Resposta a Incidentes

> **Aviso de governança:** Esta implementação oferece controles técnicos de apoio à LGPD (Lei nº 13.709/2018), mas **não substitui** parecer jurídico, nomeação de Encarregado (DPO) nem auditoria formal de conformidade.

- **Controlador:** A organização contratante (empresa, MEI ou clínica/profissional de saúde) em relação aos dados de seus clientes/pacientes.
- **Operador:** O operador da infraestrutura do SaaS, atuando sob instruções do controlador e sem acesso padrão a conteúdo privado no painel administrativo.
- **Minimização e bloqueio de vazamento clínico:** Campos de descrição fiscal, auditoria operacional, logs e pacotes contábeis nunca recebem CID, diagnóstico, medicamentos ou anamnese.
- **Guarda legal obrigatória (Art. 16, I, LGPD):** Solicitações de eliminação (`ELIMINACAO`) são automaticamente marcadas como `blocked_legal_retention` quando há documentos fiscais vinculados (guarda mínima de 5 anos — CTN) ou registros assistenciais (guarda mínima de 20 anos — Lei nº 13.787/2018).
- **Plano básico de resposta a incidentes:**
  1. Contenção imediata: revogação em massa na tabela `sessions`, rotação de `SESSION_SECRET` e `VAULT_MASTER_KEY`, bloqueio de tokens/chaves comprometidas.
  2. Investigação forense: consulta à tabela `audit_logs` e `clinical_access_logs`.
  3. Comunicação: notificação ao Controlador, à ANPD e aos titulares nos prazos regulamentares aplicáveis (Resolução CD/ANPD nº 15/2024).

---

## 5. Implantação, Backup Cifrado e Teste de Restauração

### Backup cifrado do PostgreSQL (Docker / Produção)
```bash
# 1. Gerar dump customizado do PostgreSQL
docker exec emissor-br-postgres pg_dump -U emissor -Fc emissor_br > backup_$(date +%Y%m%d_%H%M).dump

# 2. Cifrar o arquivo de backup antes de enviar para cofre externo (AES-256-CBC + PBKDF2)
openssl enc -aes-256-cbc -pbkdf2 -salt -in backup_20261218.dump -out backup_20261218.dump.enc -pass env:BACKUP_PASSPHRASE
rm -f backup_20261218.dump
```

### Procedimento de Teste de Restauração (Obrigatório periodicamente)
```bash
# 1. Decifrar em ambiente isolado de homologação/teste
openssl enc -d -aes-256-cbc -pbkdf2 -in backup_20261218.dump.enc -out restore_test.dump -pass env:BACKUP_PASSPHRASE

# 2. Criar banco temporário e restaurar
docker exec -i emissor-br-postgres createdb -U emissor emissor_br_restore_test
docker exec -i emissor-br-postgres pg_restore -U emissor -d emissor_br_restore_test --no-owner < restore_test.dump

# 3. Validar integridade das migrações e RLS
docker exec emissor-br-postgres psql -U emissor -d emissor_br_restore_test -c "SELECT version, applied_at FROM schema_migrations;"
docker exec emissor-br-postgres psql -U emissor -d emissor_br_restore_test -c "SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = true;"

# 4. Remover banco e arquivo temporário após validação
docker exec emissor-br-postgres dropdb -U emissor emissor_br_restore_test
rm -f restore_test.dump
```
