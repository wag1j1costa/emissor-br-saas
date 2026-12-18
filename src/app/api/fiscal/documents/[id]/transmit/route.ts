import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import {
  executeFiscalEvent,
  reconcileUncertainDocument,
  transmitFiscalDocument,
} from '@/modules/fiscal/engine';

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));

    if (body.action === 'reconcile') {
      const ctx = await requireSession('fiscal:emit');
      const res = await reconcileUncertainDocument(ctx.tenant, id);
      return NextResponse.json({ ok: true, ...res });
    }

    if (body.action === 'event' && body.eventType) {
      const ctx = await requireSession('fiscal:cancel');
      const res = await executeFiscalEvent(ctx.tenant, id, {
        eventType: body.eventType,
        justification: String(body.justification || ''),
      });
      return NextResponse.json(res);
    }

    const ctx = await requireSession('fiscal:emit');
    const result = await transmitFiscalDocument(ctx.tenant, id, {
      confirmRealOperation: Boolean(body.confirmRealOperation),
      simulateTimeout: Boolean(body.simulateTimeout),
      simulateExternalFailure: Boolean(body.simulateExternalFailure),
      enqueueAsync: Boolean(body.enqueueAsync),
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
