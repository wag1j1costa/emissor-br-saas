import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import {
  calculateHealthPfVsPj,
  calculateMei,
  calculateServiceNet,
  calculateSimplesNacional,
} from '@/modules/calculators';

export async function POST(req: NextRequest) {
  try {
    await requireSession('calculators:read');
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
        return NextResponse.json({ error: 'Calculadora desconhecida.' }, { status: 400 });
    }
  } catch (err) {
    return handleApiError(err);
  }
}
