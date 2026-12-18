import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession('fiscal:read');
    const { id } = await context.params;

    const detail = await withOrgContext(ctx.tenant, async (db) => {
      const docRes = await db.query<Record<string, unknown>>(
        `SELECT d.*, i.legal_name AS issuer_name, i.document AS issuer_document, i.city_name AS issuer_city, i.state_uf AS issuer_uf
         FROM fiscal_documents d
         JOIN issuers i ON i.id = d.issuer_id
         WHERE d.id = $1`,
        [id],
      );
      if (docRes.rows.length === 0) throw new Error('Documento fiscal não encontrado.');

      const itemsRes = await db.query<Record<string, unknown>>(
        'SELECT * FROM fiscal_document_items WHERE fiscal_document_id = $1 ORDER BY id ASC',
        [id],
      );
      const eventsRes = await db.query<Record<string, unknown>>(
        'SELECT * FROM fiscal_events WHERE fiscal_document_id = $1 ORDER BY created_at DESC',
        [id],
      );
      return { document: docRes.rows[0], items: itemsRes.rows, events: eventsRes.rows };
    });

    return NextResponse.json(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession('fiscal:emit');
    const { id } = await context.params;
    const body = await req.json();

    await withOrgContext(ctx.tenant, async (db) => {
      const docRes = await db.query<{ status: string }>(
        'SELECT status FROM fiscal_documents WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (docRes.rows.length === 0) throw new Error('Documento não encontrado.');
      const st = docRes.rows[0].status;
      if (st === 'authorized' || st === 'cancelled' || st === 'substituted') {
        throw new Error('Documentos já autorizados ou encerrados não podem ser editados diretamente. Use eventos oficiais (cancelamento/substituição/CC-e).');
      }

      await db.query(
        `UPDATE fiscal_documents
         SET public_description = COALESCE($2, public_description),
             competence = COALESCE($3, competence),
             discount_amount = COALESCE($4, discount_amount),
             friendly_error = NULL,
             technical_error = NULL,
             status = 'draft',
             updated_at = NOW()
         WHERE id = $1`,
        [id, body.publicDescription ?? null, body.competence ?? null, body.discountAmount ?? null],
      );

      // Permite corrigir códigos fiscais dos itens (ex.: código municipal após rejeição E0160!)
      if (Array.isArray(body.items)) {
        let gross = new Decimal(0);
        for (const item of body.items) {
          if (item.id) {
            const lineTotal = new Decimal(item.quantity ?? 1)
              .mul(item.unitPrice ?? 0)
              .minus(item.discount ?? 0)
              .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
            gross = gross.plus(lineTotal);
            await db.query(
              `UPDATE fiscal_document_items
               SET description = COALESCE($2, description),
                   municipal_service_code = COALESCE($3, municipal_service_code),
                   lc116_code = COALESCE($4, lc116_code),
                   ncm = COALESCE($5, ncm),
                   cfop = COALESCE($6, cfop),
                   cst_csosn = COALESCE($7, cst_csosn),
                   unit_price = COALESCE($8, unit_price),
                   total_price = $9
               WHERE id = $1 AND fiscal_document_id = $10`,
              [
                item.id,
                item.description ?? null,
                item.municipalServiceCode ?? null,
                item.lc116Code ?? null,
                item.ncm ?? null,
                item.cfop ?? null,
                item.cstCsosn ?? null,
                item.unitPrice ?? null,
                lineTotal.toFixed(2),
                id,
              ],
            );
          }
        }
        if (gross.gt(0)) {
          await db.query(
            'UPDATE fiscal_documents SET gross_amount = $2, net_amount = GREATEST(0, $2 - discount_amount - retentions_total), updated_at = NOW() WHERE id = $1',
            [id, gross.toFixed(2)],
          );
        }
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
