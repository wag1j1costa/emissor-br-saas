import { NextResponse } from 'next/server';
import { ensureMigrated, withSystemContext } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureMigrated();
    await withSystemContext((db) => db.query('SELECT 1 AS ok'));
    return NextResponse.json({
      ok: true,
      service: 'emissor-br-saas',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'db_error' },
      { status: 503 },
    );
  }
}
