import Decimal from 'decimal.js';

/**
 * Normaliza CPF ou CNPJ (inclusive CNPJ alfanumérico vigente a partir de jul/2026)
 * mantendo apenas caracteres [0-9A-Z] em maiúsculas. Sempre tratado como TEXTO.
 */
export function normalizeDocument(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/**
 * Validação oficial de CPF (11 dígitos numéricos + Módulo 11).
 */
export function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += Number(cpf[i]) * (10 - i);
  }
  let dv1 = (sum1 * 10) % 11;
  if (dv1 === 10) dv1 = 0;
  if (dv1 !== Number(cpf[9])) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += Number(cpf[i]) * (11 - i);
  }
  let dv2 = (sum2 * 10) % 11;
  if (dv2 === 10) dv2 = 0;
  return dv2 === Number(cpf[10]);
}

/**
 * Calcula os 2 dígitos verificadores do CNPJ (numérico ou alfanumérico)
 * conforme especificação oficial RFB/SERPRO (IN RFB nº 2.229/2024):
 * valor = charCodeAt(0) - 48 ('0'..'9' => 0..9, 'A'..'Z' => 17..42).
 */
export function computeCnpjCheckDigits(base12: string): string {
  const clean = normalizeDocument(base12);
  if (!/^[0-9A-Z]{12}$/.test(clean)) {
    throw new Error('Base do CNPJ deve conter exatamente 12 caracteres alfanuméricos [0-9A-Z].');
  }

  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum1 = 0;
  for (let i = 0; i < 12; i++) {
    const val = clean.charCodeAt(i) - 48;
    sum1 += val * weights1[i];
  }
  const rem1 = sum1 % 11;
  const dv1 = rem1 < 2 ? 0 : 11 - rem1;

  const base13 = `${clean}${dv1}`;
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum2 = 0;
  for (let i = 0; i < 13; i++) {
    const val = base13.charCodeAt(i) - 48;
    sum2 += val * weights2[i];
  }
  const rem2 = sum2 % 11;
  const dv2 = rem2 < 2 ? 0 : 11 - rem2;

  return `${dv1}${dv2}`;
}

/**
 * Validação oficial de CNPJ numérico E alfanumérico (14 caracteres).
 * Rejeita sequências repetidas como 00000000000000.
 */
export function isValidCnpj(raw: string): boolean {
  const cnpj = normalizeDocument(raw);
  if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) return false;
  if (/^(.)\1{13}$/.test(cnpj)) return false;
  const expected = computeCnpjCheckDigits(cnpj.slice(0, 12));
  return cnpj.slice(12) === expected;
}

export function isValidCpfOrCnpj(raw: string): { valid: boolean; type: 'PF' | 'PJ' | null; normalized: string } {
  const normalized = normalizeDocument(raw);
  if (normalized.length === 11 && /^\d{11}$/.test(normalized)) {
    return { valid: isValidCpf(normalized), type: 'PF', normalized };
  }
  if (normalized.length === 14) {
    return { valid: isValidCnpj(normalized), type: 'PJ', normalized };
  }
  return { valid: false, type: null, normalized };
}

export function formatDocument(raw: string | null | undefined): string {
  if (!raw) return '';
  const clean = normalizeDocument(raw);
  if (clean.length === 11 && /^\d{11}$/.test(clean)) {
    return `${clean.slice(0, 3)}.${clean.slice(3, 6)}.${clean.slice(6, 9)}-${clean.slice(9)}`;
  }
  if (clean.length === 14) {
    return `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5, 8)}/${clean.slice(8, 12)}-${clean.slice(12)}`;
  }
  return raw;
}

export function formatBRL(value: number | string | Decimal): string {
  const dec = new Decimal(value || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(dec.toNumber());
}

export function formatDateBR(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return String(date);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  }).format(d);
}

export function formatDateTimeBR(date: Date | string | null | undefined): string {
  if (!date) return '—';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return String(date);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d);
}

export interface MeiOccupationRule {
  cnae: string;
  occupationName: string;
  meiAllowed: boolean;
  activityGroup: 'servicos' | 'comercio' | 'misto' | 'saude';
  reason: string;
}

/**
 * Referência verificada de ocupações MEI (Portal do Empreendedor / Resolução CGSN).
 * Medicina e Odontologia são explicitamente vedadas ao MEI.
 */
export const MEI_OCCUPATION_RULES: MeiOccupationRule[] = [
  {
    cnae: '4321-5/00',
    occupationName: 'Eletricista independente / Instalação e manutenção elétrica',
    meiAllowed: true,
    activityGroup: 'servicos',
    reason: 'Ocupação permitida ao MEI na lista oficial do CGSN.',
  },
  {
    cnae: '4322-3/02',
    occupationName: 'Instalador e reparador de sistemas centrais de ar condicionado e refrigeração',
    meiAllowed: true,
    activityGroup: 'misto',
    reason: 'Permitido ao MEI. Atenção quando houver fornecimento de peças (operação mista).',
  },
  {
    cnae: '9511-8/00',
    occupationName: 'Técnico de manutenção e reparação de computadores e periféricos',
    meiAllowed: true,
    activityGroup: 'misto',
    reason: 'Permitido ao MEI. Peças vendidas separadamente podem exigir NF-e/NFC-e.',
  },
  {
    cnae: '4751-2/01',
    occupationName: 'Comerciante varejista de equipamentos e suprimentos de informática',
    meiAllowed: true,
    activityGroup: 'comercio',
    reason: 'Permitido ao MEI para comércio varejista.',
  },
  {
    cnae: '4781-4/00',
    occupationName: 'Comerciante varejista de artigos do vestuário e acessórios',
    meiAllowed: true,
    activityGroup: 'comercio',
    reason: 'Permitido ao MEI para comércio varejista.',
  },
  {
    cnae: '9521-5/00',
    occupationName: 'Reparação e manutenção de equipamentos eletroeletrônicos de uso pessoal e doméstico',
    meiAllowed: true,
    activityGroup: 'misto',
    reason: 'Permitido ao MEI.',
  },
  {
    cnae: '8630-5/03',
    occupationName: 'Atividade médica ambulatorial restrita a consultas (Medicina)',
    meiAllowed: false,
    activityGroup: 'saude',
    reason: 'VEDADO AO MEI: Medicina é profissão regulamentada por conselho (CRM). Atue como Pessoa Física (Receita Saúde) ou PJ (Simples Nacional / Lucro Presumido).',
  },
  {
    cnae: '8630-5/04',
    occupationName: 'Atividade odontológica (Odontologia)',
    meiAllowed: false,
    activityGroup: 'saude',
    reason: 'VEDADO AO MEI: Odontologia é profissão regulamentada por conselho (CRO). Atue como Pessoa Física (Receita Saúde) ou PJ (Simples Nacional / Lucro Presumido).',
  },
  {
    cnae: '6201-5/01',
    occupationName: 'Desenvolvimento de programas de computador sob encomenda',
    meiAllowed: false,
    activityGroup: 'servicos',
    reason: 'VEDADO AO MEI: Desenvolvimento de software não integra a lista de ocupações MEI; requer ME/EPP (Simples Nacional ou Lucro Presumido).',
  },
];

export function evaluateMeiEligibility(params: {
  activityType: string;
  cnae?: string | null;
}): { allowed: boolean; message: string; matchedRule?: MeiOccupationRule } {
  const lower = (params.activityType || '').toLowerCase();
  if (
    lower.includes('medic') ||
    lower.includes('odont') ||
    lower.includes('dentist') ||
    lower.includes('saude') ||
    lower.includes('clinica')
  ) {
    return {
      allowed: false,
      message:
        'Medicina e Odontologia não podem ser enquadradas como MEI por serem profissões regulamentadas por conselho de classe (CRM/CRO). Escolha Pessoa Física (Receita Saúde) ou PJ (Simples Nacional / Lucro Presumido).',
    };
  }

  if (params.cnae) {
    const cleanCnae = params.cnae.trim();
    const match = MEI_OCCUPATION_RULES.find((r) => r.cnae === cleanCnae);
    if (match) {
      return {
        allowed: match.meiAllowed,
        message: match.reason,
        matchedRule: match,
      };
    }
    return {
      allowed: false,
      message: `O CNAE ${cleanCnae} não consta na lista local verificada de ocupações MEI. Confira a lista oficial de ocupações permitidas no Portal do Empreendedor (gov.br) com seu contador antes de optar pelo MEI.`,
    };
  }

  return {
    allowed: false,
    message:
      'Informe a atividade ou CNAE principal para conferir se a ocupação é permitida no MEI antes de prosseguir.',
  };
}
