import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext, withSystemContext } from '@/lib/db';
import { evaluateMeiEligibility, isValidCpfOrCnpj, normalizeDocument } from '@/modules/validators/br';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession();
    const state = await withSystemContext(async (db) => {
      const res = await db.query<{ onboarding_completed: boolean; onboarding_state: Record<string, unknown>; activity_profile: string; health_module_enabled: boolean }>(
        'SELECT onboarding_completed, onboarding_state, activity_profile, health_module_enabled FROM organizations WHERE id = $1',
        [ctx.org.id],
      );
      return res.rows[0];
    });
    return NextResponse.json(state);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('org:manage');
    const body = await req.json();

    // Esclarecimento obrigatório de "CNPJ técnico": nunca cria regime com esse nome!
    const personKind: 'PF' | 'PJ' = body.personKind === 'PF' ? 'PF' : 'PJ';
    const whatYouSell: string = body.whatYouSell || 'servicos'; // servicos | comercio | misto | saude_medicina | saude_odontologia
    const cityName: string = body.cityName || 'São Paulo';
    const cityIbge: string = body.cityIbge || '3550308';
    const stateUf: string = (body.stateUf || 'SP').toUpperCase();
    const whoPays: string = body.whoPays || 'empresas_cnpj'; // empresas_cnpj | pessoas_fisicas | ambos | responsaveis_pacientes
    const cnpjOwnership: string = body.cnpjOwnership || (personKind === 'PJ' ? 'emissor_e_cliente' : 'somente_cliente');
    const requestedRegime: string = body.taxRegime || (personKind === 'PF' ? 'AUTONOMO_PF' : 'SIMPLES_NACIONAL');

    // Regra rígida: conferir ocupações permitidas e NUNCA oferecer MEI para Medicina/Odontologia
    if (requestedRegime === 'MEI') {
      const check = evaluateMeiEligibility({ activityType: whatYouSell, cnae: body.cnaePrimary });
      if (!check.allowed) {
        return NextResponse.json(
          {
            error: check.message,
            code: 'MEI_NOT_ALLOWED',
            meiEligibility: check,
          },
          { status: 400 },
        );
      }
    }

    const isHealth = whatYouSell.startsWith('saude');
    const activityProfile = isHealth
      ? 'saude'
      : whatYouSell === 'comercio'
        ? 'comercio'
        : whatYouSell === 'misto'
          ? 'misto'
          : 'servicos';

    const onboardingState = {
      personKind,
      whatYouSell,
      cityName,
      cityIbge,
      stateUf,
      whoPays,
      cnpjOwnership,
      taxRegime: requestedRegime,
      cnaePrimary: body.cnaePrimary || null,
      savedAt: new Date().toISOString(),
    };

    await withSystemContext(async (db) => {
      await db.query(
        `UPDATE organizations
         SET activity_profile = $2,
             health_module_enabled = $3,
             onboarding_completed = $4,
             onboarding_state = $5,
             updated_at = NOW()
         WHERE id = $1`,
        [ctx.org.id, activityProfile, isHealth, Boolean(body.complete), JSON.stringify(onboardingState)],
      );
    });

    // Opcionalmente cria/atualiza emissor inicial se informado documento válido
    let issuerId: string | null = null;
    if (body.complete && body.issuerDocument && body.issuerLegalName) {
      const docCheck = isValidCpfOrCnpj(body.issuerDocument);
      if (!docCheck.valid) {
        return NextResponse.json(
          { error: 'CPF ou CNPJ do emissor inválido. Conferimos CPF numérico e CNPJ numérico ou alfanumérico.' },
          { status: 400 },
        );
      }

      issuerId = await withOrgContext(ctx.tenant, async (db) => {
        const cleanDoc = normalizeDocument(body.issuerDocument);
        const existing = await db.query<{ id: string }>('SELECT id FROM issuers WHERE document = $1', [cleanDoc]);
        if (existing.rows.length > 0) {
          await db.query(
            `UPDATE issuers SET legal_name = $2, tax_regime = $3, activity_type = $4, city_name = $5, city_ibge = $6, state_uf = $7, cnae_primary = $8, updated_at = NOW()
             WHERE id = $1`,
            [existing.rows[0].id, body.issuerLegalName, requestedRegime, whatYouSell, cityName, cityIbge, stateUf, body.cnaePrimary || null],
          );
          return existing.rows[0].id;
        }
        const id = newId('iss');
        await db.query(
          `INSERT INTO issuers (
            id, org_id, person_type, document, legal_name, trade_name, tax_regime, activity_type,
            cnae_primary, city_name, city_ibge, state_uf, fiscal_environment, production_accredited
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'demo',FALSE)`,
          [
            id,
            ctx.org.id,
            docCheck.type || personKind,
            cleanDoc,
            body.issuerLegalName,
            body.issuerTradeName || body.issuerLegalName,
            requestedRegime,
            whatYouSell,
            body.cnaePrimary || null,
            cityName,
            cityIbge,
            stateUf,
          ],
        );
        return id;
      });
    }

    return NextResponse.json({
      ok: true,
      onboardingCompleted: Boolean(body.complete),
      activityProfile,
      healthModuleEnabled: isHealth,
      issuerId,
      guidance:
        cnpjOwnership === 'somente_cliente'
          ? 'Entendido: o CNPJ pertence ao seu cliente (tomador). Para prestar serviços como pessoa física, avalie emissão via NFS-e avulsa ou abertura de MEI/ME conforme atividade.'
          : isHealth
            ? 'Módulo Saúde habilitado. Profissionais PF utilizam Receita Saúde; Clínicas PJ emitem NFS-e. Medicina e Odontologia não podem optar pelo MEI.'
            : 'Configuração inicial salva em modo de demonstração seguro (produção bloqueada até credenciamento).',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
