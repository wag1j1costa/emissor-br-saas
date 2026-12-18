# Estudo de Viabilidade Técnica e Regulatória — Integração com o gov.br

**Data da análise:** 18/12/2026  
**Fontes oficiais consultadas:** Portal Acesso gov.br (`acesso.gov.br`), Secretaria de Governo Digital (SGD/MGI), Decreto nº 8.936/2019 e Instituto Nacional de Tecnologia da Informação (ITI — `assinatura-api.iti.br`).

---

## 1. Resumo Executivo (É viável integrar um SaaS privado ao gov.br?)

| Serviço gov.br | Viável diretamente para SaaS privado comercial? | Motivo legal/técnico oficial | Caminho recomendado no EmissorBR |
| :--- | :--- | :--- | :--- |
| **Login Único gov.br** (`sso.acesso.gov.br` — OAuth 2.0 / OIDC) | **NÃO para SaaS privado mercantil** (apenas órgãos públicos, estatais e entidades de interesse público autorizadas com domínio oficial `.gov.br`, `.jus.br`, `.leg.br`, `.edu.br`) | Decreto nº 8.936/2019 e Portarias SGD/MGI vedam credenciamento em produção para aplicações comerciais privadas em concorrência de mercado. | Conector OIDC + PKCE (`S256`) **implementado neste repositório** seguindo o contrato oficial (`sso.staging.acesso.gov.br`), desabilitado por padrão em produção (`ENABLE_GOVBR_OIDC=false`) e testável localmente via simulador OIDC em `dev`/demo. Caso o software seja operado por ente público/parceiro credenciado, basta informar `GOVBR_CLIENT_ID` e `GOVBR_CLIENT_SECRET`. |
| **Assinatura Eletrônica Avançada gov.br** (`assinatura-api.iti.br`) | **NÃO para SaaS privado comercial** | Exclusiva para órgãos públicos integrados previamente ao Login Único; exige conta Prata/Ouro e finalidade pública. | Em produção privada, utilizar **Certificado Digital ICP-Brasil** (e-CNPJ A1/A3/nuvem para notas fiscais; **e-CPF ICP-Brasil pessoal** para prescrições e atestados clínicos — nunca reutilizando o certificado fiscal). |
| **Emissor Nacional NFS-e MEI / Receita Saúde via conta gov.br do cidadão** | **SIM via canal oficial assistido (sem automação/scraping de login)** | A RFB não oferece API OAuth pública para terceiros logarem em nome do cidadão no Receita Saúde nem para emitir NFS-e sem certificado digital. | O sistema oferece preparação completa dos dados, link direto para os portais oficiais (`nfse.gov.br` e aplicativo Receita Saúde) e conciliação manual/comprovante claramente identificado — nunca automatizando login ou violando termos do gov.br. |

---

## 2. Como funciona a Arquitetura Oficial do Login Único gov.br (OAuth 2.0 + OIDC + PKCE)

Quando uma organização elegível obtém credenciamento no Acesso gov.br:

1. **Início do fluxo (`GET /authorize`)**:
   - Homologação: `https://sso.staging.acesso.gov.br/authorize`
   - Produção: `https://sso.acesso.gov.br/authorize`
   - Parâmetros obrigatórios: `response_type=code`, `client_id`, `redirect_uri`, `scope=openid email profile govbr_confiabilidades`, `state`, `nonce`, `code_challenge`, `code_challenge_method=S256` (PKCE com `code_verifier` de 43–128 caracteres).
2. **Troca de código por token (`POST /token`)**:
   - Autenticação do `client_id` + `client_secret` (Basic Auth) + envio de `code`, `redirect_uri` e `code_verifier`.
   - Retorno de `access_token` e `id_token` (JWT assinado, validado contra `/jwk`).
3. **Verificação de nível de confiabilidade (Bronze / Prata / Ouro)**:
   - Consulta ao endpoint de confiabilidades da conta gov.br (`https://api.staging.acesso.gov.br/confiabilidades/v3/contas/{cpf}/niveis?response-type=ids`).
   - Serviços sensíveis (como Receita Saúde e assinaturas avançadas) exigem nível **Prata** (`id=2`) ou **Ouro** (`id=3`).
4. **Sessão isolada**:
   - O token do gov.br é usado apenas na federação inicial; o EmissorBR emite sua própria sessão HTTP-only isolada no banco (`sessions`), sem reutilizar o token do IdP para operações de negócio.

---

## 3. O que foi implementado neste repositório

- **Módulo OIDC/PKCE completo:** [src/modules/integrations/govbr.ts](file:///c:/Users/wagne/Documents/erp-emissor/src/modules/integrations/govbr.ts)
  - Geração criptográfica de `code_verifier`, `code_challenge` (`SHA-256` base64url), `state` e `nonce`.
  - Montagem exata das URLs oficiais de Homologação (`sso.staging.acesso.gov.br`) e Produção (`sso.acesso.gov.br`).
  - Troca de `code` -> `token` + verificação de nível de confiabilidade (`bronze` / `prata` / `ouro`).
  - **Modo Simulador Local (apenas `dev`/demo):** permite testar o fluxo completo "Entrar com gov.br (Simulador OIDC PKCE)" na tela de login sem credenciais governamentais, vinculando a sessão a uma conta fictícia e exibindo o nível de confiabilidade simulado.
  - **Bloqueio rígido em produção:** desabilitado por padrão (`ENABLE_GOVBR_OIDC=false`) e rejeita tentativa de ativação em produção sem `GOVBR_CLIENT_ID` e `GOVBR_CLIENT_SECRET` reais.
- **Rotas API:**
  - `GET /api/auth/govbr` — Inicia o fluxo PKCE S256 (salva `state` + `code_verifier` em cookie HTTP-only efêmero e redireciona para o IdP oficial ou para o callback simulado em `dev`/demo).
  - `GET /api/auth/govbr/callback` — Valida `state` + PKCE, conclui troca de token (ou simulação em `dev`/demo) e cria sessão segura no EmissorBR.
