import { NextResponse } from 'next/server';
import { clearSessionCookie, getCurrentSession } from '@/lib/auth/session';
import { withSystemContext } from '@/lib/db';

export async function POST() {
  const ctx = await getCurrentSession();
  if (ctx) {
    await withSystemContext(async (db) => {
      await db.query('UPDATE sessions SET revoked_at = NOW() WHERE id = $1', [ctx.sessionId]);
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
