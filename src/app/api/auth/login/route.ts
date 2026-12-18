import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateUser,
  createSession,
  handleApiError,
  setSessionCookie,
} from '@/lib/auth/session';
import { withSystemContext } from '@/lib/db';
import { decryptVaultSecret, verifyTotpCode } from '@/lib/security/crypto';
import { ensureBasePlans, seedDatabase } from '@/scripts/seed';
import { isDemoModeEnabled } from '@/lib/env';

const LoginSchema = z.object({
  email: z.string().email('E-mail inválido.'),
  password: z.string().min(1, 'Informe a senha.'),
  totpCode: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (isDemoModeEnabled()) {
      await seedDatabase();
    } else {
      await ensureBasePlans();
    }
    const body = LoginSchema.parse(await req.json());

    // Defesa em profundidade: bloqueia login de contas demo em produção
    if (!isDemoModeEnabled() && body.email.trim().toLowerCase().endsWith('@demo.emissor.local')) {
      return NextResponse.json(
        { error: 'Contas de demonstração estão desabilitadas em produção.' },
        { status: 403 },
      );
    }

    const auth = await authenticateUser(body.email, body.password);

    let mfaVerified = false;
    if (auth.mfaEnabled) {
      if (!body.totpCode) {
        return NextResponse.json(
          { error: 'Código MFA (6 dígitos) obrigatório para esta conta.', code: 'MFA_REQUIRED' },
          { status: 401 },
        );
      }
      const secretRes = await withSystemContext((db) =>
        db.query<{ mfa_secret_encrypted: string | null }>(
          'SELECT mfa_secret_encrypted FROM users WHERE id = $1',
          [auth.userId],
        ),
      );
      const enc = secretRes.rows[0]?.mfa_secret_encrypted;
      if (!enc || !verifyTotpCode(decryptVaultSecret(enc), body.totpCode)) {
        return NextResponse.json({ error: 'Código MFA inválido.', code: 'MFA_INVALID' }, { status: 401 });
      }
      mfaVerified = true;
    }

    const session = await createSession({
      userId: auth.userId,
      activeOrgId: auth.defaultOrgId,
      mfaVerified,
      ipAddress: req.headers.get('x-forwarded-for') || '127.0.0.1',
      userAgent: req.headers.get('user-agent') || 'browser',
    });
    await setSessionCookie(session.rawToken, session.expiresAt);

    return NextResponse.json({
      ok: true,
      user: { id: auth.userId, email: auth.email, name: auth.name },
      activeOrgId: auth.defaultOrgId,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
