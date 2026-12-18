import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireSession('finance:read');
    const url = new URL(req.url);
    const regime = url.searchParams.get('regime') || 'competencia'; // competencia | caixa
    const competence = url.searchParams.get('competence') || '';

    const data = await withOrgContext(ctx.tenant, async (db) => {
      const entriesRes = await db.query<Record<string, unknown>>(
        `SELECT e.*, c.name AS contact_name
         FROM financial_entries e
         LEFT JOIN contacts c ON c.id = e.contact_id
         WHERE ($1 = '' OR e.competence = $1)
         ORDER BY e.due_date ASC, e.created_at DESC LIMIT 200`,
        [regime === 'competencia' ? competence : ''],
      );

      const paymentsRes = await db.query<Record<string, unknown>>(
        `SELECT p.*, e.description AS entry_description, e.entry_type
         FROM financial_payments p
         JOIN financial_entries e ON e.id = p.entry_id
         ORDER BY p.payment_date DESC, p.created_at DESC LIMIT 200`,
      );

      let totalReceivableOpen = new Decimal(0);
      let totalPayableOpen = new Decimal(0);
      let totalOverdue = new Decimal(0);
      const today = new Date().toISOString().slice(0, 10);

      for (const e of entriesRes.rows) {
        const remaining = Decimal.max(0, new Decimal(String(e.amount)).minus(String(e.paid_amount || 0)));
        if (e.status !== 'paid' && e.status !== 'cancelled' && e.status !== 'reversed') {
          if (e.entry_type === 'RECEIVABLE') {
            totalReceivableOpen = totalReceivableOpen.plus(remaining);
            if (String(e.due_date) < today) {
              totalOverdue = totalOverdue.plus(remaining);
            }
          } else {
            totalPayableOpen = totalPayableOpen.plus(remaining);
          }
        }
      }

      let cashIn = new Decimal(0);
      let cashOut = new Decimal(0);
      for (const p of paymentsRes.rows) {
        if (competence && regime === 'caixa' && !String(p.payment_date).startsWith(competence)) {
          continue;
        }
        const amt = new Decimal(String(p.amount));
        const signed = p.is_reversal ? amt.neg() : amt;
        if (p.entry_type === 'RECEIVABLE') cashIn = cashIn.plus(signed);
        else cashOut = cashOut.plus(signed);
      }

      return {
        regime,
        summary: {
          totalReceivableOpen: totalReceivableOpen.toFixed(2),
          totalPayableOpen: totalPayableOpen.toFixed(2),
          totalOverdue: totalOverdue.toFixed(2),
          cashIn: cashIn.toFixed(2),
          cashOut: cashOut.toFixed(2),
          netCashFlow: cashIn.minus(cashOut).toFixed(2),
        },
        entries: entriesRes.rows,
        payments: paymentsRes.rows,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('finance:write');
    const body = await req.json();

    // Baixa parcial / total ou estorno com IDEMPOTÊNCIA forte!
    if (body.action === 'pay' || body.action === 'reverse') {
      const isReversal = body.action === 'reverse';
      const idempotencyKey = String(body.idempotencyKey || newId('payidem'));

      const result = await withOrgContext(ctx.tenant, async (db) => {
        const dup = await db.query<{ id: string }>(
          'SELECT id FROM financial_payments WHERE org_id = $1 AND idempotency_key = $2',
          [ctx.org.id, idempotencyKey],
        );
        if (dup.rows.length > 0) {
          return { paymentId: dup.rows[0].id, idempotentHit: true };
        }

        const entryRes = await db.query<{ id: string; amount: string; paid_amount: string }>(
          'SELECT id, amount, paid_amount FROM financial_entries WHERE id = $1 FOR UPDATE',
          [body.entryId],
        );
        if (entryRes.rows.length === 0) throw new Error('Lançamento financeiro não encontrado.');
        const entry = entryRes.rows[0];

        const amt = new Decimal(body.amount || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        if (amt.lte(0)) throw new Error('Informe um valor maior que R$ 0,00.');

        const currentPaid = new Decimal(entry.paid_amount || 0);
        const totalAmt = new Decimal(entry.amount);
        const nextPaid = isReversal
          ? Decimal.max(0, currentPaid.minus(amt))
          : currentPaid.plus(amt);

        const nextStatus = isReversal
          ? nextPaid.eq(0)
            ? 'reversed'
            : 'partial'
          : nextPaid.gte(totalAmt)
            ? 'paid'
            : 'partial';

        const paymentId = newId('pay');
        await db.query(
          `INSERT INTO financial_payments (id, org_id, entry_id, idempotency_key, payment_date, amount, payment_method, is_reversal, reconciled, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [
            paymentId,
            ctx.org.id,
            entry.id,
            idempotencyKey,
            body.paymentDate || new Date().toISOString().slice(0, 10),
            amt.toFixed(2),
            body.paymentMethod || 'PIX',
            isReversal,
            Boolean(body.reconciled),
            body.notes || null,
          ],
        );

        await db.query(
          'UPDATE financial_entries SET paid_amount = $2, status = $3, updated_at = NOW() WHERE id = $1',
          [entry.id, nextPaid.toFixed(2), nextStatus],
        );

        return { paymentId, idempotentHit: false, paidAmount: nextPaid.toFixed(2), status: nextStatus };
      });

      return NextResponse.json({ ok: true, ...result }, { status: result.idempotentHit ? 200 : 201 });
    }

    // Novo lançamento (parcelado ou único)
    const installments = Math.max(1, Math.min(36, Number(body.installmentsTotal || 1)));
    const total = new Decimal(body.amount || 0);
    if (total.lte(0)) {
      return NextResponse.json({ error: 'Valor do lançamento deve ser maior que zero.' }, { status: 400 });
    }

    const baseInstallment = total.div(installments).toDecimalPlaces(2, Decimal.ROUND_DOWN);
    const createdIds: string[] = [];

    await withOrgContext(ctx.tenant, async (db) => {
      const startDate = new Date(body.dueDate || new Date().toISOString().slice(0, 10));
      let allocated = new Decimal(0);

      for (let i = 1; i <= installments; i++) {
        const partAmt = i === installments ? total.minus(allocated) : baseInstallment;
        allocated = allocated.plus(partAmt);
        const due = new Date(startDate);
        due.setMonth(due.getMonth() + (i - 1));
        const dueIso = due.toISOString().slice(0, 10);
        const id = newId('fin');
        createdIds.push(id);

        await db.query(
          `INSERT INTO financial_entries (
            id, org_id, entry_type, contact_id, fiscal_document_id, appointment_id,
            description, category, competence, due_date, installment_number, installments_total, amount, status
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'open')`,
          [
            id,
            ctx.org.id,
            body.entryType === 'PAYABLE' ? 'PAYABLE' : 'RECEIVABLE',
            body.contactId || null,
            body.fiscalDocumentId || null,
            body.appointmentId || null,
            installments > 1 ? `${body.description} (${i}/${installments})` : body.description,
            body.category || 'Operacional',
            body.competence || dueIso.slice(0, 7),
            dueIso,
            i,
            installments,
            partAmt.toFixed(2),
          ],
        );
      }
    });

    return NextResponse.json({ ok: true, createdIds }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
