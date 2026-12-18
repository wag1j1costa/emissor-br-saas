import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withSystemContext } from '@/lib/db';
import { newId, randomToken } from '@/lib/security/crypto';
import { PERMISSION_MATRIX_DOCS } from '@/lib/auth/rbac';

export async function GET() {
  try {
    const ctx = await requireSession();
    const data = await withSystemContext(async (db) => {
      const members = await db.query<Record<string, unknown>>(
        `SELECT m.id, m.role, m.clinical_access_granted, m.status, m.created_at, u.id AS user_id, u.name, u.email
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.org_id = $1
         ORDER BY m.created_at ASC`,
        [ctx.org.id],
      );
      const invites = await db.query<Record<string, unknown>>(
        'SELECT id, email, role, status, expires_at, created_at FROM invitations WHERE org_id = $1 ORDER BY created_at DESC',
        [ctx.org.id],
      );
      return { members: members.rows, invitations: invites.rows, permissionMatrix: PERMISSION_MATRIX_DOCS };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('team:manage');
    const body = await req.json();

    if (body.action === 'toggle_training_mode') {
      await withSystemContext(async (db) => {
        await db.query('UPDATE organizations SET training_mode = $2, updated_at = NOW() WHERE id = $1', [
          ctx.org.id,
          Boolean(body.trainingMode),
        ]);
      });
      return NextResponse.json({ ok: true, trainingMode: Boolean(body.trainingMode) });
    }

    if (body.action === 'invite') {
      const token = randomToken(20);
      const id = newId('inv');
      await withSystemContext(async (db) => {
        await db.query(
          `INSERT INTO invitations (id, org_id, email, role, token, invited_by, status, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,'pending', NOW() + INTERVAL '7 days')`,
          [id, ctx.org.id, String(body.email).trim().toLowerCase(), body.role, token, ctx.user.id],
        );
      });
      return NextResponse.json({
        ok: true,
        id,
        inviteToken: process.env.NODE_ENV !== 'production' ? token : undefined,
        note: 'Convite registrado localmente (envio de e-mail real desabilitado em desenvolvimento).',
      }, { status: 201 });
    }

    if (body.action === 'revoke_member' && body.membershipId) {
      await withSystemContext(async (db) => {
        await db.query("UPDATE memberships SET status = 'revoked' WHERE id = $1 AND org_id = $2", [
          body.membershipId,
          ctx.org.id,
        ]);
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação de equipe inválida.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
