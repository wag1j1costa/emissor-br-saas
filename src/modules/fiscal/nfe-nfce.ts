import Decimal from 'decimal.js';
import { SIMULATION_BANNER } from '@/modules/fiscal/coverage-matrix';
import { formatBRL, formatDocument, normalizeDocument } from '@/modules/validators/br';
import type { FiscalTransmissionResult } from '@/modules/fiscal/nfse-nacional';

export type NfeOperationKind =
  | 'VENDA'
  | 'ENTRADA'
  | 'DEVOLUCAO'
  | 'REMESSA'
  | 'RETORNO'
  | 'COMPLEMENTO'
  | 'AJUSTE';

export interface GoodsItemInput {
  description: string;
  quantity: string | number;
  unit: string;
  unitPrice: string | number;
  discount?: string | number;
  ncm?: string | null;
  cfop?: string | null;
  cstCsosn?: string | null;
  cest?: string | null;
  gtin?: string | null;
  icmsRate?: string | number;
  icmsStAmount?: string | number;
  difalAmount?: string | number;
  fcpAmount?: string | number;
  ipiAmount?: string | number;
  pisAmount?: string | number;
  cofinsAmount?: string | number;
  // Reforma Tributária NT 2025.002 — Grupo UB (IBS / CBS)
  ibsCst?: string | null;
  ibsClassTrib?: string | null;
  ibsRate?: string | number;
  cbsRate?: string | number;
}

export interface GoodsDocInput {
  model: 'NFE_55' | 'NFCE_65';
  environment: 'demo' | 'homologacao' | 'producao';
  operationKind: NfeOperationKind;
  operationNature: string;
  series: string;
  number: number;
  competence: string;
  issueDateIso: string;
  issuer: {
    document: string;
    legalName: string;
    stateRegistration?: string | null;
    taxRegime: string;
    cityName: string;
    stateUf: string;
    cscId?: string | null;
  };
  recipient?: {
    personType: 'PF' | 'PJ';
    document?: string | null;
    name: string;
    stateUf?: string | null;
  } | null;
  freightMode?: string | null;
  paymentMethod: string;
  paymentReceived?: string | number | null;
  contingencyMode?: boolean;
  items: GoodsItemInput[];
  simulateTimeout?: boolean;
  simulateExternalFailure?: boolean;
}

function escapeXml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function validateGoodsDoc(input: GoodsDocInput): {
  valid: boolean;
  friendlyError?: string;
  technicalError?: Record<string, unknown>;
} {
  if (!input.items || input.items.length === 0) {
    return {
      valid: false,
      friendlyError: 'Adicione pelo menos um produto/mercadoria antes de emitir.',
      technicalError: { code: 'NFE_NO_ITEMS', field: 'det' },
    };
  }

  for (let idx = 0; idx < input.items.length; idx++) {
    const item = input.items[idx];
    if (!item.ncm || !/^\d{8}$/.test(item.ncm.replace(/\D/g, ''))) {
      return {
        valid: false,
        friendlyError: `O produto "${item.description}" precisa de um NCM válido com 8 dígitos. Abra o cadastro do produto para corrigir.`,
        technicalError: { code: 'REJ_778', field: `det[${idx}].prod.NCM`, detail: 'Informado NCM inexistente ou inválido.' },
      };
    }
    if (!item.cfop || !/^\d{4}$/.test(item.cfop.replace(/\D/g, ''))) {
      return {
        valid: false,
        friendlyError: `Falta o CFOP (4 dígitos) no item "${item.description}" (ex.: 5102 para venda interna).`,
        technicalError: { code: 'REJ_519', field: `det[${idx}].prod.CFOP`, detail: 'CFOP ausente ou inválido.' },
      };
    }
    if (!item.cstCsosn) {
      return {
        valid: false,
        friendlyError: `Informe a situação tributária (CSOSN para Simples/MEI ou CST para Regime Normal) no item "${item.description}".`,
        technicalError: { code: 'REJ_590', field: `det[${idx}].imposto.ICMS`, detail: 'CST/CSOSN obrigatório.' },
      };
    }
  }

  if (input.model === 'NFE_55') {
    if (!input.recipient?.document || normalizeDocument(input.recipient.document).length < 11) {
      return {
        valid: false,
        friendlyError: 'Na NF-e (modelo 55) é obrigatório identificar o cliente com CPF ou CNPJ válido.',
        technicalError: { code: 'REJ_207', field: 'dest.CNPJ/CPF', detail: 'Destinatário obrigatório na NF-e modelo 55.' },
      };
    }
  }

  if (input.model === 'NFCE_65') {
    if (input.environment !== 'demo' && !input.issuer.cscId) {
      return {
        valid: false,
        friendlyError:
          'Para emitir NFC-e (modelo 65) fora do modo de demonstração é necessário configurar o CSC (Código de Segurança do Contribuinte) fornecido pela SEFAZ.',
        technicalError: { code: 'REJ_462', field: 'infNFeSupl.qrCode', detail: 'CSC não configurado para a UF.' },
      };
    }
  }

  return { valid: true };
}

export function buildNfeNfceXml(input: GoodsDocInput): {
  xml: string;
  grossTotal: string;
  discountTotal: string;
  netTotal: string;
  changeAmount: string;
  ibsTotal: string;
  cbsTotal: string;
} {
  let gross = new Decimal(0);
  let discount = new Decimal(0);
  let ibsTotal = new Decimal(0);
  let cbsTotal = new Decimal(0);

  const detXml = input.items
    .map((item, idx) => {
      const qty = new Decimal(item.quantity);
      const unitPrice = new Decimal(item.unitPrice);
      const itemGross = qty.mul(unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const itemDisc = new Decimal(item.discount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const itemNet = Decimal.max(0, itemGross.minus(itemDisc));
      gross = gross.plus(itemGross);
      discount = discount.plus(itemDisc);

      // Transição Reforma Tributária (NT 2025.002 — Grupo UB opcional/vigente 2026)
      const ibsRate = new Decimal(item.ibsRate ?? 0.1); // Alíquota teste transição 2026 (0,1%)
      const cbsRate = new Decimal(item.cbsRate ?? 0.9); // Alíquota teste transição 2026 (0,9%)
      const vIbs = itemNet.mul(ibsRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const vCbs = itemNet.mul(cbsRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      ibsTotal = ibsTotal.plus(vIbs);
      cbsTotal = cbsTotal.plus(vCbs);

      return `    <det nItem="${idx + 1}">
      <prod>
        <cProd>ITEM-${idx + 1}</cProd>
        <cEAN>${escapeXml(item.gtin || 'SEM GTIN')}</cEAN>
        <xProd>${escapeXml(item.description)}</xProd>
        <NCM>${escapeXml((item.ncm || '').replace(/\D/g, ''))}</NCM>
        ${item.cest ? `<CEST>${escapeXml(item.cest)}</CEST>` : ''}
        <CFOP>${escapeXml((item.cfop || '').replace(/\D/g, ''))}</CFOP>
        <uCom>${escapeXml(item.unit || 'UN')}</uCom>
        <qCom>${qty.toFixed(3)}</qCom>
        <vUnCom>${unitPrice.toFixed(2)}</vUnCom>
        <vProd>${itemGross.toFixed(2)}</vProd>
        ${itemDisc.gt(0) ? `<vDesc>${itemDisc.toFixed(2)}</vDesc>` : ''}
      </prod>
      <imposto>
        <ICMS>
          <ICMSSN><CSOSN_CST>${escapeXml(item.cstCsosn || '102')}</CSOSN_CST></ICMSSN>
        </ICMS>
        <IBSCBS>
          <CST>${escapeXml(item.ibsCst || '000')}</CST>
          <cClassTrib>${escapeXml(item.ibsClassTrib || '000001')}</cClassTrib>
          <gIBSCBS>
            <vBC>${itemNet.toFixed(2)}</vBC>
            <pIBS>${ibsRate.toFixed(2)}</pIBS>
            <vIBS>${vIbs.toFixed(2)}</vIBS>
            <pCBS>${cbsRate.toFixed(2)}</pCBS>
            <vCBS>${vCbs.toFixed(2)}</vCBS>
          </gIBSCBS>
        </IBSCBS>
      </imposto>
    </det>`;
    })
    .join('\n');

  const net = Decimal.max(0, gross.minus(discount));
  const received = input.paymentReceived != null ? new Decimal(input.paymentReceived) : net;
  const change = Decimal.max(0, received.minus(net));
  const modCode = input.model === 'NFE_55' ? '55' : '65';
  const tpAmb = input.environment === 'producao' ? '1' : '2';
  const tpEmis = input.contingencyMode && input.model === 'NFCE_65' ? '9' : '1';
  const simComment =
    input.environment === 'demo'
      ? `<!-- ${SIMULATION_BANNER} — NAO POSSUI VALIDADE FISCAL -->\n`
      : '';

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
${simComment}<NFe xmlns="http://www.portalfiscal.inf.br/nfe">
  <infNFe versao="4.00" Id="SIM-${modCode}-${input.series}-${input.number}">
    <ide>
      <natOp>${escapeXml(input.operationNature)}</natOp>
      <mod>${modCode}</mod>
      <serie>${escapeXml(input.series)}</serie>
      <nNF>${input.number}</nNF>
      <dhEmi>${escapeXml(input.issueDateIso)}</dhEmi>
      <tpNF>${input.operationKind === 'ENTRADA' ? '0' : '1'}</tpNF>
      <tpEmis>${tpEmis}</tpEmis>
      <tpAmb>${tpAmb}</tpAmb>
    </ide>
    <emit>
      <CNPJ>${escapeXml(normalizeDocument(input.issuer.document))}</CNPJ>
      <xNome>${escapeXml(input.issuer.legalName)}</xNome>
      ${input.issuer.stateRegistration ? `<IE>${escapeXml(input.issuer.stateRegistration)}</IE>` : ''}
      <UF>${escapeXml(input.issuer.stateUf)}</UF>
    </emit>
    ${
      input.recipient
        ? `<dest>
      ${input.recipient.document ? (input.recipient.personType === 'PJ' ? `<CNPJ>${escapeXml(normalizeDocument(input.recipient.document))}</CNPJ>` : `<CPF>${escapeXml(normalizeDocument(input.recipient.document))}</CPF>`) : ''}
      <xNome>${escapeXml(input.recipient.name)}</xNome>
    </dest>`
        : ''
    }
${detXml}
    <total>
      <ICMSTot>
        <vProd>${gross.toFixed(2)}</vProd>
        <vDesc>${discount.toFixed(2)}</vDesc>
        <vNF>${net.toFixed(2)}</vNF>
      </ICMSTot>
      <IBSCBSTot>
        <vIBS>${ibsTotal.toFixed(2)}</vIBS>
        <vCBS>${cbsTotal.toFixed(2)}</vCBS>
      </IBSCBSTot>
    </total>
    <transp>
      <modFrete>${escapeXml(input.freightMode || '9')}</modFrete>
    </transp>
    <pag>
      <detPag>
        <tPag>${escapeXml(input.paymentMethod)}</tPag>
        <vPag>${received.toFixed(2)}</vPag>
      </detPag>
      ${change.gt(0) ? `<vTroco>${change.toFixed(2)}</vTroco>` : ''}
    </pag>
  </infNFe>
</NFe>`;

  return {
    xml,
    grossTotal: gross.toFixed(2),
    discountTotal: discount.toFixed(2),
    netTotal: net.toFixed(2),
    changeAmount: change.toFixed(2),
    ibsTotal: ibsTotal.toFixed(2),
    cbsTotal: cbsTotal.toFixed(2),
  };
}

export function simulateGoodsTransmission(input: GoodsDocInput): FiscalTransmissionResult & {
  totals: ReturnType<typeof buildNfeNfceXml>;
} {
  const totals = buildNfeNfceXml(input);
  const validation = validateGoodsDoc(input);

  if (!validation.valid) {
    return {
      outcome: 'rejected',
      isSimulated: true,
      providerName: `SIMULADOR_${input.model}`,
      xmlContent: totals.xml,
      friendlyError: validation.friendlyError,
      technicalError: validation.technicalError,
      totals,
    };
  }

  if (input.simulateExternalFailure) {
    return {
      outcome: 'rejected',
      isSimulated: false,
      providerName: `SEFAZ_${input.issuer.stateUf}`,
      friendlyError:
        'A SEFAZ estadual retornou indisponibilidade temporária. A falha não foi convertida em aprovação simulada.',
      technicalError: { code: 'SEFAZ_UNAVAILABLE', status: 503 },
      totals,
    };
  }

  if (input.simulateTimeout) {
    return {
      outcome: 'uncertain',
      isSimulated: true,
      providerName: `SIMULADOR_${input.model}`,
      xmlContent: totals.xml,
      friendlyError:
        'Tempo esgotado no retorno da SEFAZ. Consulte a situação antes de tentar transmitir novamente.',
      technicalError: { code: 'SEFAZ_TIMEOUT_RECONCILE' },
      totals,
    };
  }

  const tag = input.model === 'NFE_55' ? 'NFE55' : 'NFCE65';
  const accessKey = `SIM-${tag}-${input.issuer.stateUf}-${String(input.number).padStart(6, '0')}`;
  const protocol = `SIM-PROTO-${tag}-${input.number}`;

  return {
    outcome: 'authorized',
    isSimulated: true,
    providerName: `SIMULADOR_${input.model}`,
    accessKey,
    protocol,
    xmlContent: totals.xml,
    rawResponse: {
      simulated: true,
      banner: SIMULATION_BANNER,
      contingency: Boolean(input.contingencyMode),
      accessKey,
      protocol,
      qrNotice:
        input.model === 'NFCE_65'
          ? 'QR Code oficial NÃO gerado em simulação para evitar confusão com documento fiscal válido.'
          : undefined,
    },
    totals,
  };
}

export function renderDanfeHtml(doc: {
  model: 'NFE_55' | 'NFCE_65';
  isSimulated: boolean;
  environment: string;
  number: number | null;
  series: string;
  accessKey: string | null;
  protocol: string | null;
  operationNature: string;
  issuerName: string;
  issuerDocument: string;
  recipientName: string;
  recipientDocument?: string | null;
  items: Array<{ description: string; quantity: number; unit: string; unitPrice: number; totalPrice: number; ncm?: string | null; cfop?: string | null }>;
  grossAmount: string | number;
  discountAmount: string | number;
  netAmount: string | number;
  paymentMethod: string;
  changeAmount?: string | number | null;
  contingencyMode?: boolean;
}): string {
  const title = doc.model === 'NFE_55' ? 'DANFE Auxiliar — NF-e (Modelo 55)' : 'DANFE NFC-e Auxiliar (Modelo 65)';
  const banner = doc.isSimulated
    ? `<div style="background:#b91c1c;color:#fff;padding:12px;text-align:center;font-weight:700;margin-bottom:16px;">${SIMULATION_BANNER}</div>`
    : '';
  const rows = doc.items
    .map(
      (i) =>
        `<tr><td>${escapeXml(i.description)}</td><td>${escapeXml(i.ncm || '—')}</td><td>${escapeXml(i.cfop || '—')}</td><td>${i.quantity} ${escapeXml(i.unit)}</td><td>${formatBRL(i.unitPrice)}</td><td>${formatBRL(i.totalPrice)}</td></tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8" /><title>${title}</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:860px;margin:20px auto;padding:16px;color:#0f172a}
  table{width:100%;border-collapse:collapse;margin:12px 0}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;font-size:13px}
  th{background:#f1f5f9}
</style></head>
<body>
  ${banner}
  <p style="font-size:12px;background:#f1f5f9;padding:8px;border-radius:6px;">
    <strong>Documento Auxiliar:</strong> Não substitui o XML eletrônico autorizado.${doc.contingencyMode ? ' <strong>EMITIDO EM CONTINGÊNCIA OFFLINE (SIMULADA).</strong>' : ''}
  </p>
  <h1>${title}</h1>
  <p><strong>Natureza:</strong> ${escapeXml(doc.operationNature)} | <strong>Nº/Série:</strong> ${doc.number ?? '—'}/${escapeXml(doc.series)} | <strong>Protocolo:</strong> ${escapeXml(doc.protocol || '—')}</p>
  <p><strong>Chave / Ref.:</strong> ${escapeXml(doc.accessKey || '—')}</p>
  <p><strong>Emitente:</strong> ${escapeXml(doc.issuerName)} (${escapeXml(formatDocument(doc.issuerDocument))})</p>
  <p><strong>Destinatário:</strong> ${escapeXml(doc.recipientName)} ${doc.recipientDocument ? `(${escapeXml(formatDocument(doc.recipientDocument))})` : '(Consumidor não identificado)'}</p>
  <table>
    <thead><tr><th>Produto</th><th>NCM</th><th>CFOP</th><th>Qtd</th><th>Unit.</th><th>Total</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p><strong>Bruto:</strong> ${formatBRL(doc.grossAmount)} | <strong>Desconto:</strong> ${formatBRL(doc.discountAmount)} | <strong>Total Líquido:</strong> ${formatBRL(doc.netAmount)}</p>
  <p><strong>Pagamento:</strong> ${escapeXml(doc.paymentMethod)}${doc.changeAmount && Number(doc.changeAmount) > 0 ? ` | <strong>Troco:</strong> ${formatBRL(doc.changeAmount)}` : ''}</p>
  ${doc.model === 'NFCE_65' && doc.isSimulated ? '<p style="color:#991b1b;font-weight:600;">[QR Code oficial omitido deliberadamente no modo de simulação]</p>' : ''}
</body></html>`;
}
