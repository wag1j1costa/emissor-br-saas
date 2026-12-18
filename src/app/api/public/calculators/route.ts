import { NextRequest, NextResponse } from 'next/server';
import {
  calculateHealthPfVsPj,
  calculateMei,
  calculateServiceNet,
  calculateSimplesNacional,
} from '@/modules/calculators';

/**
 * Endpoint público (sem login) para as calculadoras tributárias interativas na Landing Page.
 * Executa apenas matemática tributária pura e determinística com Decimal exato.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    switch (body.calculator) {
      case 'mei':
        return NextResponse.json(calculateMei(body.params));
      case 'simples':
        return NextResponse.json(calculateSimplesNacional(body.params));
      case 'servicos':
        return NextResponse.json(calculateServiceNet(body.params));
      case 'saude_pf_pj':
        return NextResponse.json(calculateHealthPfVsPj(body.params));
      default:
        return NextResponse.json({ error: 'Calculadora inválida.' }, { status: 400 });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro ao processar cálculo.' },
      { status: 400 },
    );
  }
}
