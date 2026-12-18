import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext, withSystemContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession();
    const plans = await withSystemContext(async (db) => {
      const res = await db.query<Record<string, unknown>>(
        'SELECT * FROM subscription_plans WHERE active = TRUE ORDER BY monthly_price ASC',
      );
      return res.rows;
    });

    const sub = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT s.*, p.code AS plan_code, p.name AS plan_name, p.monthly_price,
                p.max_users, p.max_issuers, p.max_monthly_docs, p.includes_health, p.includes_nfe
         FROM org_subscriptions s
         JOIN subscription_plans p ON p.id = s.plan_id
         LIMIT 1`,
      );
      const docsCount = await db.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM fiscal_documents WHERE competence = to_char(NOW(), 'YYYY-MM')",
      );
      const issuersCount = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM issuers');
      return {
        subscription: res.rows[0] || null,
        usage: {
          docsThisMonth: Number(docsCount.rows[0]?.cnt || 0),
          issuersCount: Number(issuersCount.rows[0]?.cnt || 0),
        },
      };
    });

    return NextResponse.json({ plans, ...sub });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('saas:billing');
    const body = await req.json();

    if (body.action === 'checkout_test' && body.planCode) {
      const planRes = await withSystemContext((db) =>
        db.query<{ id: string; includes_health: boolean }>(
          'SELECT id, includes_health FROM subscription_plans WHERE code = $1',
          [body.planCode],
        ),
      );
      if (planRes.rows.length === 0) {
        return NextResponse.json({ error: 'Plano não encontrado.' }, { status: 404 });
      }
      const plan = planRes.rows[0];
      const nextPeriod = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

      await withOrgContext(ctx.tenant, async (db) => {
        await db.query(
          `INSERT INTO org_subscriptions (id, org_id, plan_id, status, current_period_end, cancelled_at, document_recovery_allowed)
           VALUES ($1, $2, $3, 'active', $4, NULL, TRUE)
           ON CONFLICT (org_id) DO UPDATE
           SET plan_id = EXCLUDED.plan_id, status = 'active', current_period_end = EXCLUDED.current_period_end,
               cancelled_at = NULL, document_recovery_allowed = TRUE, updated_at = NOW()`,
          [newId('sub'), ctx.org.id, plan.id, nextPeriod],
        );
      });

      return NextResponse.json({
        ok: true,
        simulatedCheckout: true,
        message: 'Checkout de TESTE concluído (nenhuma cobrança real foi efetuada).',
      });
    }

    if (body.action === 'cancel') {
      await withOrgContext(ctx.tenant, async (db) => {
        // IMPORTANTE: document_recovery_allowed permanece TRUE mesmo após cancelamento!
        await db.query(
          `UPDATE org_subscriptions
           SET status = 'cancelled', cancelled_at = NOW(), document_recovery_allowed = TRUE, updated_at = NOW()
           WHERE org_id = $1`,
          [ctx.org.id],
        );
      });
      return NextResponse.json({
        ok: true,
        documentRecoveryAllowed: true,
        message:
          'Assinatura cancelada. Conforme nossa política de proteção de dados e guarda fiscal, o download dos seus documentos e XMLs continua liberado.',
      });
    }

    return NextResponse.json({ error: 'Ação de assinatura inválida.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
