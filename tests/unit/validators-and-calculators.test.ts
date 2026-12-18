import { describe, it, expect } from 'vitest';
import {
  computeCnpjCheckDigits,
  evaluateMeiEligibility,
  isValidCnpj,
  isValidCpf,
  isValidCpfOrCnpj,
} from '@/modules/validators/br';
import {
  calculateHealthPfVsPj,
  calculateMei,
  calculateServiceNet,
  calculateSimplesNacional,
} from '@/modules/calculators';
import { evaluateMixedOperation } from '@/modules/fiscal/mixed-operation';
import {
  computeTotpCode,
  decryptVaultSecret,
  encryptVaultSecret,
  generateTotpSecret,
  verifyTotpCode,
} from '@/lib/security/crypto';

describe('Validadores Brasileiros (CPF, CNPJ Numérico & Alfanumérico 2026, MEI)', () => {
  it('valida CPF e CNPJ numérico tradicionais corretamente', () => {
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('11111111111')).toBe(false);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('27.865.757/0001-02')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-99')).toBe(false);
  });

  it('calcula e valida CNPJ Alfanumérico 2026 conforme exemplo oficial SERPRO/RFB (ASCII - 48)', () => {
    // Exemplo oficial RFB/SERPRO: 12ABC34501DE -> 1º DV = 3
    const dv = computeCnpjCheckDigits('12ABC34501DE');
    expect(dv[0]).toBe('3');
    expect(dv).toHaveLength(2);
    const fullAlpha = `12.ABC.345/01DE-${dv}`;
    expect(isValidCnpj(fullAlpha)).toBe(true);
    expect(isValidCpfOrCnpj(fullAlpha)).toEqual({
      valid: true,
      type: 'PJ',
      normalized: `12ABC34501DE${dv}`,
    });
    expect(isValidCnpj(`12.ABC.345/01DE-99`)).toBe(false);
  });

  it('bloqueia explicitamente MEI para Medicina e Odontologia e valida ocupações permitidas', () => {
    const med = evaluateMeiEligibility({ activityType: 'saude_medicina', cnae: '8630-5/03' });
    expect(med.allowed).toBe(false);
    expect(med.message).toMatch(/Medicina e Odontologia não podem/i);

    const odonto = evaluateMeiEligibility({ activityType: 'odontologia', cnae: '8630-5/04' });
    expect(odonto.allowed).toBe(false);

    const tec = evaluateMeiEligibility({ activityType: 'misto', cnae: '4322-3/02' });
    expect(tec.allowed).toBe(true);
  });
});

describe('Cenário 7 — Calculadoras Tributárias (Competência, Limites, Arredondamento e Parâmetros Ausentes)', () => {
  it('MEI respeita mudança de competência (2025 vs 2026), limite proporcional e bloqueia ano sem tabela', () => {
    const r2025 = calculateMei({
      competence: '2025-06',
      activity: 'SERVICOS',
      billedRevenueYtd: 30000,
      unbilledRevenueYtd: 2000,
      monthsActiveInYear: 12,
      monthsElapsedInYear: 6,
    });
    expect(r2025.status).toBe('ok');
    // SM 2025 = 1518 * 5% = 75.90 + 5.00 ISS = 80.90
    expect(r2025.outputs?.dasMonthly).toBe('80.90');

    const r2026 = calculateMei({
      competence: '2026-06',
      activity: 'SERVICOS',
      billedRevenueYtd: 30000,
      unbilledRevenueYtd: 5000,
      monthsActiveInYear: 6, // Abertura no meio do ano -> limite proporcional = 40.500,00
      monthsElapsedInYear: 6,
    });
    expect(r2026.status).toBe('ok');
    // SM 2026 = 1621 * 5% = 81.05 + 5.00 ISS = 86.05
    expect(r2026.outputs?.dasMonthly).toBe('86.05');
    expect(r2026.outputs?.applicableLimit).toBe('40500.00');
    expect(r2026.outputs?.totalRevenueYtd).toBe('35000.00');
    expect(r2026.outputs?.remainingLimit).toBe('5500.00');

    const rBlocked = calculateMei({
      competence: '2030-01',
      activity: 'SERVICOS',
      billedRevenueYtd: 10000,
      monthsActiveInYear: 12,
      monthsElapsedInYear: 1,
    });
    expect(rBlocked.status).toBe('blocked_missing_params');
    expect(rBlocked.outputs).toBeNull();
  });

  it('Simples Nacional calcula alíquota efetiva exata, aplica Fator R (28%) e bloqueia falta de parâmetros', () => {
    // RBT12 = 240.000, Folha = 72.000 => Fator R = 30% (>= 28%) => Anexo III (2ª faixa: 11,20%, deduzir 9.360)
    // Efetiva = (240000 * 0.112 - 9360) / 240000 = (26880 - 9360) / 240000 = 17520 / 240000 = 7.3000%
    const resIII = calculateSimplesNacional({
      competence: '2026-12',
      anexo: 'V',
      rbt12: 240000,
      monthlyRevenue: 20000,
      subjectToFatorR: true,
      payroll12m: 72000,
    });
    expect(resIII.status).toBe('ok');
    expect(resIII.outputs?.appliedAnexo).toBe('III');
    expect(resIII.outputs?.effectiveRatePct).toBe('7.3000');
    expect(resIII.outputs?.estimatedDas).toBe('1460.00');

    // Folha < 28% => permanece Anexo V
    const resV = calculateSimplesNacional({
      competence: '2026-12',
      anexo: 'V',
      rbt12: 240000,
      monthlyRevenue: 20000,
      subjectToFatorR: true,
      payroll12m: 20000,
    });
    expect(resV.outputs?.appliedAnexo).toBe('V');

    // Sem RBT12 e sem início de atividade => bloqueado
    const missing = calculateSimplesNacional({
      competence: '2026-12',
      anexo: 'III',
      monthlyRevenue: 15000,
    });
    expect(missing.status).toBe('blocked_missing_params');
  });

  it('Serviços separa retenções na fonte de imposto próprio e calcula preço reverso exato', () => {
    const rev = calculateServiceNet({
      competence: '2026-12',
      mode: 'TARGET_NET_TO_GROSS',
      amount: 1000,
      issRatePct: 5,
      issRetained: true, // 5% retido na fonte -> líquido = 95% do bruto -> bruto = 1000 / 0.95 = 1052.63
      ownTaxRatePct: 6,
    });
    expect(rev.status).toBe('ok');
    expect(rev.outputs?.grossAmount).toBe('1052.63');
    expect(rev.outputs?.issRetainedAmount).toBe('52.63');
    expect(rev.outputs?.issOwnAmount).toBe('0.00');
    expect(rev.outputs?.netToReceiveFromClient).toBe('1000.00');

    // Bloqueia quando falta ISS municipal
    const noIss = calculateServiceNet({
      competence: '2026-12',
      mode: 'GROSS_TO_NET',
      amount: 1000,
      issRatePct: null,
      issRetained: false,
    });
    expect(noIss.status).toBe('blocked_missing_params');
  });

  it('Saúde PF vs PJ bloqueia sem despesas/custos informados e nunca recomenda regime automaticamente', () => {
    const blocked = calculateHealthPfVsPj({ competence: '2026-12', monthlyGrossRevenue: 20000 });
    expect(blocked.status).toBe('blocked_missing_params');

    const ok = calculateHealthPfVsPj({
      competence: '2026-12',
      monthlyGrossRevenue: 20000,
      monthlyDeductibleExpensesPf: 4000,
      monthlyAccountantCostPj: 600,
    });
    expect(ok.status).toBe('ok');
    expect(ok.warnings.some((w) => w.includes('NÃO recomenda automaticamente'))).toBe(true);
  });

  it('Operação mista separa peças e mão de obra sem duplicar a receita consolidada', () => {
    const plan = evaluateMixedOperation({
      issuerTaxRegime: 'MEI',
      issuerStateUf: 'SP',
      hasStateRegistration: true,
      recipientPersonType: 'PJ',
      partsItems: [{ description: 'Compressor', quantity: 1, unitPrice: 800, ncm: '84143011', cfop: '5102' }],
      laborItems: [{ description: 'Instalação', quantity: 1, unitPrice: 300, lc116Code: '14.01', municipalServiceCode: '07498' }],
      travelFee: 100,
    });
    expect(plan.isMixed).toBe(true);
    expect(plan.totalParts).toBe('800.00');
    expect(plan.totalLabor).toBe('400.00');
    expect(plan.totalConsolidatedRevenue).toBe('1200.00');
    const sumProposed = plan.proposedDocuments.reduce((acc, d) => acc + Number(d.amount), 0);
    expect(sumProposed).toBe(1200);
  });

  it('Cofre AES-256-GCM e MFA TOTP funcionam com integridade', () => {
    const cipher = encryptVaultSecret('senha-certificado-a1-secreta');
    expect(cipher).not.toContain('senha-certificado');
    expect(decryptVaultSecret(cipher)).toBe('senha-certificado-a1-secreta');

    const secret = generateTotpSecret();
    const code = computeTotpCode(secret);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(false);
  });
});
