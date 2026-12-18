# Fontes Regulatórias e Referências Técnicas Oficiais

Este documento registra as fontes oficiais consultadas antes da codificação das regras fiscais, cadastrais, clínicas, tributárias e de proteção de dados deste sistema.

**Data da consulta inicial:** 18/12/2026  
**Política:** Nenhuma taxa, prazo, endpoint ou integração oficial é inventada. Onde o acesso direto ao ambiente governamental depende de credenciamento, certificado ICP-Brasil ou adesão institucional indisponível no ambiente local, o contrato oficial é implementado e testado via simulador determinístico claramente identificado (`SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO`), com a pendência explicitamente registrada.

---

## 1. NFS-e Padrão Nacional (SNNFSe / DPS / ADN)

- **Órgão competente:** Secretaria Especial da Receita Federal do Brasil (RFB) / Comitê Gestor da NFS-e (CGNFS-e) / SERPRO.
- **URLs oficiais consultadas:**
  - Serviço gov.br: https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica
  - Biblioteca de Documentação Técnica: https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual
  - Manual Contribuintes API Emissor Público SNNFSe v1.0 (17/03/2025): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual/manual-contribuintes-emissor-publico-api-snnfse-v1.0-20250317.pdf/@@display-file/file
  - Documentação Técnica Homologação/Testes (IBS/CBS): https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-tecnica-homologacao-testes
  - SEFIN Nacional (Produção Restrita): `https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional`
  - ADN (Produção Restrita): `https://adn.producaorestrita.nfse.gov.br`
  - SEFIN Nacional (Produção): `https://sefin.nfse.gov.br/SefinNacional`
  - ADN (Produção): `https://adn.nfse.gov.br`
- **Vigência e conclusões técnicas:**
  - O padrão nacional utiliza a **DPS (Declaração de Prestação de Serviços)** assinada digitalmente (XMLDSig), compactada em GZip + Base64 dentro de payload JSON enviado via `POST /nfse` com **autenticação mútua TLS (mTLS)** usando certificado digital ICP-Brasil (A1/A3) do emitente ou procurador eletrônico.
  - Consulta de idempotência via `GET /dps/{idDps}` e consulta da NFS-e autorizada via `GET /nfse/{chaveAcesso}` (chave de 50 dígitos).
  - Eventos (cancelamento, substituição, manifestação) trafegam no ADN (`GET /NFSe/{ChaveAcesso}/Eventos` e registro de eventos conforme Anexo II).
  - Notas Técnicas NT 004, NT 007 e NT 009 introduziram os grupos da Reforma Tributária (**IBS e CBS**) nos leiautes de homologação e produção.
  - **MEI prestador:** Obrigado ao Padrão Nacional da NFS-e desde 01/09/2023 (Resolução CGSN nº 169/2022), dispensado de emissão para pessoa física salvo solicitação, obrigatório para tomador PJ.
- **Pendência para produção:** Exige certificado digital ICP-Brasil A1/A3 válido do emissor (ou conta gov.br no Emissor Público Web para MEI sem certificado), parametrização municipal vigente no ADN e testes de homologação com CNPJ credenciado na Produção Restrita.

---

## 2. NF-e (Modelo 55) e NFC-e (Modelo 65) — Reforma Tributária (IBS/CBS)

- **Órgão competente:** ENCAT / SEFAZ Estaduais / Receita Federal do Brasil.
- **URLs oficiais consultadas:**
  - Portal Nacional da NF-e: https://www.nfe.fazenda.gov.br/portal/
  - Nota Técnica 2025.002 (Reforma Tributária do Consumo — EC 132/2023 e LC 214/2025) e revisões 2026 (v1.40–v1.6x).
- **Vigência e conclusões técnicas:**
  - **NF-e modelo 55:** Operações de venda, entrada, devolução, remessa, retorno, complemento e ajuste. Requer CFOP, NCM, CST/CSOSN, ICMS, ST, DIFAL, FCP, IPI, PIS, Cofins, transporte/frete e grupo de pagamento.
  - **NFC-e modelo 65:** Venda presencial/entrega ao consumidor final; exige CSC (Código de Segurança do Contribuinte) por UF para geração do QR Code oficial e suporta contingência offline conforme regras da SEFAZ da UF.
  - **Transição Tributária (NT 2025.002):** Introduziu o Grupo UB (IBS, CBS, IS, `CST`, `cClassTrib`). Vigência jurídica iniciada em 01/01/2026 com adoção gradual; regras específicas de obrigatoriedade para Simples Nacional e MEI escalonadas para 2027 conforme LC 214/2025.
  - **Eventos permitidos:** Cancelamento dentro do prazo da UF (geralmente 24h para NF-e e 30 min para NFC-e, variando por UF), Carta de Correção Eletrônica (CC-e — apenas NF-e 55, não altera valores/impostos/partes), Inutilização de faixa de numeração.
- **Pendência para produção:** Credenciamento do estabelecimento na SEFAZ de cada UF, emissão de CSC oficial para NFC-e 65, certificado digital e-CNPJ A1/A3 e validação contra os schemas XSD oficiais da SEFAZ em homologação.

---

## 3. CNPJ Alfanumérico (Receita Federal)

- **Órgão competente:** Receita Federal do Brasil (RFB) / SERPRO (Instrução Normativa RFB nº 2.229/2024 e notas técnicas 2025–2026).
- **URLs oficiais consultadas:**
  - Gov.br / Receita Federal — CNPJ Alfanumérico (lançamento oficial em 31/07/2026).
  - Documentação técnica SERPRO / RFB de cálculo do Dígito Verificador.
- **Vigência e conclusões técnicas:**
  - Lançado oficialmente em **31/07/2026** para novas inscrições (CNPJs puramente numéricos existentes permanecem válidos).
  - Mantém **14 caracteres**: 8 posições de raiz (`[0-9A-Z]`), 4 posições de ordem/filial (`[0-9A-Z]`) e 2 dígitos verificadores numéricos (`[0-9]`).
  - **Cálculo do DV (Módulo 11):** Cada caractere dos 12 primeiros (e 13 para o 2º DV) é convertido via `charCodeAt(0) - 48` (`0`..`9` => 0..9; `A`..`Z` => 17..42). Pesos do 1º DV: `[5,4,3,2,9,8,7,6,5,4,3,2]`; pesos do 2º DV: `[6,5,4,3,2,9,8,7,6,5,4,3,2]`. Resto 0 ou 1 => DV = 0; caso contrário, `11 - resto`.
  - Exemplo oficial verificado (SERPRO): raiz/ordem `12ABC34501DE` -> 1º DV = `3` (soma 459, resto 8, 11 - 8 = 3).
  - **Armazenamento:** Todos os identificadores CPF e CNPJ são armazenados como `TEXT` (nunca inteiro).

---

## 4. MEI e Simples Nacional (LC 123/2006 e Resoluções CGSN)

- **Órgão competente:** Comitê Gestor do Simples Nacional (CGSN) / RFB / Portal do Empreendedor.
- **URLs oficiais consultadas:**
  - Lei Complementar nº 123/2006 (Planalto) e Portal do Simples Nacional (`gov.br/empresas-e-negocios`).
  - Salário mínimo nacional 2026: **R$ 1.621,00**.
- **Vigência e conclusões técnicas (Competência 2026):**
  - **MEI Geral:** Limite anual vigente de **R$ 81.000,00** (média de R$ 6.750,00/mês), proporcional aos meses de atividade no ano de abertura.
  - **MEI Caminhoneiro:** Limite anual de **R$ 251.600,00** (INSS de 12% sobre o salário mínimo).
  - **DAS-MEI 2026 (SM R$ 1.621,00):**
    - INSS base (5%): **R$ 81,05**
    - Comércio/Indústria (+ ICMS R$ 1,00): **R$ 82,05**
    - Serviços (+ ISS R$ 5,00): **R$ 86,05**
    - Comércio e Serviços (+ ICMS R$ 1,00 + ISS R$ 5,00): **R$ 87,05**
    - MEI Caminhoneiro (12% INSS = R$ 194,52 + ICMS/ISS): **R$ 195,52 a R$ 200,52**
  - **Ocupações vedadas ao MEI:** Atividades intelectuais regulamentadas por conselho de classe (incluindo **Medicina** e **Odontologia**) **não podem ser MEI**. O sistema bloqueia explicitamente a oferta de MEI para essas atividades e consulta tabela de ocupações permitidas (CNAE) antes de sugerir enquadramento MEI.
  - **Simples Nacional (Anexos I a V):** 6 faixas de RBT12 até R$ 4.800.000,00; fórmula `Alíquota Efetiva = ((RBT12 × Alíquota Nominal) − Parcela a Deduzir) / RBT12`.
  - **Fator R:** `Folha de Salários (12m) / RBT12 >= 28%` enquadra atividades sujeitas ao Fator R no Anexo III; `< 28%` no Anexo V.
  - **Anexo IV:** Não inclui CPP (Contribuição Previdenciária Patronal) no DAS, sendo recolhida à parte.

---

## 5. Receita Saúde (Instrução Normativa RFB nº 2.240/2024)

- **Órgão competente:** Secretaria Especial da Receita Federal do Brasil (RFB).
- **URL oficial consultada:**
  - IN RFB nº 2.240/2024: https://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=142017&visao=compilado
- **Vigência e conclusões técnicas:**
  - Obrigatória desde **01/01/2025** para profissionais de saúde **Pessoa Física** (médicos CRM, dentistas CRO, psicólogos, fisioterapeutas, fonoaudiólogos, terapeutas ocupacionais) na emissão de recibos eletrônicos.
  - Deve ser emitido **na data de cada pagamento efetivado** (pagamentos parcelados geram um recibo por parcela recebida), identificando profissional, pagador (CPF), beneficiário (CPF/paciente), data e valor.
  - **Não se aplica a Pessoa Jurídica (CNPJ):** Clínicas e profissionais PJ emitem NFS-e conforme regras municipais e entregam obrigações PJ cabíveis (como DMED).
  - **Canal oficial:** Aplicativo Receita Saúde / e-CAC (Carnê-Leão Web) com conta gov.br Prata ou Ouro. Como não há API pública aberta de emissão direta para terceiros, o sistema implementa controle por pagamento/parcela, link para o canal oficial e **conciliação manual claramente identificada** (nunca forja recibo oficial da RFB).

---

## 6. SNCR — Sistema Nacional de Controle de Receituários (Anvisa)

- **Órgão competente:** Agência Nacional de Vigilância Sanitária (Anvisa).
- **URLs oficiais consultadas:**
  - Notícia oficial Anvisa (2026): https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2026/anvisa-disponibiliza-api-do-sncr-para-integracao-de-sistemas-de-prescricao-eletronica
  - Base URL Homologação/Treinamento: `https://api-gateway.hmg.apps.anvisa.gov.br/api-sncr/api/v1/`
  - Swagger Homologação: `https://api-gateway.hmg.apps.anvisa.gov.br/api-sncr/swagger-ui/index.html#/`
  - Base URL Produção: `https://api-gateway.prd.apps.anvisa.gov.br/api-sncr/api/v1/`
- **Vigência e conclusões técnicas:**
  - Regulado pela **RDC nº 1.000/2025** e alterado pela **RDC nº 1.046/2026**.
  - **Abrangência:** Receituários sujeitos a controle especial (RCE), retenção (RET) e notificações de receita controladas — **não é emissor universal de receitas simples**.
  - **Calendário vigente:** Período de transição até **03/03/2027**; obrigatoriedade plena da numeração eletrônica via API SNCR para RCE e RET eletrônicas a partir de **04/03/2027**.
  - **Requisitos:** Adesão do software prescritor, habilitação do profissional, assinatura digital qualificada **ICP-Brasil** (e-CPF pessoal — nunca reutilizar e-CNPJ fiscal da clínica), e QR Code oficial `https://sncr.anvisa.gov.br/receita/consultar?numero={numero}` apenas quando numerado oficialmente.
- **Pendência para produção:** Credenciamento da plataforma no gateway Anvisa, habilitação real do profissional prescritor e integração de assinatura qualificada ICP-Brasil pessoal.
- **Catálogo passivo de nomenclatura de medicamentos (Dados Abertos Anvisa / CMED):**
  - Fonte oficial: `https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv` (consultado em 18/12/2026; 26.639 apresentações consolidadas em **6.118** combinações únicas DCB + concentração/forma farmacêutica em `src/modules/references/data/anvisa-cmed-medications.json.gz`, atualizável via `npm run db:import-anvisa`).
  - Finalidade estrita: padronização de nomenclatura DCB e indicação referencial de tarja/modalidade (Simples, Retenção RET ou Controle Especial RCE) — **sem** sugestão automática de medicamentos, posologia, dose ou diagnóstico, e sem vazamento de consultas clínicas para APIs de terceiros.

---

## 7. Atestados Médicos e Odontológicos (CFM / CFO / ITI)

- **Órgãos competentes:** Conselho Federal de Medicina (CFM), Conselho Federal de Odontologia (CFO) e Instituto Nacional de Tecnologia da Informação (ITI).
- **URLs oficiais consultadas:**
  - CFM (Resolução CFM nº 2.382/2024 e notícias 2025–2026): https://portal.cfm.org.br/noticias/cfm-debate-padroes-de-qualidade-em-telemedicina-com-entidade-do-setor-de-tecnologia-e-saude
  - CFO e Prescrição Eletrônica: https://website.cfo.org.br/ e https://prescricao.cfo.org.br
- **Vigência e conclusões técnicas:**
  - **Atesta CFM:** Apesar do reconhecimento da legalidade pelo TCU (julho/2025), a obrigatoriedade e operação compulsória sofreram contestações e liminares judiciais, mantendo-se pendente de consolidação e sem API pública irrestrita de terceiros sem adesão específica. Atestados em papel e digitais ICP-Brasil permanecem válidos conforme normas vigentes. **Decisão de implementação:** Conector Atesta CFM permanece **desligado** por padrão; permite-se apenas rascunho interno claramente marcado ou registro/anexo de documento emitido externamente em canal válido.
  - **CFO (Odontologia):** Plataforma oficial `prescricao.cfo.org.br` gratuita para cirurgiões-dentistas com CRO ativo e certificado ICP-Brasil (e-CPF), sem API pública aberta para emissão automática por terceiros. **Decisão de implementação:** Conector externo desligado; orientação ao portal oficial do CFO, rascunho interno restrito e registro de documento assinado externamente.
  - **CID em atestados:** Oculto por padrão (sigilo médico/odontológico — Código de Ética e LGPD); só pode ser incluído mediante registro explícito da hipótese autorizadora (solicitação/autorização expressa do paciente ou dever legal).
  - **Assinatura:** Exige assinatura pessoal do profissional habilitado (ICP-Brasil quando aplicável); nunca reutilizar automaticamente certificado fiscal da empresa.

---

## 8. LGPD e Segurança da Informação

- **Órgão competente:** Autoridade Nacional de Proteção de Dados (ANPD).
- **URL oficial consultada:**
  - Lei nº 13.709/2018 (LGPD): https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- **Conclusões técnicas aplicadas:**
  - **Separação rigorosa de dados pessoais sensíveis (Art. 5º, II e Art. 11):** Dados de saúde (atendimentos, receitas, atestados, CID, anamnese) residem em tabelas segregadas com controle de acesso clínico explícito (RBAC + RLS), bloqueados para proprietário sem perfil clínico, atendente e contador.
  - **Proibição de vazamento clínico:** Campos de descrição fiscal, logs, notificações abertas, marketing e relatórios contábeis nunca recebem CID, diagnóstico, medicamentos ou notas clínicas.
  - **Bases legais, minimização, direitos do titular e guarda legal:** Registro de finalidade, base legal, consentimento quando aplicável, solicitações de titular (acesso, correção, portabilidade, eliminação) com **bloqueio automático de descarte** quando existir obrigação legal de conservação (ex.: documentos fiscais — prazo mínimo 5 anos CTN; prontuários/registros clínicos — prazo mínimo 20 anos Lei 13.787/2018).

---

## 9. Login Único gov.br e Assinatura Eletrônica gov.br (SGD/MGI e ITI)

- **Órgãos competentes:** Secretaria de Governo Digital (SGD/MGI) e Instituto Nacional de Tecnologia da Informação (ITI).
- **URLs oficiais consultadas:**
  - Login Único gov.br (Homologação OIDC/OAuth 2.0): `https://sso.staging.acesso.gov.br` (`acesso.gov.br`)
  - Assinatura Eletrônica gov.br (ITI): `https://assinatura-api.staging.iti.br` / `https://assinatura-api.iti.br`
  - Decreto nº 8.936/2019 e Portarias SGD/MGI.
- **Vigência e conclusões técnicas:**
  - Tanto o **Login Único gov.br** quanto a **API de Assinatura Eletrônica do ITI** são restritos em produção a órgãos da administração pública, estatais e entidades de interesse público autorizadas com domínio oficial (`.gov.br`, `.jus.br`, `.leg.br`, `.edu.br`), sendo vedados a SaaS privados comerciais em concorrência de mercado.
  - Estudo detalhado e implementação do conector OIDC PKCE (`ENABLE_GOVBR_OIDC=false` por padrão em produção; simulador local em `dev`/demo) documentados em `docs/govbr-viabilidade.md`.
