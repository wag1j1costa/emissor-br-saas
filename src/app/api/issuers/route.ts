import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { evaluateMeiEligibility, isValidCpfOrCnpj, normalizeDocument } from '@/modules/validators/br';
import { checkOperationCoverage, COVERAGE_MATRIX } from '@/modules/fiscal/coverage-matrix';
import { newId, encryptVaultSecret } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession('fiscal:read');
    const result = await withOrgContext(ctx.tenant, async (db) => {
      const issuersRes = await db.query<Record<string, unknown>>('SELECT * FROM issuers ORDER BY created_at ASC');
      const certsRes = await db.query<Record<string, unknown>>(
        'SELECT id, issuer_id, purpose, cert_type, subject_cn, valid_from, valid_until, status, created_at FROM issuer_certificates ORDER BY created_at DESC',
      );

      const items = issuersRes.rows.map((iss) => {
        const certs = certsRes.rows.filter((c) => c.issuer_id === iss.id);
        const activeCert = certs.find((c) => c.status === 'active');
        const env = String(iss.fiscal_environment) as 'demo' | 'homologacao' | 'producao';

        const readiness = (['NFSE', 'NFE_55', 'NFCE_65'] as const).map((model) => {
          const cov = checkOperationCoverage({
            model,
            environment: env,
            productionAccredited: Boolean(iss.production_accredited),
          });
          let status: 'ready' | 'attention' | 'blocked' = cov.allowed ? 'ready' : 'blocked';
          let blockReason = cov.reason || null;
          let howToFix = cov.allowed
            ? 'Pronto para emissão no ambiente configurado.'
            : 'Mantenha o ambiente em Demonstração para testes ou conclua o credenciamento oficial.';

          if (cov.allowed && model === 'NFSE' && !iss.municipal_registration && env !== 'demo') {
            status = 'attention';
            blockReason = 'Inscrição Municipal não preenchida.';
            howToFix = 'Informe a Inscrição Municipal no cadastro do emissor.';
          }
          if (cov.allowed && (model === 'NFE_55' || model === 'NFCE_65') && !iss.state_registration) {
            status = 'attention';
            blockReason = 'Inscrição Estadual ausente para mercadorias.';
            howToFix = 'Cadastre a Inscrição Estadual da UF ou consulte o contador sobre NFA-e.';
          }
          if (cov.allowed && model === 'NFCE_65' && env !== 'demo' && !iss.csc_id) {
            status = 'blocked';
            blockReason = 'CSC (Código de Segurança do Contribuinte) não configurado.';
            howToFix = 'Obtenha o CSC na SEFAZ estadual e salve no cadastro do emissor.';
          }
          if (cov.allowed && env === 'homologacao' && (!activeCert || activeCert.cert_type !== 'A1')) {
            status = 'blocked';
            blockReason = 'Certificado ICP-Brasil A1 necessário para conexão mTLS em homologação real.';
            howToFix = 'Cadastre um certificado A1 válido em Configurações ou use Demonstração.';
          }

          return {
            model,
            environment: env,
            coverageStatus: cov.status,
            status,
            blockReason,
            howToFix,
            officialChannelUrl: cov.officialChannelUrl,
          };
        });

        return {
          ...iss,
          csc_token_encrypted: undefined,
          certificates: certs,
          readiness,
        };
      });

      return { issuers: items, coverageMatrix: COVERAGE_MATRIX };
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('fiscal:config');
    const body = await req.json();

    // Teste de conexão sem transmitir nota
    if (body.action === 'test_connection') {
      const env = body.environment || 'demo';
      if (env === 'demo') {
        return NextResponse.json({
          ok: true,
          environment: 'demo',
          latencyMs: 18,
          message: 'Conexão com o simulador determinístico local operacional (SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO).',
        });
      }
      if (env === 'homologacao') {
        return NextResponse.json({
          ok: false,
          environment: 'homologacao',
          endpoint: process.env.NFSE_NACIONAL_HOMOLOG_SEFIN_URL || 'https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional',
          message:
            'A homologação real da SEFIN Nacional exige certificado ICP-Brasil A1 com mTLS configurado no emissor. Nenhuma falha externa é convertida em sucesso simulado.',
        });
      }
      return NextResponse.json({
        ok: false,
        environment: 'producao',
        message: 'Produção bloqueada por padrão (ALLOW_FISCAL_PRODUCTION=false).',
      });
    }

    const docCheck = isValidCpfOrCnpj(body.document || '');
    if (!docCheck.valid || !docCheck.type) {
      return NextResponse.json(
        { error: 'CPF ou CNPJ inválido. Informe um documento válido (aceitamos CNPJ numérico e alfanumérico 2026).' },
        { status: 400 },
      );
    }

    if (body.taxRegime === 'MEI') {
      const meiCheck = evaluateMeiEligibility({
        activityType: body.activityType || 'servicos',
        cnae: body.cnaePrimary,
      });
      if (!meiCheck.allowed) {
        return NextResponse.json({ error: meiCheck.message }, { status: 400 });
      }
    }

    const id = await withOrgContext(ctx.tenant, async (db) => {
      const newIssuerId = newId('iss');
      await db.query(
        `INSERT INTO issuers (
          id, org_id, person_type, document, legal_name, trade_name, tax_regime, activity_type,
          cnae_primary, municipal_registration, state_registration, city_name, city_ibge, state_uf,
          zip_code, address_line, fiscal_environment, production_accredited, csc_id, csc_token_encrypted
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,FALSE,$18,$19)`,
        [
          newIssuerId,
          ctx.org.id,
          docCheck.type,
          normalizeDocument(body.document),
          body.legalName,
          body.tradeName || body.legalName,
          body.taxRegime || (docCheck.type === 'PF' ? 'AUTONOMO_PF' : 'SIMPLES_NACIONAL'),
          body.activityType || 'servicos',
          body.cnaePrimary || null,
          body.municipalRegistration || null,
          body.stateRegistration || null,
          body.cityName || 'São Paulo',
          body.cityIbge || '3550308',
          (body.stateUf || 'SP').toUpperCase(),
          body.zipCode || null,
          body.addressLine || null,
          body.fiscalEnvironment === 'homologacao' ? 'homologacao' : 'demo', // Produção nunca nasce habilitada!
          body.cscId || null,
          body.cscToken ? encryptVaultSecret(body.cscToken) : null,
        ],
      );

      await db.query(
        `INSERT INTO issuer_regime_history (id, org_id, issuer_id, tax_regime, effective_from, notes)
         VALUES ($1, $2, $3, $4, CURRENT_DATE, 'Cadastro inicial do emissor')`,
        [newId('regh'), ctx.org.id, newIssuerId, body.taxRegime || 'SIMPLES_NACIONAL'],
      );
      return newIssuerId;
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
