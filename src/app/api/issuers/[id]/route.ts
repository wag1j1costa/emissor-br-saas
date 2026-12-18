import tls from 'tls';
import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { encryptVaultSecret, newId } from '@/lib/security/crypto';

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession('fiscal:config');
    const { id } = await context.params;
    const body = await req.json();

    if (body.fiscalEnvironment === 'producao' && process.env.ALLOW_FISCAL_PRODUCTION !== 'true') {
      return NextResponse.json(
        { error: 'Ambiente de Produção está bloqueado pela política de segurança do servidor (ALLOW_FISCAL_PRODUCTION=false).' },
        { status: 403 },
      );
    }

    await withOrgContext(ctx.tenant, async (db) => {
      const check = await db.query('SELECT id FROM issuers WHERE id = $1', [id]);
      if (check.rows.length === 0) throw new Error('Emissor não encontrado.');

      await db.query(
        `UPDATE issuers
         SET legal_name = COALESCE($2, legal_name),
             trade_name = COALESCE($3, trade_name),
             municipal_registration = COALESCE($4, municipal_registration),
             state_registration = COALESCE($5, state_registration),
             city_name = COALESCE($6, city_name),
             city_ibge = COALESCE($7, city_ibge),
             state_uf = COALESCE($8, state_uf),
             fiscal_environment = COALESCE($9, fiscal_environment),
             csc_id = COALESCE($10, csc_id),
             default_series_nfse = COALESCE($11, default_series_nfse),
             updated_at = NOW()
         WHERE id = $1`,
        [
          id,
          body.legalName ?? null,
          body.tradeName ?? null,
          body.municipalRegistration ?? null,
          body.stateRegistration ?? null,
          body.cityName ?? null,
          body.cityIbge ?? null,
          body.stateUf ?? null,
          body.fiscalEnvironment ?? null,
          body.cscId ?? null,
          body.defaultSeriesNfse ?? null,
        ],
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * Upload e validação de Certificado Digital Fiscal A1 (.pfx / .p12) para o emissor.
 * - Aceita `multipart/form-data` (campo `file` + `passphrase`) ou `application/json` (`pfxBase64` + `passphrase`).
 * - Valida o arquivo PKCS#12 e a senha via `tls.createSecureContext` antes de cifrar em AES-256-GCM no cofre.
 * - Armazenado de forma isolada por organização e emissor (NUNCA reutilizado para atos clínicos).
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession('fiscal:config');
    const { id } = await context.params;

    let purpose = 'fiscal_geral';
    let certType = 'A1';
    let subjectCn = '';
    let serialNumber = '';
    let validFrom = new Date().toISOString();
    let validUntil = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
    let pfxBase64: string | null = null;
    let passphrase: string | null = null;
    let fileName = '';

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      purpose = String(form.get('purpose') || 'fiscal_geral');
      certType = String(form.get('certType') || 'A1');
      passphrase = form.get('passphrase') ? String(form.get('passphrase')) : null;
      subjectCn = String(form.get('subjectCn') || '').trim();
      if (form.get('validUntil')) {
        validUntil = new Date(String(form.get('validUntil'))).toISOString();
      }

      if (file && file instanceof File) {
        fileName = file.name;
        if (!/\.(pfx|p12)$/i.test(file.name)) {
          return NextResponse.json(
            { error: 'Envie um arquivo de certificado digital A1 no formato .pfx ou .p12.' },
            { status: 400 },
          );
        }
        if (file.size > 5 * 1024 * 1024) {
          return NextResponse.json(
            { error: 'Arquivo de certificado excede o limite de 5 MB.' },
            { status: 400 },
          );
        }
        const buf = Buffer.from(await file.arrayBuffer());
        pfxBase64 = buf.toString('base64');
      }
    } else {
      const body = await req.json();
      if (body.action === 'revoke_cert' && body.certificateId) {
        await withOrgContext(ctx.tenant, async (db) => {
          await db.query(
            "UPDATE issuer_certificates SET status = 'revoked' WHERE id = $1 AND issuer_id = $2",
            [body.certificateId, id],
          );
        });
        return NextResponse.json({ ok: true, revoked: true });
      }
      purpose = body.purpose || 'fiscal_geral';
      certType = body.certType || 'A1';
      subjectCn = body.subjectCn || '';
      serialNumber = body.serialNumber || '';
      if (body.validFrom) validFrom = body.validFrom;
      if (body.validUntil) validUntil = body.validUntil;
      pfxBase64 = body.pfxBase64 || null;
      passphrase = body.passphrase || null;
    }

    if (certType === 'A1') {
      if (!pfxBase64 || !passphrase) {
        return NextResponse.json(
          { error: 'Para certificado A1 (.pfx / .p12), envie o arquivo e informe a senha do certificado.' },
          { status: 400 },
        );
      }

      // Valida integridade do arquivo PKCS#12 e senha via OpenSSL/TLS nativo do Node.js
      try {
        tls.createSecureContext({
          pfx: Buffer.from(pfxBase64, 'base64'),
          passphrase,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        return NextResponse.json(
          {
            error:
              'Não foi possível abrir o certificado A1 (.pfx/.p12). Confira se o arquivo é um PKCS#12 válido e se a senha está correta.',
            technicalDetail: msg.includes('mac verify failure') ? 'SENHA_INVALIDA' : 'PKCS12_INVALIDO',
          },
          { status: 400 },
        );
      }
    }

    const certId = await withOrgContext(ctx.tenant, async (db) => {
      const check = await db.query<{ legal_name: string }>('SELECT legal_name FROM issuers WHERE id = $1', [id]);
      if (check.rows.length === 0) throw new Error('Emissor não encontrado.');

      const cid = newId('cert');
      const finalCn =
        subjectCn ||
        (fileName ? `Certificado A1 (${fileName}) — ${check.rows[0].legal_name}` : `Certificado ${certType} — ${check.rows[0].legal_name}`);
      const finalSerial = serialNumber || `A1-${Date.now().toString(36).toUpperCase()}`;

      await db.query(
        `INSERT INTO issuer_certificates (
          id, org_id, issuer_id, purpose, cert_type, subject_cn, serial_number,
          valid_from, valid_until, pfx_encrypted, passphrase_encrypted, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active')`,
        [
          cid,
          ctx.org.id,
          id,
          purpose,
          certType,
          finalCn,
          finalSerial,
          validFrom,
          validUntil,
          pfxBase64 ? encryptVaultSecret(pfxBase64) : null,
          passphrase ? encryptVaultSecret(passphrase) : null,
        ],
      );
      return cid;
    });

    return NextResponse.json(
      {
        ok: true,
        certificateId: certId,
        message: 'Certificado digital validado e salvo cifrado (AES-256-GCM) no cofre do emissor.',
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
