# EmissorBR SaaS — Emissão Fiscal, CRM, Saúde, Financeiro e Calculadoras

Aplicação web SaaS em português brasileiro para MEIs, técnicos, prestadores de serviços que faturam para CNPJ, comerciantes, médicos, dentistas e pequenas clínicas.

> **Aviso de segurança e ambiente:** Todas as emissões locais operam por padrão em modo **Demonstração (`SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO`)**. Transmissão em **Produção** permanece **bloqueada por padrão** (`ALLOW_FISCAL_PRODUCTION=false`, `ALLOW_CLINICAL_PRODUCTION=false`). Nenhum dado real é utilizado nos testes ou na base de demonstração.

---

## Principais Recursos Implementados

- **Experiência sem siglas + Modo "Mostrar detalhes fiscais"**: Assistente inicial em 4 perguntas (esclarecendo "CNPJ técnico" sem criar regime inexistente e bloqueando MEI para Medicina/Odontologia), fluxo de emissão em 4 etapas (Destinatário + cadastro rápido, Itens, Valores, Revisão), mensagens de erro amigáveis preservando o retorno técnico para o contador.
- **Motor Fiscal Modular**:
  - **NFS-e Padrão Nacional**: gerador de XML DPS, pacote GZip+Base64, cliente REST/mTLS para Produção Restrita (`sefin.producaorestrita.nfse.gov.br/API/SefinNacional`) e simulador determinístico.
  - **NF-e (Modelo 55) e NFC-e (Modelo 65)**: CFOP, NCM, CST/CSOSN, Grupo UB da Reforma Tributária (IBS/CBS — NT 2025.002), troco, CSC e contingência offline simulada.
  - **Operação Mista (Peças + Mão de Obra)**: avalia regras locais e propõe rascunhos vinculados sem duplicar o faturamento consolidado.
  - **Confiabilidade**: idempotência por chave única, alocação atômica de numeração, reconciliação obrigatória após timeout (`uncertain`), fila persistente (`jobs`) + worker dedicado, preservação de originais autorizados, eventos (cancelamento, substituição, CC-e NF-e 55), pacote mensal do contador (sem dados clínicos).
- **CRM & Catálogo**: CPF e **CNPJ numérico e alfanumérico (padrão 2026 — ASCII-48 Módulo 11)** armazenados como texto, prevenção de duplicidades, importação CSV com prévia e erros por linha, exportação autorizada, pagador vs tomador fiscal vs beneficiário, funil comercial, orçamentos e ordens de serviço técnicas.
- **Módulo Saúde (Estritamente Isolado)**: visível apenas para organizações habilitadas; agenda clínica separada do funil comercial; **Fluxo A (Receita Saúde PF parcelado + conciliação manual)** separado da **NFS-e PJ**; **Fluxo B (Prescrições & contrato API SNCR Anvisa sem sugestões automáticas)**; **Fluxo C (Atestados com CID oculto por padrão e conectores Atesta CFM/CFO desligados)**.
- **Financeiro & Calculadoras Tributárias Versionadas (`Decimal` exato)**: contas a receber/pagar, parcelas, baixas parciais, estornos, competência vs caixa; calculadoras MEI (2025/2026 com teto proporcional e DAS fixo), Simples Nacional (Anexos I–V + Fator R 28%), Serviços (retenções vs imposto próprio + preço reverso) e Comparativo Saúde PF vs PJ (neutro, sem recomendação automática).
- **SaaS, Segurança & LGPD**: PostgreSQL **Row-Level Security (RLS)** com role `app_user NOBYPASSRLS`, 6 papéis RBAC (proprietário sem acesso clínico automático; atendente e contador bloqueados de receitas/atestados), cofre AES-256-GCM, MFA TOTP, webhooks assinados HMAC-SHA256 idempotentes, recuperação de documentos mantida mesmo após cancelamento do plano, painel administrativo agregado sem acesso a conteúdo privado.
- **Tutoriais & Suporte**: 8 tutoriais interativos completos, glossário contextual, busca por códigos de erro e Modo de Treino sem transmissão.

---

## Deploy Gratuito no Render (Docker + PostgreSQL Free, sem cartão)

Este repositório inclui [render.yaml](render.yaml) + [Dockerfile](Dockerfile) + `/api/healthz` prontos para deploy automático no Render com migrações PostgreSQL executadas na inicialização, segredos gerados automaticamente (`SESSION_SECRET`, `VAULT_MASTER_KEY`, `WEBHOOK_SIGNING_SECRET`) e contas demo/produção fiscal desabilitadas por padrão:

1. Acesse o link de Blueprint 1-clique: `https://render.com/deploy?repo=https://github.com/wag1j1costa/emissor-br-saas`
2. Faça login no Render com sua conta GitHub (`wag1j1costa`) e clique em **Apply**.
3. O Render provisionará automaticamente o banco **PostgreSQL gratuito (`emissor-br-db`)** e o container **Docker (`emissor-br-saas`)** com HTTPS automático.

---

## Pré-requisitos e Comandos Exatos

### 1. Configuração inicial
```bash
cp .env.example .env
npm install
```

### 2. Banco de dados (Migrações + Dados Fictícios)
Por padrão (`.env.example`), `DATABASE_URL=pglite://./data/pgdata` usa PostgreSQL embarcado com **RLS real** sem precisar de Docker. Para usar PostgreSQL 16 + MinIO via Docker Compose:
```bash
docker compose up -d postgres minio minio-init
# Ajuste DATABASE_URL=postgresql://emissor:emissor_dev_only@localhost:5432/emissor_br no .env
```

Aplicar migrações e popular contas fictícias de demonstração:
```bash
npm run db:migrate
npm run db:seed
```

### 3. Executar aplicação e worker
```bash
# Servidor web (http://localhost:3000)
npm run dev

# Em outro terminal: worker da fila persistente
npm run worker
```

### 4. Build de produção
```bash
npm run typecheck
npm run build
npm run start
```

### 5. Executar testes automatizados
```bash
# Testes unitários e de integração (PostgreSQL RLS + Cenários 1, 2, 3, 4, 5, 6, 7 e 9)
npm test

# Testes ponta a ponta (Playwright Desktop + Mobile — Cenário 8)
# (Requer servidor rodando na porta configurada, ex.: E2E_BASE_URL=http://127.0.0.1:3005)
npm run test:e2e
```

---

## Contas Locais de Demonstração (Dados 100% Fictícios)

> **Segurança em produção:** Em `NODE_ENV=production` (com `ENABLE_DEMO_ACCOUNTS=false` ou não definido), as contas de demonstração **não são exibidas na tela de login**, **não são criadas no seed** e têm **login bloqueado** (`403`). Elas aparecem apenas em desenvolvimento local ou quando `ENABLE_DEMO_ACCOUNTS=true` é habilitado explicitamente para sandbox/E2E.

| Perfil | E-mail | Senha | O que testa |
| :--- | :--- | :--- | :--- |
| **Técnico MEI (Proprietário)** | `tecnico@demo.emissor.local` | `Demo@1234` | NFS-e p/ CNPJ (numérico e alfanumérico 2026), NF-e 55, NFC-e 65, OS mista, Calculadoras |
| **Contador (Empresa Técnica)** | `contador@demo.emissor.local` | `Demo@1234` | Revisão fiscal, notas, pacote mensal do contador |
| **Dra. Marina (Prof. Saúde PF/PJ)** | `dra.marina@demo.emissor.local` | `Demo@1234` | Receita Saúde parcelada, NFS-e Clínica PJ, Receitas SNCR, Atestados com CID oculto |
| **Atendente Clínica** | `atendente@demo.emissor.local` | `Demo@1234` | Agenda e cadastros — bloqueada de receitas e atestados (RBAC + RLS) |
| **Contador Clínica** | `contador.clinica@demo.emissor.local` | `Demo@1234` | Revisão fiscal da clínica — bloqueado de receitas e atestados |
| **Admin Operacional** | `admin@demo.emissor.local` | `Admin@1234` | Métricas agregadas, saúde das integrações e fila (sem acesso a conteúdo privado) |

---

## Documentação Complementar

- [docs/fontes.md](docs/fontes.md) — Fontes regulatórias oficiais consultadas (URL, data, vigência e conclusões).
- [docs/govbr-viabilidade.md](docs/govbr-viabilidade.md) — Análise de viabilidade técnica e regulatória do gov.br (Login Único OIDC PKCE + Assinatura ITI) e caminhos oficiais para SaaS privado.
- [docs/cobertura-integracoes.md](docs/cobertura-integracoes.md) — Matriz completa de cobertura por integração, custos, credenciais, itens não testados e próximos passos para produção.
- [docs/arquitetura-e-dados.md](docs/arquitetura-e-dados.md) — Diagramas ER e RBAC/RLS, responsabilidades LGPD, resposta a incidentes, implantação e backup/restauração cifrados.
