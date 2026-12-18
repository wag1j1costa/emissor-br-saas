import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { recordReceitaSaudeReceipt } from '@/modules/health/service';

export async function GET() {
  try {
    const ctx = await requireSession('health:receita_saude');
    const receipts = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT r.*, p.full_name AS professional_name, p.council, p.council_uf, p.council_number,
                pay.name AS payer_name, pay.document AS payer_document,
                ben.name AS beneficiary_name, ben.document AS beneficiary_document
         FROM receita_saude_receipts r
         JOIN health_professionals p ON p.id = r.professional_id
         JOIN contacts pay ON pay.id = r.payer_contact_id
         JOIN contacts ben ON ben.id = r.beneficiary_contact_id
         ORDER BY r.payment_date DESC, r.installment_number ASC`,
      );
      return res.rows;
    });
    return NextResponse.json({
      receipts,
      officialPortalUrl: 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/receita-saude',
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('health:receita_saude');
    const body = await req.json();

    if (body.action === 'reconcile_manual' && body.id) {
      await withOrgContext(ctx.tenant, async (db) => {
        await db.query(
          `UPDATE receita_saude_receipts
           SET reconciliation_status = 'reconciled_manual',
               official_portal_receipt_ref = $2,
               reconciliation_note = $3,
               is_simulated = FALSE
           WHERE id = $1`,
          [body.id, body.officialPortalReceiptRef, body.reconciliationNote || 'Conciliado manualmente com o app Receita Saúde da RFB.'],
        );
      });
      return NextResponse.json({ ok: true });
    }

    const res = await recordReceitaSaudeReceipt(ctx.tenant, {
      appointmentId: body.appointmentId || null,
      professionalId: body.professionalId,
      payerContactId: body.payerContactId,
      beneficiaryContactId: body.beneficiaryContactId,
      installmentNumber: Number(body.installmentNumber || 1),
      installmentsTotal: Number(body.installmentsTotal || 1),
      paymentDate: body.paymentDate || new Date().toISOString().slice(0, 10),
      amount: Number(body.amount),
      officialPortalReceiptRef: body.officialPortalReceiptRef || null,
      reconciliationNote: body.reconciliationNote || null,
    });
    return NextResponse.json({ ok: true, ...res }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
