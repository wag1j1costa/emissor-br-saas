export interface TutorialGuide {
  slug: string;
  title: string;
  audience: string;
  estimatedMinutes: number;
  reviewedAt: string;
  summary: string;
  fictionalExample: string;
  steps: Array<{
    title: string;
    detail: string;
    actionLabel: string;
    actionHref: string;
  }>;
  commonError: string;
  solution: string;
}

export const TUTORIALS: TutorialGuide[] = [
  {
    slug: 'primeira-nota-para-cnpj',
    title: 'Minha primeira nota para um CNPJ',
    audience: 'Técnicos, prestadores de serviços e MEIs',
    estimatedMinutes: 4,
    reviewedAt: '18/12/2026',
    summary: 'Passo a passo sem siglas para cadastrar uma empresa cliente, escolher o serviço, revisar valores e emitir uma NFS-e de teste.',
    fictionalExample: 'Técnico Carlos (MEI) presta instalação de rede para a empresa fictícia Alfa Logística Ltda (CNPJ 11.222.333/0001-81) por R$ 450,00.',
    steps: [
      {
        title: '1. Esclareça se o CNPJ é seu ou do cliente',
        detail: 'No Assistente Inicial, informe se você trabalha como MEI/empresa (seu CNPJ) e se quem paga é uma empresa com CNPJ.',
        actionLabel: 'Abrir Assistente Inicial',
        actionHref: '/onboarding',
      },
      {
        title: '2. Cadastre a empresa cliente',
        detail: 'Informe razão social, CNPJ (aceitamos numérico e alfanumérico 2026), e-mail e cidade. Você também pode cadastrar direto durante a emissão.',
        actionLabel: 'Ir para Clientes',
        actionHref: '/clientes',
      },
      {
        title: '3. Confira o código do serviço',
        detail: 'Abra Produtos e Serviços e confira se o serviço tem a descrição pública, classificação nacional (LC 116) e código municipal.',
        actionLabel: 'Abrir Produtos e Serviços',
        actionHref: '/catalogo',
      },
      {
        title: '4. Emita em 4 etapas e baixe o comprovante de teste',
        detail: 'Escolha destinatário, serviço, confira bruto/descontos/líquido e clique em Emitir NFS-e de Teste. No mês seguinte, use "Copiar para novo rascunho" sem duplicar.',
        actionLabel: 'Emitir nota agora',
        actionHref: '/emitir',
      },
    ],
    commonError: 'Falta o código do serviço de instalação em sua cidade (código técnico E0160).',
    solution: 'Abra o cadastro do serviço em Produtos e Serviços, selecione o código municipal correspondente à sua prefeitura e clique em Reenviar.',
  },
  {
    slug: 'mei-prestei-servico',
    title: 'Sou MEI e prestei um serviço',
    audience: 'MEIs prestadores de serviço',
    estimatedMinutes: 3,
    reviewedAt: '18/12/2026',
    summary: 'Entenda o Padrão Nacional da NFS-e para MEI, quando a emissão é obrigatória e como acompanhar seu teto anual de R$ 81.000,00.',
    fictionalExample: 'Eletricista MEI realiza manutenção preventiva mensal de R$ 1.200,00 para um condomínio empresarial.',
    steps: [
      {
        title: '1. Verifique se sua ocupação é permitida no MEI',
        detail: 'Serviços técnicos como eletricista, climatização e informática são permitidos; profissões regulamentadas (como medicina e odontologia) não podem ser MEI.',
        actionLabel: 'Conferir Emissor',
        actionHref: '/configuracoes',
      },
      {
        title: '2. Use o Padrão Nacional da NFS-e',
        detail: 'Para tomador PJ (empresa com CNPJ), a emissão da NFS-e nacional é obrigatória. O DAS-MEI continua fixo mensal (R$ 86,05 em 2026 para serviços).',
        actionLabel: 'Abrir Calculadora MEI',
        actionHref: '/calculadoras',
      },
      {
        title: '3. Emita e acompanhe o limite acumulado',
        detail: 'Registre também receitas sem nota na calculadora MEI para saber quanto falta para o teto anual ou proporcional.',
        actionLabel: 'Emitir NFS-e',
        actionHref: '/emitir',
      },
    ],
    commonError: 'Achar que o MEI paga uma porcentagem de imposto por nota emitida.',
    solution: 'O MEI recolhe guia fixa mensal (DAS-MEI). Use nossa Calculadora MEI para conferir o valor exato da competência e o limite acumulado.',
  },
  {
    slug: 'peca-e-instalacao',
    title: 'Vendi uma peça e fiz a instalação',
    audience: 'Técnicos de manutenção, refrigeração, TI e eletrônica',
    estimatedMinutes: 5,
    reviewedAt: '18/12/2026',
    summary: 'Como registrar uma Ordem de Serviço mista (peças + mão de obra + deslocamento) sem duplicar seu faturamento.',
    fictionalExample: 'Técnico troca compressor de ar-condicionado (peça R$ 800,00) + mão de obra e deslocamento (R$ 400,00) = R$ 1.200,00 totais.',
    steps: [
      {
        title: '1. Cadastre a peça como Produto (com NCM e CFOP) e a mão de obra como Serviço',
        detail: 'Separar produto e serviço no catálogo permite que o motor avalie a operação mista corretamente.',
        actionLabel: 'Abrir Catálogo',
        actionHref: '/catalogo',
      },
      {
        title: '2. Crie a Ordem de Serviço técnica',
        detail: 'Informe equipamento, garantia, peças, mão de obra e deslocamento. O sistema exibe o plano fiscal separado (NF-e/NFC-e para peças + NFS-e para serviço) mantendo o total consolidado de R$ 1.200,00.',
        actionLabel: 'Abrir Ordens de Serviço',
        actionHref: '/agenda',
      },
      {
        title: '3. Solicite revisão contábil se faltar Inscrição Estadual',
        detail: 'Se o emissor não tiver Inscrição Estadual, o sistema alerta antes de dividir documentos automaticamente.',
        actionLabel: 'Ver Matriz Fiscal',
        actionHref: '/configuracoes',
      },
    ],
    commonError: 'Emitir NFS-e pelo total de R$ 1.200,00 e também NF-e de R$ 800,00, duplicando o faturamento para R$ 2.000,00.',
    solution: 'Use o gerador de rascunhos vinculados da Ordem de Serviço: ele separa R$ 400,00 na NFS-e e R$ 800,00 na NF-e/NFC-e.',
  },
  {
    slug: 'paciente-e-outro-pagador',
    title: 'Atendi um paciente e outra pessoa pagou',
    audience: 'Médicos, dentistas e clínicas',
    estimatedMinutes: 3,
    reviewedAt: '18/12/2026',
    summary: 'Como diferenciar paciente (beneficiário), responsável financeiro (pagador) e tomador fiscal sem misturar dados clínicos.',
    fictionalExample: 'Dra. Marina (CRO-SP PF) atende o menor Lucas (beneficiário) e a mãe Ana (pagadora) realiza o pagamento.',
    steps: [
      {
        title: '1. Cadastre paciente e responsável no CRM',
        detail: 'Marque os papéis corretos ("paciente" e "responsável/pagador") e vincule o relacionamento.',
        actionLabel: 'Abrir Pacientes',
        actionHref: '/clientes',
      },
      {
        title: '2. Registre o atendimento na Agenda Clínica',
        detail: 'Selecione o paciente e o pagador separadamente. A agenda clínica fica isolada do funil comercial.',
        actionLabel: 'Abrir Saúde',
        actionHref: '/saude',
      },
      {
        title: '3. Emita recibo Receita Saúde (PF) ou NFS-e (PJ) sem dados clínicos',
        detail: 'No recibo PF informe CPF do pagador e CPF do beneficiário. Nunca coloque CID, diagnóstico ou anamnese em notas fiscais.',
        actionLabel: 'Ir para Receita Saúde',
        actionHref: '/saude',
      },
    ],
    commonError: 'Colocar o CPF do paciente como pagador quando quem pagou foi o responsável, gerando malha fina no IRPF.',
    solution: 'Preencha sempre os campos distintos "Pagador" e "Beneficiário" no módulo Saúde.',
  },
  {
    slug: 'receita-saude-em-parcelas',
    title: 'Receita Saúde em parcelas',
    audience: 'Médicos e dentistas Pessoa Física (IN RFB 2.240/2024)',
    estimatedMinutes: 4,
    reviewedAt: '18/12/2026',
    summary: 'Regra oficial da Receita Federal: cada parcela recebida exige seu próprio recibo na data do pagamento efetivo.',
    fictionalExample: 'Tratamento odontológico de R$ 1.000,00 pago em 2 parcelas de R$ 500,00 em 10/12 e 10/01.',
    steps: [
      {
        title: '1. Lance o atendimento parcelado no módulo Saúde',
        detail: 'Informe o número de parcelas (ex.: 2) e o pagador responsável.',
        actionLabel: 'Abrir Saúde',
        actionHref: '/saude',
      },
      {
        title: '2. Registre um recibo por parcela recebida',
        detail: 'Na data efetiva de cada pagamento, registre a parcela 1/2 e depois a parcela 2/2 vinculadas ao mesmo atendimento.',
        actionLabel: 'Controlar Receita Saúde',
        actionHref: '/saude',
      },
      {
        title: '3. Concilie com o aplicativo oficial Receita Saúde',
        detail: 'Emita no app oficial Receita Saúde / e-CAC e registre o número do comprovante oficial na conciliação manual.',
        actionLabel: 'Ver Fontes Oficiais',
        actionHref: '/ajuda',
      },
    ],
    commonError: 'Emitir um único recibo de R$ 1.000,00 no início do tratamento quando a segunda parcela só entra no mês/ano seguinte.',
    solution: 'A IN RFB 2.240/2024 determina emissão por pagamento efetivo. Registre cada parcela em sua data real.',
  },
  {
    slug: 'certificado-nota-rejeitada',
    title: 'Configurei o certificado e a nota foi rejeitada',
    audience: 'Todos os emissores',
    estimatedMinutes: 4,
    reviewedAt: '18/12/2026',
    summary: 'Como ler a mensagem amigável, conferir a lista de preparação e compartilhar o retorno técnico com seu contador.',
    fictionalExample: 'Emissor tenta transmitir NFS-e sem código municipal ou sem certificado A1 válido para homologação.',
    steps: [
      {
        title: '1. Abra a Lista de Preparação do Emissor',
        detail: 'Em Configurações, veja a situação de cada modelo (NFS-e, NF-e, NFC-e), motivo de bloqueio e teste a conexão.',
        actionLabel: 'Abrir Configurações',
        actionHref: '/configuracoes',
      },
      {
        title: '2. Leia a explicação simples na Central de Notas',
        detail: 'Clique na nota rejeitada para ver o que corrigir e ative "Mostrar detalhes fiscais" para ver o código técnico oficial (ex.: E0160).',
        actionLabel: 'Abrir Central de Notas',
        actionHref: '/notas',
      },
      {
        title: '3. Corrija o cadastro e retransmita sem criar duplicata',
        detail: 'Após corrigir o código municipal ou NCM/CFOP, reenvie o mesmo documento.',
        actionLabel: 'Ir para Notas',
        actionHref: '/notas',
      },
    ],
    commonError: 'Tentar usar certificado fiscal e-CNPJ para assinar prescrições clínicas ou confundir ambiente Demo com Homologação.',
    solution: 'Certificados fiscais e certificados clínicos pessoais (e-CPF ICP-Brasil) são armazenados em cofres separados e nunca misturados.',
  },
  {
    slug: 'corrigir-ou-cancelar-nota',
    title: 'Como corrigir ou cancelar uma nota',
    audience: 'Prestadores de serviço e comerciantes',
    estimatedMinutes: 3,
    reviewedAt: '18/12/2026',
    summary: 'Quando usar cancelamento, substituição (NFS-e) ou Carta de Correção Eletrônica (CC-e apenas em NF-e 55).',
    fictionalExample: 'Nota emitida com erro na descrição do serviço ou valor errado precisa ser cancelada com justificativa formal.',
    steps: [
      {
        title: '1. Nunca tente editar uma nota já autorizada',
        detail: 'Documentos autorizados são imutáveis por exigência legal. Todas as alterações ocorrem por eventos oficiais.',
        actionLabel: 'Abrir Central de Notas',
        actionHref: '/notas',
      },
      {
        title: '2. Escolha o evento permitido pelo modelo',
        detail: 'NFS-e: Cancelamento ou Substituição. NF-e 55: Cancelamento (dentro do prazo da UF) ou CC-e (não altera valores/impostos). NFC-e 65: Cancelamento rápido.',
        actionLabel: 'Gerenciar Eventos',
        actionHref: '/notas',
      },
      {
        title: '3. Registre justificativa clara (mínimo 15 caracteres)',
        detail: 'O protocolo do evento fica gravado na linha do tempo da nota junto ao original preservado.',
        actionLabel: 'Ver Notas',
        actionHref: '/notas',
      },
    ],
    commonError: 'Tentar emitir Carta de Correção (CC-e) para mudar o valor da nota ou para uma NFS-e/NFC-e.',
    solution: 'CC-e só existe na NF-e modelo 55 e não altera valores. Para erro de valor, cancele ou substitua conforme o modelo.',
  },
  {
    slug: 'enviar-mes-ao-contador',
    title: 'Como enviar o mês ao contador',
    audience: 'Empresários, MEIs e clínicas',
    estimatedMinutes: 2,
    reviewedAt: '18/12/2026',
    summary: 'Convide seu contador com perfil exclusivo (sem acesso clínico) ou baixe o pacote mensal organizado por competência.',
    fictionalExample: 'Fechamento de dezembro/2026 com 12 NFS-e autorizadas e 1 cancelada exportadas em um único pacote.',
    steps: [
      {
        title: '1. Convide seu contador na equipe',
        detail: 'O papel "Contador" pode revisar configurações fiscais, calculadoras e baixar notas, mas é bloqueado automaticamente de receitas, atestados e prontuários.',
        actionLabel: 'Gerenciar Equipe',
        actionHref: '/configuracoes',
      },
      {
        title: '2. Baixe o Pacote Mensal do Contador',
        detail: 'Na Central de Notas, escolha a competência (ex.: 2026-12) e clique em "Baixar pacote do contador" com resumo e links seguros para XMLs.',
        actionLabel: 'Abrir Central de Notas',
        actionHref: '/notas',
      },
    ],
    commonError: 'Enviar PDF auxiliar (DANFSe/DANFE) achando que substitui o arquivo XML autorizado.',
    solution: 'O pacote mensal diferencia claramente o documento auxiliar visual do XML eletrônico autorizado.',
  },
];

export interface GlossaryItem {
  term: string;
  plainExplanation: string;
  technicalContext: string;
}

export const GLOSSARY: GlossaryItem[] = [
  {
    term: 'DPS (Declaração de Prestação de Serviços)',
    plainExplanation: 'É o rascunho eletrônico estruturado que o sistema envia para a prefeitura/Padrão Nacional transformar em NFS-e.',
    technicalContext: 'Substitui o antigo conceito de RPS no Sistema Nacional da NFS-e (SNNFSe).',
  },
  {
    term: 'Tomador vs Pagador vs Beneficiário',
    plainExplanation: 'Tomador é quem vai na nota fiscal; Pagador é quem transfere o dinheiro; Beneficiário é quem recebe o serviço ou atendimento (ex.: paciente). Nem sempre são a mesma pessoa!',
    technicalContext: 'Essencial na saúde (Receita Saúde) e contratos corporativos com faturamento centralizado.',
  },
  {
    term: 'Competência vs Regime de Caixa',
    plainExplanation: 'Competência é o mês em que o serviço foi prestado/faturado. Caixa é o dia em que o dinheiro realmente entrou na sua conta.',
    technicalContext: 'Nosso painel mostra a diferença entre faturado (competência) e recebido (caixa).',
  },
  {
    term: 'Código LC 116 e Código Municipal',
    plainExplanation: 'Números oficiais que dizem para a prefeitura qual serviço você prestou (ex.: 14.01 manutenção, 04.01 medicina).',
    technicalContext: 'Tags cTribNac e cTribMun na DPS da NFS-e Nacional.',
  },
  {
    term: 'NCM e CFOP',
    plainExplanation: 'NCM identifica o produto/peça (8 dígitos). CFOP diz qual é a operação (ex.: 5102 venda dentro do estado).',
    technicalContext: 'Obrigatórios em NF-e (modelo 55) e NFC-e (modelo 65).',
  },
  {
    term: 'IBS e CBS (Reforma Tributária)',
    plainExplanation: 'Novos tributos sobre consumo em implantação gradual a partir de 2026 (Nota Técnica 2025.002).',
    technicalContext: 'Grupo UB nos leiautes XML de NF-e/NFC-e e notas técnicas NT 004/007/009 da NFS-e Nacional.',
  },
  {
    term: 'CNPJ Alfanumérico (2026)',
    plainExplanation: 'Novo formato oficial da Receita Federal onde os 12 primeiros caracteres podem ter letras (A-Z) e números, mantendo 14 posições.',
    technicalContext: 'IN RFB 2.229/2024 — cálculo Módulo 11 com valor ASCII - 48.',
  },
  {
    term: 'Receita Saúde',
    plainExplanation: 'Recibo eletrônico obrigatório da Receita Federal para médicos e dentistas Pessoa Física (autônomos), emitido a cada pagamento recebido.',
    technicalContext: 'IN RFB nº 2.240/2024 — não se aplica a clínicas PJ (que emitem NFS-e).',
  },
  {
    term: 'SNCR (Anvisa)',
    plainExplanation: 'Sistema nacional da Anvisa que controla a numeração eletrônica de receitas controladas e de retenção.',
    technicalContext: 'RDC 1.000/2025 e RDC 1.046/2026 — não se aplica a receitas simples.',
  },
];

export interface ErrorHelpItem {
  code: string;
  model: string;
  friendlyMessage: string;
  cause: string;
  howToFix: string;
}

export const ERROR_DICTIONARY: ErrorHelpItem[] = [
  {
    code: 'E0160',
    model: 'NFS-e',
    friendlyMessage: 'Falta o código do serviço em sua cidade.',
    cause: 'O serviço selecionado não possui o código municipal (cTribMun) preenchido.',
    howToFix: 'Abra Produtos e Serviços, edite o serviço, informe o código municipal e tente emitir novamente.',
  },
  {
    code: 'E0161',
    model: 'NFS-e',
    friendlyMessage: 'Falta a classificação nacional do serviço (LC 116).',
    cause: 'Campo cTribNac ausente no cadastro do serviço.',
    howToFix: 'Informe o código nacional de 4 a 6 dígitos (ex.: 14.01 ou 01.07) no cadastro do serviço.',
  },
  {
    code: 'REJ_778',
    model: 'NF-e / NFC-e',
    friendlyMessage: 'O produto precisa de um NCM válido com 8 dígitos.',
    cause: 'NCM vazio ou fora da tabela TIPI.',
    howToFix: 'Edite o produto em Produtos e Serviços e informe os 8 números do NCM.',
  },
  {
    code: 'REJ_462',
    model: 'NFC-e 65',
    friendlyMessage: 'Falta configurar o CSC da NFC-e na sua UF.',
    cause: 'Código de Segurança do Contribuinte não cadastrado para emissão real.',
    howToFix: 'Gere o CSC no portal da SEFAZ do seu estado e salve em Configurações > Emissor.',
  },
  {
    code: 'CERT_MTLS_REQUIRED',
    model: 'NFS-e Homologação',
    friendlyMessage: 'Certificado ICP-Brasil A1 necessário para homologação real.',
    cause: 'A SEFIN Nacional exige autenticação mútua TLS (mTLS).',
    howToFix: 'Cadastre um certificado A1 válido em Configurações ou use o ambiente Demonstração.',
  },
  {
    code: 'TIMEOUT_RECONCILE_REQUIRED',
    model: 'Todos',
    friendlyMessage: 'Tempo esgotado no autorizador — consulte antes de reenviar.',
    cause: 'A resposta não chegou dentro do prazo e a nota pode já ter sido autorizada.',
    howToFix: 'Clique em "Consultar / Reconciliar" na Central de Notas antes de fazer qualquer novo envio.',
  },
];
