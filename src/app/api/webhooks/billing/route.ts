import { NextRequest, NextResponse } from 'next/server';
import { getWebhookSecret, newId, verifyHmac } from '@/lib/security/crypto';
import { withSystemContext } from '@/lib/db';

/**
 * Receptor idempotente de webhooks assinados (HMAC-SHA256) para eventos de assinatura SaaS.
 * - Rejeita assinatura inválida (401).
 * - Garante idempotência via restrição única (provider, external_event_id): reenvios não duplicam efeito!
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get('x-emissor-signature') || '';
  const provider = req.headers.get('x-webhook-provider') || 'billing_test';

  if (!signature || !verifyHmac(rawBody, signature, getWebhookSecret())) {
    return NextResponse.json({ error: 'Assinatura HMAC do webhook inválida.' }, { status: 401 });
  }

  let parsed: { eventId?: string; eventType?: string; orgId?: string; planCode?: string };
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Payload JSON inválido.' }, { status: 400 });
  }

  if (!parsed.eventId || !parsed.eventType) {
    return NextResponse.json({ error: 'eventId e eventType são obrigatórios.' }, { status: 400 });
  }

  const outcome = await withSystemContext(async (db) => {
    const existing = await db.query<{ id: string }>(
      'SELECT id FROM webhook_events WHERE provider = $1 AND external_event_id = $2',
      [provider, parsed.eventId],
    );
    if (existing.rows.length > 0) {
      return { duplicate: true, eventRowId: existing.rows[0].id };
    }

    const rowId = newId('whk');
    await db.query(
      `INSERT INTO webhook_events (id, provider, external_event_id, event_type, signature_valid, payload)
       VALUES ($1,$2,$3,$4,TRUE,$5)`,
      [rowId, provider, parsed.eventId, parsed.eventType, JSON.stringify(parsed)],
    );

    if (parsed.orgId && parsed.eventType === 'subscription.renewed') {
      await db.query(
        `UPDATE org_subscriptions
         SET status = 'active', current_period_end = NOW() + INTERVAL '30 days', updated_at = NOW()
         WHERE org_id = $1`,
        [parsed.orgId],
      );
    } else if (parsed.orgId && parsed.eventType === 'subscription.cancelled') {
      await db.query(
        `UPDATE org_subscriptions
         SET status = 'cancelled', cancelled_at = NOW(), document_recovery_allowed = TRUE, updated_at = NOW()
         WHERE org_id = $1`,
        [parsed.orgId],
      );
    }

    return { duplicate: false, eventRowId: rowId };
  });

  return NextResponse.json({ ok: true, ...outcome });
}
