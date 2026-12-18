import { NextRequest, NextResponse } from 'next/server';
import { searchReferenceCatalog, type ReferenceKind } from '@/modules/references/service';

const ALLOWED_KINDS = new Set<ReferenceKind>([
  'lc116',
  'municipal_service',
  'cfop',
  'cst_csosn',
  'pis_cofins',
  'ipi',
  'ibs_cbs',
  'ncm',
  'cnae',
  'municipality',
  'medication',
]);

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const kind = (url.searchParams.get('kind') || '') as ReferenceKind;
    if (!ALLOWED_KINDS.has(kind)) {
      return NextResponse.json(
        { error: `Tipo de tabela de referência inválido (${kind}).` },
        { status: 400 },
      );
    }

    const q = url.searchParams.get('q') || '';
    const cityIbge = url.searchParams.get('cityIbge') || '';
    const limit = Number(url.searchParams.get('limit') || 25);

    const items = await searchReferenceCatalog({ kind, q, cityIbge, limit });
    return NextResponse.json({ kind, items });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao consultar códigos fiscais.' },
      { status: 500 },
    );
  }
}
