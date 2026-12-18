import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { isDemoModeEnabled } from '@/lib/env';
import {
  generateLocalTestCertificate,
  getDevTestCredentialsSummary,
  signAndVerifyWithTestBundle,
} from '@/lib/security/test-certs';
import { newId } from '@/lib/security/crypto';

/**
 * Endpoint restrito a DEV/DEMO (`isDemoModeEnabled() === true`):
 * - Lista certificados digitais de teste e credenciais sintéticas por módulo.
 * - Permite gerar/retestar assinatura RSA-2048 real com o certificado salvo no cofre cifrado.
 * - Em PRODUÇÃO retorna 404 (nunca expõe nada de teste em produção).
 */
export async function GET() {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: 'Recurso indisponível em produção.' }, { status: 404 });
  }
  try {
    await requireSession();
    return NextResponse.json(getDevTestCredentialsSummary());
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: 'Recurso indisponível em produção.' }, { status: 404 });
  }
  try {
    const ctx = await requireSession('fiscal:config');
    const body = await req.json();

    if (body.action === 'sign_self_test' && body.issuerId) {
      const result = await withOrgContext(ctx.tenant, async (db) => {
        const certRes = await db.query<{ id: string; pfx_encrypted: string | null; subject_cn: string }>(
          `SELECT id, pfx_encrypted, subject_cn FROM issuer_certificates
           WHERE issuer_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
          [body.issuerId],
        );

        let encryptedBundle = certRes.rows[0]?.pfx_encrypted;
        if (!encryptedBundle) {
          // Gera certificado RSA-2048 de teste sob demanda para o emissor em dev/demo
          const issRes = await db.query<{ legal_name: string; document: string }>(
            'SELECT legal_name, document FROM issuers WHERE id = $1',
            [body.issuerId],
          );
          if (issRes.rows.length === 0) throw new Error('Emissor não encontrado.');
          const bundle = generateLocalTestCertificate({
            commonName: issRes.rows[0].legal_name,
            document: issRes.rows[0].document,
            purpose: 'fiscal_a1_test',
          });
          encryptedBundle = bundle.privateKeyEncrypted;
          await db.query(
            `INSERT INTO issuer_certificates (
              id, org_id, issuer_id, purpose, cert_type, subject_cn, serial_number,
              valid_from, valid_until, pfx_encrypted, passphrase_encrypted, status
            ) VALUES ($1,$2,$3,'fiscal_geral','SIMULATED_TEST',$4,$5,$6,$7,$8,$9,'active')`,
            [
              newId('cert'),
              ctx.org.id,
              body.issuerId,
              bundle.subjectCn,
              bundle.serialNumber,
              bundle.validFrom,
              bundle.validUntil,
              bundle.privateKeyEncrypted,
              bundle.passphraseEncrypted,
            ],
          );
        }

        const samplePayload = `DPS-TESTE-LOCAL|ORG=${ctx.org.id}|ISS=${body.issuerId}|TS=${new Date().toISOString()}`;
        const verification = signAndVerifyWithTestBundle(encryptedBundle, samplePayload);
        return {
          ok: verification.valid,
          simulatedOnly: true,
          algorithm: verification.algorithm,
          subjectCn: verification.subjectCn,
          serialNumber: verification.serialNumber,
          signaturePreview: verification.signatureBase64.slice(0, 48) + '...',
          message: verification.valid
            ? 'Assinatura e verificação RSA-2048 com certificado de teste do cofre AES-256-GCM concluídas com sucesso (APENAS TESTE LOCAL).'
            : 'Falha na verificação criptográfica.',
        };
      });

      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Ação de teste inválida.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
