import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { verifySignedFileToken } from '@/lib/security/crypto';
import { getPrivateObject } from '@/lib/storage';

export async function GET(_req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const ctx = await requireSession();
    const { token } = await context.params;
    const verified = verifySignedFileToken(token);

    if (!verified) {
      return NextResponse.json({ error: 'Link temporário inválido ou expirado.' }, { status: 403 });
    }
    if (verified.orgId !== ctx.org.id) {
      return NextResponse.json({ error: 'Acesso negado: arquivo pertence a outra organização.' }, { status: 403 });
    }
    if (verified.isClinical && !ctx.tenant.hasClinicalAccess) {
      return NextResponse.json({ error: 'Acesso negado: anexo clínico restrito a profissionais habilitados.' }, { status: 403 });
    }

    const buf = await getPrivateObject(ctx.org.id, verified.storageKey);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
