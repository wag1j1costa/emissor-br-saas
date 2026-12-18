import Decimal from 'decimal.js';

export interface MixedOperationInput {
  issuerTaxRegime: string;
  issuerStateUf: string;
  hasStateRegistration: boolean;
  recipientPersonType: 'PF' | 'PJ';
  partsItems: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    ncm?: string | null;
    cfop?: string | null;
  }>;
  laborItems: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    lc116Code?: string | null;
    municipalServiceCode?: string | null;
  }>;
  travelFee?: number;
}

export interface MixedOperationPlan {
  isMixed: boolean;
  totalParts: string;
  totalLabor: string;
  totalConsolidatedRevenue: string; // NUNCA duplica receita
  requiresFiscalReview: boolean;
  reviewReasons: string[];
  proposedDocuments: Array<{
    model: 'NFSE' | 'NFE_55' | 'NFCE_65';
    role: 'SERVICO_MAO_DE_OBRA' | 'MERCADORIA_PECAS';
    amount: string;
    reason: string;
  }>;
  guidance: string;
}

/**
 * Avalia operações mistas (ex.: manutenção técnica com fornecimento de peças + mão de obra).
 * - Nunca duplica faturamento (soma dos documentos propostos == total consolidado).
 * - Nunca impõe divisão automática silenciosa: informa o plano e pede revisão fiscal
 *   quando faltar enquadramento (Inscrição Estadual, NCM, CFOP ou código municipal).
 */
export function evaluateMixedOperation(input: MixedOperationInput): MixedOperationPlan {
  const totalParts = input.partsItems.reduce(
    (acc, item) => acc.plus(new Decimal(item.quantity).mul(item.unitPrice)),
    new Decimal(0),
  );
  const laborBase = input.laborItems.reduce(
    (acc, item) => acc.plus(new Decimal(item.quantity).mul(item.unitPrice)),
    new Decimal(0),
  );
  const totalLabor = laborBase.plus(new Decimal(input.travelFee || 0));
  const totalConsolidated = totalParts.plus(totalLabor);

  const hasParts = totalParts.gt(0);
  const hasLabor = totalLabor.gt(0);
  const isMixed = hasParts && hasLabor;

  const reviewReasons: string[] = [];
  const proposedDocuments: MixedOperationPlan['proposedDocuments'] = [];

  if (hasLabor) {
    const missingMun = input.laborItems.some((i) => !i.municipalServiceCode || !i.lc116Code);
    if (missingMun) {
      reviewReasons.push(
        'Falta código municipal ou LC 116 em um ou mais itens de mão de obra. Confirme com seu contador ou cadastro de serviços.',
      );
    }
    proposedDocuments.push({
      model: 'NFSE',
      role: 'SERVICO_MAO_DE_OBRA',
      amount: totalLabor.toFixed(2),
      reason: 'Parcela referente à prestação de serviços (mão de obra e deslocamento, sujeita a ISS conforme LC 116).',
    });
  }

  if (hasParts) {
    const missingGoodsTax = input.partsItems.some((i) => !i.ncm || !i.cfop);
    if (missingGoodsTax) {
      reviewReasons.push(
        'Falta NCM ou CFOP em uma ou mais peças fornecidas. Solicite revisão fiscal antes da emissão de mercadoria.',
      );
    }
    if (!input.hasStateRegistration) {
      reviewReasons.push(
        `O emissor não possui Inscrição Estadual cadastrada na UF ${input.issuerStateUf}. Avalie com o contador se a peça integra a base da NFS-e (conforme item da LC 116) ou se exige NFA-e / Inscrição Estadual.`,
      );
    }

    const goodsModel = input.recipientPersonType === 'PJ' ? 'NFE_55' : 'NFCE_65';
    proposedDocuments.push({
      model: goodsModel,
      role: 'MERCADORIA_PECAS',
      amount: totalParts.toFixed(2),
      reason:
        goodsModel === 'NFE_55'
          ? 'Parcela exclusiva das peças/mercadorias fornecidas para cliente PJ (ICMS), sem somar novamente a mão de obra.'
          : 'Parcela exclusiva das peças/mercadorias fornecidas ao consumidor final (NFC-e), sem duplicar o valor do serviço.',
    });
  }

  const guidance = isMixed
    ? 'Operação mista detectada (peças + mão de obra). O sistema propõe dois rascunhos vinculados com bases separadas para que a receita total não seja duplicada. Revise os códigos fiscais com seu contador antes de transmitir.'
    : hasLabor
      ? 'Operação exclusivamente de serviços (NFS-e).'
      : 'Operação exclusivamente de mercadorias (NF-e / NFC-e).';

  return {
    isMixed,
    totalParts: totalParts.toFixed(2),
    totalLabor: totalLabor.toFixed(2),
    totalConsolidatedRevenue: totalConsolidated.toFixed(2),
    requiresFiscalReview: reviewReasons.length > 0 || isMixed,
    reviewReasons,
    proposedDocuments,
    guidance,
  };
}
