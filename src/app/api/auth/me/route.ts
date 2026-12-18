import { NextRequest, NextResponse } from 'next/server';
import { getCurrentSession, handleApiError, requireSession } from '@/lib/auth/session';
import { withSystemContext } from '@/lib/db';
import { getEffectivePermissions, ROLE_LABELS } from '@/lib/auth/rbac';
import { buildTotpUri, encryptVaultSecret, generateTotpSecret, verifyTotpCode } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await getCurrentSession();
    if (!ctx) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    const workspaces = await withSystemContext(async (db) => {
      const res = await db.query<{
        org_id: string;
        org_name: string;
        role: string;
        health_module_enabled: boolean;
        training_mode: boolean;
      }>(
        `SELECT o.id AS org_id, o.name AS org_name, m.role, o.health_module_enabled, o.training_mode
         FROM memberships m
         JOIN organizations o ON o.id = m.org_id
         WHERE m.user_id = $1 AND m.status = 'active'
         ORDER BY o.name ASC`,
        [ctx.user.id],
      );
      const sessionsRes = await db.query<{
        id: string;
        ip_address: string;
        user_agent: string;
        created_at: string;
        expires_at: string;
      }>(
        `SELECT id, ip_address, user_agent, created_at, expires_at
         FROM sessions
         WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 10`,
        [ctx.user.id],
      );
      return { orgs: res.rows, sessions: sessionsRes.rows };
    });

    const permissions = Array.from(
      getEffectivePermissions(
        ctx.membership.role,
        ctx.membership.clinicalAccessGranted,
        ctx.user.isPlatformAdmin,
      ),
    );

    return NextResponse.json({
      authenticated: true,
      user: ctx.user,
      org: ctx.org,
      membership: {
        ...ctx.membership,
        roleLabel: ROLE_LABELS[ctx.membership.role],
        hasClinicalAccess: ctx.tenant.hasClinicalAccess,
      },
      permissions,
      workspaces: workspaces.orgs,
      activeSessions: workspaces.sessions,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession();
    const body = await req.json();

    if (body.action === 'switch_org' && typeof body.orgId === 'string') {
      await withSystemContext(async (db) => {
        const check = await db.query(
          "SELECT id FROM memberships WHERE user_id = $1 AND org_id = $2 AND status = 'active'",
          [ctx.user.id, body.orgId],
        );
        if (check.rows.length === 0) {
          throw new Error('Você não tem acesso ativo à organização selecionada.');
        }
        await db.query('UPDATE sessions SET active_org_id = $1 WHERE id = $2', [body.orgId, ctx.sessionId]);
      });
      return NextResponse.json({ ok: true, activeOrgId: body.orgId });
    }

    if (body.action === 'setup_mfa') {
      const secret = generateTotpSecret();
      const uri = buildTotpUri(ctx.user.email, secret);
      await withSystemContext(async (db) => {
        await db.query('UPDATE users SET mfa_secret_encrypted = $1 WHERE id = $2', [
          encryptVaultSecret(secret),
          ctx.user.id,
        ]);
      });
      return NextResponse.json({ ok: true, secret, uri });
    }

    if (body.action === 'confirm_mfa' && typeof body.code === 'string') {
      await withSystemContext(async (db) => {
        const res = await db.query<{ mfa_secret_encrypted: string | null }>(
          'SELECT mfa_secret_encrypted FROM users WHERE id = $1',
          [ctx.user.id],
        );
        const enc = res.rows[0]?.mfa_secret_encrypted;
        if (!enc) throw new Error('Inicie a configuração de MFA antes de confirmar.');
        const { decryptVaultSecret } = await import('@/lib/security/crypto');
        if (!verifyTotpCode(decryptVaultSecret(enc), body.code)) {
          throw new Error('Código TOTP inválido.');
        }
        await db.query('UPDATE users SET mfa_enabled = TRUE WHERE id = $1', [ctx.user.id]);
        await db.query('UPDATE sessions SET mfa_verified = TRUE WHERE id = $1', [ctx.sessionId]);
      });
      return NextResponse.json({ ok: true, mfaEnabled: true });
    }

    if (body.action === 'revoke_session' && typeof body.targetSessionId === 'string') {
      await withSystemContext(async (db) => {
        await db.query('UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2', [
          body.targetSessionId,
          ctx.user.id,
        ]);
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação não reconhecida.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
