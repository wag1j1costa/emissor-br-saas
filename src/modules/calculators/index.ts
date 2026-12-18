import Decimal from 'decimal.js';

export interface CalculationStep {
  label: string;
  formula: string;
  value: string;
}

export interface CalculationResult<T = Record<string, string | number | boolean | null>> {
  status: 'ok' | 'blocked_missing_params';
  competence: string;
  jurisdiction: string;
  effectiveFrom: string;
  officialSource: string;
  tableVersion: string;
  roundingRule: string;
  isEstimate: boolean;
  blockingReasons: string[];
  warnings: string[];
  limitations: string[];
  inputs: Record<string, unknown>;
  outputs: T | null;
  memory: CalculationStep[];
}

// ============================================================================
// TABELAS VERSIONADAS POR COMPETÊNCIA (APROVADAS COM FONTE OFICIAL)
// ============================================================================

interface MeiTableVersion {
  year: number;
  version: string;
  effectiveFrom: string;
  officialSource: string;
  minimumWage: string;
  annualLimitGeral: string;
  annualLimitCaminhoneiro: string;
  icmsFixed: string;
  issFixed: string;
}

const MEI_TABLES: Record<number, MeiTableVersion> = {
  2025: {
    year: 2025,
    version: 'MEI-2025.1',
    effectiveFrom: '2025-01-01',
    officialSource: 'LC 123/2006 + Decreto Salário Mínimo 2025 (R$ 1.518,00)',
    minimumWage: '1518.00',
    annualLimitGeral: '81000.00',
    annualLimitCaminhoneiro: '251600.00',
    icmsFixed: '1.00',
    issFixed: '5.00',
  },
  2026: {
    year: 2026,
    version: 'MEI-2026.1',
    effectiveFrom: '2026-01-01',
    officialSource: 'LC 123/2006 + Salário Mínimo 2026 (R$ 1.621,00) / CGSN',
    minimumWage: '1621.00',
    annualLimitGeral: '81000.00',
    annualLimitCaminhoneiro: '251600.00',
    icmsFixed: '1.00',
    issFixed: '5.00',
  },
};

export interface SimplesBracket {
  faixa: number;
  maxRbt12: string;
  nominalRatePct: string;
  deduction: string;
}

export type SimplesAnexo = 'I' | 'II' | 'III' | 'IV' | 'V';

const SIMPLES_ANEXOS: Record<SimplesAnexo, SimplesBracket[]> = {
  I: [
    { faixa: 1, maxRbt12: '180000.00', nominalRatePct: '4.00', deduction: '0.00' },
    { faixa: 2, maxRbt12: '360000.00', nominalRatePct: '7.30', deduction: '5940.00' },
    { faixa: 3, maxRbt12: '720000.00', nominalRatePct: '9.50', deduction: '13860.00' },
    { faixa: 4, maxRbt12: '1800000.00', nominalRatePct: '10.70', deduction: '22500.00' },
    { faixa: 5, maxRbt12: '3600000.00', nominalRatePct: '14.30', deduction: '87300.00' },
    { faixa: 6, maxRbt12: '4800000.00', nominalRatePct: '19.00', deduction: '378000.00' },
  ],
  II: [
    { faixa: 1, maxRbt12: '180000.00', nominalRatePct: '4.50', deduction: '0.00' },
    { faixa: 2, maxRbt12: '360000.00', nominalRatePct: '7.80', deduction: '5940.00' },
    { faixa: 3, maxRbt12: '720000.00', nominalRatePct: '10.00', deduction: '13860.00' },
    { faixa: 4, maxRbt12: '1800000.00', nominalRatePct: '11.20', deduction: '22500.00' },
    { faixa: 5, maxRbt12: '3600000.00', nominalRatePct: '14.70', deduction: '85500.00' },
    { faixa: 6, maxRbt12: '4800000.00', nominalRatePct: '30.00', deduction: '720000.00' },
  ],
  III: [
    { faixa: 1, maxRbt12: '180000.00', nominalRatePct: '6.00', deduction: '0.00' },
    { faixa: 2, maxRbt12: '360000.00', nominalRatePct: '11.20', deduction: '9360.00' },
    { faixa: 3, maxRbt12: '720000.00', nominalRatePct: '13.50', deduction: '17640.00' },
    { faixa: 4, maxRbt12: '1800000.00', nominalRatePct: '16.00', deduction: '35640.00' },
    { faixa: 5, maxRbt12: '3600000.00', nominalRatePct: '21.00', deduction: '125640.00' },
    { faixa: 6, maxRbt12: '4800000.00', nominalRatePct: '33.00', deduction: '648000.00' },
  ],
  IV: [
    { faixa: 1, maxRbt12: '180000.00', nominalRatePct: '4.50', deduction: '0.00' },
    { faixa: 2, maxRbt12: '360000.00', nominalRatePct: '9.00', deduction: '8100.00' },
    { faixa: 3, maxRbt12: '720000.00', nominalRatePct: '10.20', deduction: '12420.00' },
    { faixa: 4, maxRbt12: '1800000.00', nominalRatePct: '14.00', deduction: '39780.00' },
    { faixa: 5, maxRbt12: '3600000.00', nominalRatePct: '22.00', deduction: '183780.00' },
    { faixa: 6, maxRbt12: '4800000.00', nominalRatePct: '33.00', deduction: '828000.00' },
  ],
  V: [
    { faixa: 1, maxRbt12: '180000.00', nominalRatePct: '15.50', deduction: '0.00' },
    { faixa: 2, maxRbt12: '360000.00', nominalRatePct: '18.00', deduction: '4500.00' },
    { faixa: 3, maxRbt12: '720000.00', nominalRatePct: '19.50', deduction: '9900.00' },
    { faixa: 4, maxRbt12: '1800000.00', nominalRatePct: '20.50', deduction: '17100.00' },
    { faixa: 5, maxRbt12: '3600000.00', nominalRatePct: '23.00', deduction: '62100.00' },
    { faixa: 6, maxRbt12: '4800000.00', nominalRatePct: '30.50', deduction: '540000.00' },
  ],
};

// ============================================================================
// 1. CALCULADORA MEI (DAS FIXO + LIMITE ANUAL/PROPORCIONAL — SEM % FICTÍCIA)
// ============================================================================

export interface MeiCalcInput {
  competence: string; // YYYY-MM
  activity: 'COMERCIO' | 'SERVICOS' | 'COMERCIO_SERVICOS' | 'CAMINHONEIRO';
  billedRevenueYtd: number | string;
  unbilledRevenueYtd?: number | string;
  documentedAdjustments?: number | string;
  monthsActiveInYear: number; // 1..12 (para limite proporcional)
  monthsElapsedInYear: number; // 1..12 (para projeção)
}

export function calculateMei(input: MeiCalcInput): CalculationResult<{
  dasMonthly: string;
  inssPart: string;
  icmsPart: string;
  issPart: string;
  totalRevenueYtd: string;
  applicableLimit: string;
  remainingLimit: string;
  utilizationPct: string;
  projectedAnnualRevenue: string;
  exceedsLimit: boolean;
  exceedsByMoreThan20Pct: boolean;
}> {
  const year = Number(input.competence.slice(0, 4));
  const table = MEI_TABLES[year];
  const blockingReasons: string[] = [];

  if (!table) {
    blockingReasons.push(
      `Tabela oficial do MEI para o ano ${year} ainda não está versionada no sistema. Competências disponíveis: ${Object.keys(MEI_TABLES).join(', ')}.`,
    );
  }
  if (!input.monthsActiveInYear || input.monthsActiveInYear < 1 || input.monthsActiveInYear > 12) {
    blockingReasons.push('Informe a quantidade de meses ativos no ano (entre 1 e 12) para calcular o limite proporcional.');
  }
  if (!input.monthsElapsedInYear || input.monthsElapsedInYear < 1 || input.monthsElapsedInYear > 12) {
    blockingReasons.push('Informe a quantidade de meses já decorridos no ano (entre 1 e 12).');
  }

  if (blockingReasons.length > 0 || !table) {
    return {
      status: 'blocked_missing_params',
      competence: input.competence,
      jurisdiction: 'Federal (Brasil)',
      effectiveFrom: table?.effectiveFrom ?? 'Não publicada',
      officialSource: table?.officialSource ?? 'Aguardando publicação oficial',
      tableVersion: table?.version ?? 'INDISPONIVEL',
      roundingRule: 'ROUND_HALF_UP com 2 casas decimais (Decimal exato)',
      isEstimate: true,
      blockingReasons,
      warnings: [],
      limitations: ['Cálculo bloqueado por ausência de tabela vigente ou parâmetros obrigatórios.'],
      inputs: { ...input },
      outputs: null,
      memory: [],
    };
  }

  const sm = new Decimal(table.minimumWage);
  const inssRate = input.activity === 'CAMINHONEIRO' ? new Decimal('0.12') : new Decimal('0.05');
  const inssPart = sm.mul(inssRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const icmsPart =
    input.activity === 'COMERCIO' || input.activity === 'COMERCIO_SERVICOS' || input.activity === 'CAMINHONEIRO'
      ? new Decimal(table.icmsFixed)
      : new Decimal(0);
  const issPart =
    input.activity === 'SERVICOS' || input.activity === 'COMERCIO_SERVICOS' || input.activity === 'CAMINHONEIRO'
      ? new Decimal(table.issFixed)
      : new Decimal(0);
  const dasMonthly = inssPart.plus(icmsPart).plus(issPart).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const annualFull =
    input.activity === 'CAMINHONEIRO' ? new Decimal(table.annualLimitCaminhoneiro) : new Decimal(table.annualLimitGeral);
  const applicableLimit = annualFull
    .div(12)
    .mul(input.monthsActiveInYear)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const totalRev = new Decimal(input.billedRevenueYtd || 0)
    .plus(input.unbilledRevenueYtd || 0)
    .plus(input.documentedAdjustments || 0)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const remaining = applicableLimit.minus(totalRev).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const utilizationPct = applicableLimit.gt(0)
    ? totalRev.div(applicableLimit).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    : new Decimal(0);

  const projectedAnnual = totalRev
    .div(input.monthsElapsedInYear)
    .mul(input.monthsActiveInYear)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const exceedsLimit = totalRev.gt(applicableLimit);
  const exceedsByMoreThan20Pct = totalRev.gt(applicableLimit.mul('1.2'));

  const warnings: string[] = [];
  if (exceedsByMoreThan20Pct) {
    warnings.push(
      'ATENÇÃO: Receita excedeu o teto em mais de 20% — risco de desenquadramento retroativo ao início do ano-calendário. Procure um contador imediatamente.',
    );
  } else if (exceedsLimit) {
    warnings.push('ATENÇÃO: Receita ultrapassou o limite MEI em até 20% — sujeito a guia complementar e desenquadramento no ano seguinte.');
  } else if (projectedAnnual.gt(applicableLimit)) {
    warnings.push('Projeção no ritmo atual indica estouro do limite MEI antes do fim do ano.');
  }

  return {
    status: 'ok',
    competence: input.competence,
    jurisdiction: 'Federal (Brasil)',
    effectiveFrom: table.effectiveFrom,
    officialSource: table.officialSource,
    tableVersion: table.version,
    roundingRule: 'ROUND_HALF_UP com 2 casas decimais (Decimal exato)',
    isEstimate: true,
    blockingReasons: [],
    warnings,
    limitations: [
      'O MEI paga valor fixo mensal (DAS-MEI) e NÃO uma porcentagem por nota fiscal emitida.',
      'Receitas sem emissão de nota e vendas em dinheiro/Pix entram no limite anual do MEI.',
      'Revise anualmente a lista de ocupações permitidas no CGSN com seu contador.',
    ],
    inputs: { ...input },
    outputs: {
      dasMonthly: dasMonthly.toFixed(2),
      inssPart: inssPart.toFixed(2),
      icmsPart: icmsPart.toFixed(2),
      issPart: issPart.toFixed(2),
      totalRevenueYtd: totalRev.toFixed(2),
      applicableLimit: applicableLimit.toFixed(2),
      remainingLimit: remaining.toFixed(2),
      utilizationPct: utilizationPct.toFixed(2),
      projectedAnnualRevenue: projectedAnnual.toFixed(2),
      exceedsLimit,
      exceedsByMoreThan20Pct,
    },
    memory: [
      { label: 'INSS mensal fixo', formula: `${sm.toFixed(2)} × ${inssRate.mul(100).toFixed(0)}%`, value: `R$ ${inssPart.toFixed(2)}` },
      { label: 'ICMS + ISS fixo', formula: `R$ ${icmsPart.toFixed(2)} + R$ ${issPart.toFixed(2)}`, value: `R$ ${icmsPart.plus(issPart).toFixed(2)}` },
      { label: 'DAS mensal estimado', formula: 'INSS + ICMS + ISS', value: `R$ ${dasMonthly.toFixed(2)}` },
      { label: 'Limite aplicável (proporcional)', formula: `(${annualFull.toFixed(2)} / 12) × ${input.monthsActiveInYear}`, value: `R$ ${applicableLimit.toFixed(2)}` },
      { label: 'Faturamento acumulado total', formula: 'Com nota + Sem nota + Ajustes', value: `R$ ${totalRev.toFixed(2)}` },
      { label: 'Projeção no ano', formula: `(${totalRev.toFixed(2)} / ${input.monthsElapsedInYear}) × ${input.monthsActiveInYear}`, value: `R$ ${projectedAnnual.toFixed(2)}` },
    ],
  };
}

// ============================================================================
// 2. CALCULADORA SIMPLES NACIONAL (ANEXOS I-V + FATOR R + INÍCIO DE ATIVIDADE)
// ============================================================================

export interface SimplesCalcInput {
  competence: string; // YYYY-MM
  anexo: SimplesAnexo;
  rbt12?: number | string | null;
  monthlyRevenue: number | string;
  isFirstYear?: boolean;
  monthsOpen?: number;
  subjectToFatorR?: boolean;
  payroll12m?: number | string | null;
}

export function calculateSimplesNacional(input: SimplesCalcInput): CalculationResult<{
  appliedAnexo: SimplesAnexo;
  faixa: number;
  rbt12Used: string;
  fatorRPct: string | null;
  nominalRatePct: string;
  deductionAmount: string;
  effectiveRatePct: string;
  estimatedDas: string;
}> {
  const blockingReasons: string[] = [];
  const warnings: string[] = [];

  if (input.monthlyRevenue === undefined || input.monthlyRevenue === null || new Decimal(input.monthlyRevenue).lte(0)) {
    blockingReasons.push('Informe a receita bruta do mês (maior que zero).');
  }

  let rbt12Dec: Decimal | null = null;
  if (input.rbt12 !== undefined && input.rbt12 !== null && input.rbt12 !== '') {
    rbt12Dec = new Decimal(input.rbt12);
  } else if (input.isFirstYear && input.monthsOpen && input.monthsOpen >= 1) {
    // Regra de proporcionalização LC 123/2006 para início de atividade (média × 12)
    rbt12Dec = new Decimal(input.monthlyRevenue || 0).mul(12).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    warnings.push(
      'Início de atividade: RBT12 proporcionalizada pela receita do mês × 12 (regra simplificada; confirme meses anteriores no PGDAS-D).',
    );
  } else {
    blockingReasons.push('Informe o RBT12 (Receita Bruta dos últimos 12 meses) ou marque "Início de atividade".');
  }

  if (input.subjectToFatorR && (input.payroll12m === undefined || input.payroll12m === null || input.payroll12m === '')) {
    blockingReasons.push('Para atividades sujeitas ao Fator R, informe a Folha de Salários + Pró-labore dos últimos 12 meses.');
  }

  if (rbt12Dec && rbt12Dec.gt('4800000.00')) {
    blockingReasons.push('RBT12 acima de R$ 4.800.000,00 ultrapassa o limite federal do Simples Nacional (LC 123/2006).');
  }

  if (blockingReasons.length > 0 || !rbt12Dec) {
    return {
      status: 'blocked_missing_params',
      competence: input.competence,
      jurisdiction: 'Federal / CGSN (LC 123/2006)',
      effectiveFrom: '2018-01-01',
      officialSource: 'Lei Complementar nº 123/2006 (Anexos I a V vigentes em 2026)',
      tableVersion: 'SIMPLES-LC123-2026.1',
      roundingRule: 'Alíquota efetiva com 4 casas decimais; DAS arredondado ROUND_HALF_UP (2 casas)',
      isEstimate: true,
      blockingReasons,
      warnings,
      limitations: ['Cálculo bloqueado por falta de parâmetros obrigatórios ou excesso de teto.'],
      inputs: { ...input },
      outputs: null,
      memory: [],
    };
  }

  let appliedAnexo: SimplesAnexo = input.anexo;
  let fatorRPct: string | null = null;
  const memory: CalculationStep[] = [];

  if (input.subjectToFatorR && rbt12Dec.gt(0)) {
    const payroll = new Decimal(input.payroll12m || 0);
    const ratio = payroll.div(rbt12Dec);
    fatorRPct = ratio.mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    appliedAnexo = ratio.gte('0.28') ? 'III' : 'V';
    memory.push({
      label: 'Cálculo do Fator R',
      formula: `${payroll.toFixed(2)} / ${rbt12Dec.toFixed(2)}`,
      value: `${fatorRPct}% → Enquadramento no Anexo ${appliedAnexo}`,
    });
  }

  if (appliedAnexo === 'IV') {
    warnings.push('Anexo IV não inclui CPP (INSS Patronal de 20%) no DAS — recolhimento separado na folha.');
  }
  if (rbt12Dec.gt('3600000.00')) {
    warnings.push('RBT12 acima do sublimite estadual/municipal (R$ 3.600.000,00): ICMS e ISS podem ser recolhidos fora do DAS.');
  }

  const brackets = SIMPLES_ANEXOS[appliedAnexo];
  const bracket =
    brackets.find((b) => rbt12Dec!.lte(new Decimal(b.maxRbt12))) ?? brackets[brackets.length - 1];

  const nominal = new Decimal(bracket.nominalRatePct).div(100);
  const deduction = new Decimal(bracket.deduction);
  const effectiveRate = rbt12Dec.gt(0)
    ? rbt12Dec.mul(nominal).minus(deduction).div(rbt12Dec)
    : nominal;
  const effectivePct = effectiveRate.mul(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const monthlyRev = new Decimal(input.monthlyRevenue);
  const das = monthlyRev.mul(effectiveRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  memory.push(
    { label: 'Faixa identificada', formula: `Anexo ${appliedAnexo} — RBT12 R$ ${rbt12Dec.toFixed(2)}`, value: `${bracket.faixa}ª Faixa` },
    { label: 'Alíquota Nominal / Parcela a Deduzir', formula: 'Tabela LC 123/2006', value: `${bracket.nominalRatePct}% / R$ ${deduction.toFixed(2)}` },
    {
      label: 'Alíquota Efetiva',
      formula: `((${rbt12Dec.toFixed(2)} × ${bracket.nominalRatePct}%) − ${deduction.toFixed(2)}) / ${rbt12Dec.toFixed(2)}`,
      value: `${effectivePct.toFixed(4)}%`,
    },
    {
      label: 'DAS Estimado da Competência',
      formula: `R$ ${monthlyRev.toFixed(2)} × ${effectivePct.toFixed(4)}%`,
      value: `R$ ${das.toFixed(2)}`,
    },
  );

  return {
    status: 'ok',
    competence: input.competence,
    jurisdiction: 'Federal / CGSN (LC 123/2006)',
    effectiveFrom: '2018-01-01',
    officialSource: 'Lei Complementar nº 123/2006 (Anexos I a V vigentes em 2026)',
    tableVersion: 'SIMPLES-LC123-2026.1',
    roundingRule: 'Alíquota efetiva com 4 casas decimais; DAS arredondado ROUND_HALF_UP (2 casas)',
    isEstimate: true,
    blockingReasons: [],
    warnings,
    limitations: [
      'Estimativa para planejamento; não substitui a apuração oficial no PGDAS-D.',
      'Segregações de ICMS-ST, monofásico, exportação ou ISS retido alteram o valor efetivo da guia.',
    ],
    inputs: { ...input },
    outputs: {
      appliedAnexo,
      faixa: bracket.faixa,
      rbt12Used: rbt12Dec.toFixed(2),
      fatorRPct,
      nominalRatePct: bracket.nominalRatePct,
      deductionAmount: deduction.toFixed(2),
      effectiveRatePct: effectivePct.toFixed(4),
      estimatedDas: das.toFixed(2),
    },
    memory,
  };
}

// ============================================================================
// 3. CALCULADORA DE SERVIÇOS (ISS + RETENÇÕES NA FONTE vs IMPOSTO PRÓPRIO + PREÇO REVERSO)
// ============================================================================

export interface ServiceTaxCalcInput {
  competence: string;
  mode: 'GROSS_TO_NET' | 'TARGET_NET_TO_GROSS';
  amount: number | string; // Gross se GROSS_TO_NET; TargetNet se TARGET_NET_TO_GROSS
  issRatePct?: number | string | null;
  issRetained: boolean;
  irrfRatePct?: number | string;
  inssRatePct?: number | string;
  pccRatePct?: number | string; // PIS/COFINS/CSLL (ex.: 4,65%)
  ownTaxRatePct?: number | string; // Imposto próprio adicional (NÃO deduzido pelo tomador)
}

export function calculateServiceNet(input: ServiceTaxCalcInput): CalculationResult<{
  grossAmount: string;
  issAmount: string;
  issRetainedAmount: string;
  issOwnAmount: string;
  federalRetentionsAmount: string;
  totalWithheldByClient: string;
  netToReceiveFromClient: string;
  ownTaxEstimated: string;
  netAfterOwnTax: string;
}> {
  const blockingReasons: string[] = [];
  if (input.issRatePct === undefined || input.issRatePct === null || input.issRatePct === '') {
    blockingReasons.push('Informe a alíquota de ISS do município (entre 2% e 5%, ou 0% se isento/MEI) — o sistema não inventa alíquota municipal.');
  }
  const baseInput = new Decimal(input.amount || 0);
  if (baseInput.lte(0)) {
    blockingReasons.push('Informe um valor maior que R$ 0,00.');
  }

  const issPct = new Decimal(input.issRatePct || 0);
  const irrfPct = new Decimal(input.irrfRatePct || 0);
  const inssPct = new Decimal(input.inssRatePct || 0);
  const pccPct = new Decimal(input.pccRatePct || 0);
  const ownPct = new Decimal(input.ownTaxRatePct || 0);

  const retainedRateSum = (input.issRetained ? issPct : new Decimal(0)).plus(irrfPct).plus(inssPct).plus(pccPct);
  if (retainedRateSum.gte(100)) {
    blockingReasons.push('Soma das retenções não pode ser igual ou superior a 100%.');
  }

  if (blockingReasons.length > 0) {
    return {
      status: 'blocked_missing_params',
      competence: input.competence,
      jurisdiction: 'Municipal (ISS LC 116/2003) + Federal (Retenções na fonte)',
      effectiveFrom: '2026-01-01',
      officialSource: 'LC 116/2003 + RIR/2018 + IN RFB Retenções Federais',
      tableVersion: 'SERVICOS-2026.1',
      roundingRule: 'ROUND_HALF_UP com 2 casas decimais (Decimal exato)',
      isEstimate: true,
      blockingReasons,
      warnings: [],
      limitations: ['Informe a alíquota municipal real de ISS para habilitar o cálculo.'],
      inputs: { ...input },
      outputs: null,
      memory: [],
    };
  }

  // Cálculo direto ou reverso (preço para atingir líquido desejado)
  const gross =
    input.mode === 'TARGET_NET_TO_GROSS'
      ? baseInput.div(new Decimal(1).minus(retainedRateSum.div(100))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : baseInput.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const issAmount = gross.mul(issPct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const issRetainedAmount = input.issRetained ? issAmount : new Decimal(0);
  const issOwnAmount = input.issRetained ? new Decimal(0) : issAmount;

  const federalRetentions = gross
    .mul(irrfPct.plus(inssPct).plus(pccPct))
    .div(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const totalWithheld = issRetainedAmount.plus(federalRetentions).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const netToReceive = gross.minus(totalWithheld).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  // Separa imposto próprio de retenção na fonte para evitar dupla dedução!
  const ownTax = gross.mul(ownPct).div(100).plus(issOwnAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const netAfterOwnTax = netToReceive.minus(ownTax).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    status: 'ok',
    competence: input.competence,
    jurisdiction: 'Municipal (ISS) + Federal (Retenções)',
    effectiveFrom: '2026-01-01',
    officialSource: 'LC 116/2003 + Legislação Federal de Retenções (IRRF/INSS/CSRF)',
    tableVersion: 'SERVICOS-2026.1',
    roundingRule: 'ROUND_HALF_UP com 2 casas decimais',
    isEstimate: true,
    blockingReasons: [],
    warnings: [
      'Retenções na fonte (descontadas pelo cliente na nota) são exibidas separadamente do imposto próprio para evitar dupla dedução.',
    ],
    limitations: [
      'Optantes do Simples Nacional e MEI possuem regras específicas de dispensa de retenções federais — valide com seu contador.',
    ],
    inputs: { ...input },
    outputs: {
      grossAmount: gross.toFixed(2),
      issAmount: issAmount.toFixed(2),
      issRetainedAmount: issRetainedAmount.toFixed(2),
      issOwnAmount: issOwnAmount.toFixed(2),
      federalRetentionsAmount: federalRetentions.toFixed(2),
      totalWithheldByClient: totalWithheld.toFixed(2),
      netToReceiveFromClient: netToReceive.toFixed(2),
      ownTaxEstimated: ownTax.toFixed(2),
      netAfterOwnTax: netAfterOwnTax.toFixed(2),
    },
    memory: [
      {
        label: input.mode === 'TARGET_NET_TO_GROSS' ? 'Valor Bruto necessário (cálculo reverso)' : 'Valor Bruto da Nota',
        formula:
          input.mode === 'TARGET_NET_TO_GROSS'
            ? `${baseInput.toFixed(2)} / (1 − ${retainedRateSum.toFixed(2)}%)`
            : 'Valor informado',
        value: `R$ ${gross.toFixed(2)}`,
      },
      { label: `ISS (${input.issRetained ? 'Retido na fonte' : 'Próprio'})`, formula: `${gross.toFixed(2)} × ${issPct.toFixed(2)}%`, value: `R$ ${issAmount.toFixed(2)}` },
      { label: 'Retenções Federais/INSS na fonte', formula: `${gross.toFixed(2)} × ${irrfPct.plus(inssPct).plus(pccPct).toFixed(2)}%`, value: `R$ ${federalRetentions.toFixed(2)}` },
      { label: 'Líquido a receber do cliente', formula: 'Bruto − Retenções na fonte', value: `R$ ${netToReceive.toFixed(2)}` },
      { label: 'Imposto próprio estimado (pago à parte)', formula: 'Imposto próprio + ISS não retido', value: `R$ ${ownTax.toFixed(2)}` },
      { label: 'Resultado líquido após imposto próprio', formula: 'Líquido recebido − Imposto próprio', value: `R$ ${netAfterOwnTax.toFixed(2)}` },
    ],
  };
}

// ============================================================================
// 4. SIMULAÇÃO COMPARATIVA SAÚDE (PF CARNÊ-LEÃO vs PJ — SEM RECOMENDAÇÃO AUTOMÁTICA)
// ============================================================================

export interface HealthComparisonInput {
  competence: string;
  monthlyGrossRevenue: number | string;
  monthlyDeductibleExpensesPf?: number | string | null;
  monthlyAccountantCostPj?: number | string | null;
  pjSimplesAnexo?: 'III' | 'V';
  estimatedPfIrRatePct?: number | string | null;
}

export function calculateHealthPfVsPj(input: HealthComparisonInput): CalculationResult<{
  pfEstimatedTax: string;
  pfNetEstimated: string;
  pjEstimatedTax: string;
  pjFixedCosts: string;
  pjNetEstimated: string;
  neutralNotice: string;
}> {
  const blockingReasons: string[] = [];
  const gross = new Decimal(input.monthlyGrossRevenue || 0);
  if (gross.lte(0)) {
    blockingReasons.push('Informe o faturamento bruto mensal estimado (maior que zero).');
  }
  if (input.monthlyDeductibleExpensesPf === undefined || input.monthlyDeductibleExpensesPf === null) {
    blockingReasons.push('Informe o total de despesas dedutíveis do Livro-Caixa (PF), mesmo que seja R$ 0,00.');
  }
  if (input.monthlyAccountantCostPj === undefined || input.monthlyAccountantCostPj === null) {
    blockingReasons.push('Informe o custo mensal estimado de contabilidade/taxas PJ para comparação transparente.');
  }

  if (blockingReasons.length > 0) {
    return {
      status: 'blocked_missing_params',
      competence: input.competence,
      jurisdiction: 'Federal (IRPF / Carnê-Leão / Simples Nacional)',
      effectiveFrom: '2026-01-01',
      officialSource: 'IN RFB 2.240/2024 (Receita Saúde) + LC 123/2006',
      tableVersion: 'SAUDE-COMP-2026.1',
      roundingRule: 'ROUND_HALF_UP com 2 casas decimais',
      isEstimate: true,
      blockingReasons,
      warnings: ['Dados insuficientes para simulação comparativa. Preencha todas as premissas.'],
      limitations: ['Medicina e Odontologia não podem optar pelo MEI.'],
      inputs: { ...input },
      outputs: null,
      memory: [],
    };
  }

  const pfExpenses = new Decimal(input.monthlyDeductibleExpensesPf || 0);
  const pfBase = Decimal.max(0, gross.minus(pfExpenses));
  const pfEffectiveIr = new Decimal(input.estimatedPfIrRatePct ?? 22.5).div(100);
  const pfInssCap = new Decimal('1631.48'); // Referência teto contribuinte individual (premissa visível)
  const pfIr = pfBase.mul(pfEffectiveIr).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const pfTaxTotal = pfIr.plus(pfInssCap).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const pfNet = gross.minus(pfExpenses).minus(pfTaxTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  const anexo = input.pjSimplesAnexo || 'III';
  const pjSimples = calculateSimplesNacional({
    competence: input.competence,
    anexo,
    rbt12: gross.mul(12).toFixed(2),
    monthlyRevenue: gross.toFixed(2),
  });
  const pjTax = new Decimal(pjSimples.outputs?.estimatedDas || 0);
  const pjFixed = new Decimal(input.monthlyAccountantCostPj || 0);
  const pjNet = gross.minus(pfExpenses).minus(pjTax).minus(pjFixed).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    status: 'ok',
    competence: input.competence,
    jurisdiction: 'Federal (IRPF Carnê-Leão vs Simples Nacional)',
    effectiveFrom: '2026-01-01',
    officialSource: 'IN RFB 2.240/2024 (Receita Saúde) + LC 123/2006',
    tableVersion: 'SAUDE-COMP-2026.1',
    roundingRule: 'ROUND_HALF_UP com 2 casas decimais',
    isEstimate: true,
    blockingReasons: [],
    warnings: [
      'Esta simulação NÃO recomenda automaticamente um regime tributário. Avalie ISS fixo municipal, Fator R (28% pró-labore), INSS e obrigações acessórias com contador especializado em saúde.',
      'Lembrete legal: Medicina e Odontologia são vedadas ao MEI.',
    ],
    limitations: [
      'Premissa visível PF: alíquota efetiva IRPF informada + INSS contribuinte individual de referência (R$ 1.631,48).',
      'Premissa visível PJ: Simples Nacional Anexo selecionado sobre RBT12 projetada (12 × mês) + custo contábil informado, sem considerar INSS sobre pró-labore.',
    ],
    inputs: { ...input },
    outputs: {
      pfEstimatedTax: pfTaxTotal.toFixed(2),
      pfNetEstimated: pfNet.toFixed(2),
      pjEstimatedTax: pjTax.toFixed(2),
      pjFixedCosts: pjFixed.toFixed(2),
      pjNetEstimated: pjNet.toFixed(2),
      neutralNotice: 'Simulação educacional com premissas explícitas — decisão final requer análise contábil.',
    },
    memory: [
      { label: 'Base PF (Bruto − Livro-Caixa)', formula: `${gross.toFixed(2)} − ${pfExpenses.toFixed(2)}`, value: `R$ ${pfBase.toFixed(2)}` },
      { label: 'Tributos PF estimados (IRPF + INSS ref.)', formula: `(${pfBase.toFixed(2)} × ${pfEffectiveIr.mul(100).toFixed(2)}%) + 1631.48`, value: `R$ ${pfTaxTotal.toFixed(2)}` },
      { label: `DAS PJ estimado (Anexo ${anexo})`, formula: `Alíquota efetiva ${pjSimples.outputs?.effectiveRatePct}%`, value: `R$ ${pjTax.toFixed(2)}` },
      { label: 'Custos fixos PJ informados', formula: 'Contabilidade/certificado/taxas', value: `R$ ${pjFixed.toFixed(2)}` },
    ],
  };
}
