export type FiscalModel = 'NFSE' | 'NFE_55' | 'NFCE_65' | 'NFAE' | 'CTE' | 'MDFE';
export type FiscalEnvironment = 'demo' | 'homologacao' | 'producao';
export type CoverageStatus =
  | 'simulado'
  | 'implementado_sem_validacao_externa'
  | 'homologado'
  | 'liberado_producao'
  | 'fora_de_escopo';

export interface CoverageEntry {
  id: string;
  model: FiscalModel;
  activity: string;
  regimes: string[];
  uf: string;
  municipalityScope: string;
  provider: string;
  environment: FiscalEnvironment;
  events: string[];
  status: CoverageStatus;
  evidence: string;
  updatedAt: string;
  officialChannelUrl: string;
  guidanceWhenDisabled: string;
}

export const SIMULATION_BANNER = 'SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO';

export const COVERAGE_MATRIX: CoverageEntry[] = [
  {
    id: 'nfse-nacional-demo',
    model: 'NFSE',
    activity: 'Serviços (MEI, técnicos, consultoria, clínicas PJ)',
    regimes: ['MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL'],
    uf: 'BR (Nacional)',
    municipalityScope: 'Municípios conveniados ao Padrão Nacional + MEI em todo o Brasil',
    provider: 'NFSE_NACIONAL (Simulador Determinístico Local)',
    environment: 'demo',
    events: ['EMITIR_DPS', 'CONSULTAR', 'CANCELAR', 'SUBSTITUIR'],
    status: 'simulado',
    evidence: 'Testes automatizados unitários, integração e E2E com XML DPS padrão nacional e marca de simulação.',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica',
    guidanceWhenDisabled: 'Use o Emissor Nacional Oficial em nfse.gov.br.',
  },
  {
    id: 'nfse-nacional-homolog',
    model: 'NFSE',
    activity: 'Serviços (MEI e PJ em municípios aderentes ao SNNFSe)',
    regimes: ['MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL'],
    uf: 'BR (Nacional)',
    municipalityScope: 'Municípios aderentes ao ADN / SNNFSe',
    provider: 'NFSE_NACIONAL (SEFIN Produção Restrita mTLS)',
    environment: 'homologacao',
    events: ['EMITIR_DPS', 'CONSULTAR_DPS', 'CONSULTAR_CHAVE', 'CANCELAR', 'SUBSTITUIR'],
    status: 'implementado_sem_validacao_externa',
    evidence:
      'Cliente REST/mTLS implementado contra sefin.producaorestrita.nfse.gov.br/API/SefinNacional (GZip+Base64 DPS XML). Pendente certificado A1 real de CNPJ credenciado para validação externa.',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/documentacao-atual',
    guidanceWhenDisabled:
      'Configure um certificado ICP-Brasil A1 válido para testar na Produção Restrita ou utilize o ambiente de Demonstração.',
  },
  {
    id: 'nfse-nacional-prod',
    model: 'NFSE',
    activity: 'Serviços em Produção',
    regimes: ['MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL'],
    uf: 'BR (Nacional)',
    municipalityScope: 'Municípios conveniados ao Padrão Nacional',
    provider: 'NFSE_NACIONAL (SEFIN Produção)',
    environment: 'producao',
    events: ['EMITIR_DPS', 'CONSULTAR', 'CANCELAR', 'SUBSTITUIR'],
    status: 'implementado_sem_validacao_externa',
    evidence: 'Bloqueado por padrão (ALLOW_FISCAL_PRODUCTION=false e credenciamento pendente).',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.nfse.gov.br/',
    guidanceWhenDisabled:
      'Produção bloqueada até homologação formal com certificado A1 real, validação XSD oficial e habilitação explícita do emissor.',
  },
  {
    id: 'nfe-55-demo',
    model: 'NFE_55',
    activity: 'Comércio, venda de peças, devolução, remessa, retorno, entrada, complemento e ajuste',
    regimes: ['MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL'],
    uf: 'SP, RJ, MG, PR, SC, RS, BA, DF (Simulado)',
    municipalityScope: 'SEFAZ Estadual (Simulador Determinístico NT 2025.002 IBS/CBS)',
    provider: 'SEFAZ_NFE_SIMULADOR',
    environment: 'demo',
    events: ['EMITIR', 'CONSULTAR', 'CANCELAR', 'CCE', 'INUTILIZAR'],
    status: 'simulado',
    evidence: 'Simulador determinístico com CFOP, NCM, CST/CSOSN, ICMS, ST, DIFAL, FCP, IPI, PIS/Cofins e Grupo UB (IBS/CBS).',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.nfe.fazenda.gov.br/portal/',
    guidanceWhenDisabled: 'Emita pelo portal da SEFAZ da sua UF ou emissor credenciado.',
  },
  {
    id: 'nfce-65-demo',
    model: 'NFCE_65',
    activity: 'Venda ao consumidor final presencial/entrega',
    regimes: ['MEI', 'SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL'],
    uf: 'UFs com NFC-e (exceto restrições locais como SAT/CF-e quando exigido)',
    municipalityScope: 'SEFAZ Estadual (Simulador com CSC, troco, QR Code de treino e contingência)',
    provider: 'SEFAZ_NFCE_SIMULADOR',
    environment: 'demo',
    events: ['EMITIR', 'CONSULTAR', 'CANCELAR', 'INUTILIZAR', 'CONTINGENCIA'],
    status: 'simulado',
    evidence: 'Simulador determinístico com validação de CSC, pagamentos, troco e modo contingência.',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.nfe.fazenda.gov.br/portal/',
    guidanceWhenDisabled: 'Verifique credenciamento de NFC-e e geração de CSC na SEFAZ da sua UF.',
  },
  {
    id: 'nfae-info',
    model: 'NFAE',
    activity: 'Nota Fiscal Avulsa Eletrônica (MEI ou PF eventual sem inscrição estadual)',
    regimes: ['MEI', 'AUTONOMO_PF'],
    uf: 'Conforme SEFAZ Estadual',
    municipalityScope: 'SEFAZ da UF do remetente',
    provider: 'CANAL_OFICIAL_SEFAZ',
    environment: 'producao',
    events: [],
    status: 'fora_de_escopo',
    evidence: 'Avaliada para atividades compatíveis: emitida diretamente no portal da SEFAZ estadual (não há API nacional unificada).',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.nfe.fazenda.gov.br/portal/',
    guidanceWhenDisabled:
      'Para operações eventuais sem Inscrição Estadual, utilize a NFA-e diretamente no portal da SEFAZ do seu estado.',
  },
  {
    id: 'cte-mdfe-out',
    model: 'CTE',
    activity: 'Transporte de cargas (CT-e / MDF-e) e Comunicação',
    regimes: ['SIMPLES_NACIONAL', 'LUCRO_PRESUMIDO', 'LUCRO_REAL'],
    uf: 'BR',
    municipalityScope: 'SEFAZ Estadual',
    provider: 'FORA_DO_ESCOPO_MVP',
    environment: 'producao',
    events: [],
    status: 'fora_de_escopo',
    evidence: 'Fora da primeira entrega por não integrar os fluxos principais de MEI técnico, comércio local e saúde.',
    updatedAt: '2026-12-18',
    officialChannelUrl: 'https://www.cte.fazenda.gov.br/portal/',
    guidanceWhenDisabled: 'Módulo de transporte (CT-e/MDF-e) desabilitado neste plano; utilize o emissor oficial da SEFAZ.',
  },
];

export function checkOperationCoverage(params: {
  model: FiscalModel;
  environment: FiscalEnvironment;
  productionAccredited: boolean;
}): { allowed: boolean; status: CoverageStatus; reason?: string; officialChannelUrl: string } {
  const entry = COVERAGE_MATRIX.find(
    (c) => c.model === params.model && c.environment === params.environment,
  );

  if (params.environment === 'producao') {
    const globalProdEnabled = process.env.ALLOW_FISCAL_PRODUCTION === 'true';
    if (!globalProdEnabled || !params.productionAccredited) {
      return {
        allowed: false,
        status: entry?.status ?? 'implementado_sem_validacao_externa',
        reason:
          'Transmissão em PRODUÇÃO está bloqueada por padrão. Exige credenciamento do emissor, certificado ICP-Brasil válido, homologação concluída e habilitação explícita (ALLOW_FISCAL_PRODUCTION=true).',
        officialChannelUrl:
          entry?.officialChannelUrl ?? 'https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica',
      };
    }
  }

  if (!entry || entry.status === 'fora_de_escopo') {
    return {
      allowed: false,
      status: 'fora_de_escopo',
      reason:
        entry?.guidanceWhenDisabled ??
        `Modelo ${params.model} sem cobertura habilitada no ambiente ${params.environment}.`,
      officialChannelUrl: entry?.officialChannelUrl ?? 'https://www.gov.br/nfse',
    };
  }

  return {
    allowed: true,
    status: entry.status,
    officialChannelUrl: entry.officialChannelUrl,
  };
}
