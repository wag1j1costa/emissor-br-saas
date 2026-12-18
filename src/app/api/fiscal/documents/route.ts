import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { createFiscalDraft } from '@/modules/fiscal/engine';
import { newId } from '@/lib/security/crypto';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireSession('fiscal:read');
    const url = new URL(req.url);
    const status = url.searchParams.get('status') || '';
    const model = url.searchParams.get('model') || '';
    const competence = url.searchParams.get('competence') || '';
    const environment = url.searchParams.get('environment') || '';

    const docs = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT d.*, i.legal_name AS issuer_name, i.document AS issuer_document
         FROM fiscal_documents d
         JOIN issuers i ON i.id = d.issuer_id
         WHERE ($1 = '' OR d.status = $1)
           AND ($2 = '' OR d.model = $2)
           AND ($3 = '' OR d.competence = $3)
           AND ($4 = '' OR d.environment = $4)
         ORDER BY d.created_at DESC
         LIMIT 100`,
        [status, model, competence, environment],
      );
      return res.rows;
    });

    return NextResponse.json({ documents: docs });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('fiscal:emit');
    const body = await req.json();

    // Copiar nota anterior para novo rascunho (ex.: repetir no mês seguinte com dados atualizados sem duplicar!)
    if (body.action === 'copy_from' && body.sourceDocId) {
      const targetCompetence = body.competence || new Date().toISOString().slice(0, 7);
      const source = await withOrgContext(ctx.tenant, async (db) => {
        const dRes = await db.query<Record<string, unknown>>(
          'SELECT * FROM fiscal_documents WHERE id = $1',
          [body.sourceDocId],
        );
        if (dRes.rows.length === 0) throw new Error('Nota de origem não encontrada.');
        const iRes = await db.query<Record<string, unknown>>(
          'SELECT * FROM fiscal_document_items WHERE fiscal_document_id = $1',
          [body.sourceDocId],
        );
        return { doc: dRes.rows[0], items: iRes.rows };
      });

      const created = await createFiscalDraft(ctx.tenant, {
        issuerId: String(source.doc.issuer_id),
        model: String(source.doc.model) as 'NFSE' | 'NFE_55' | 'NFCE_65',
        idempotencyKey: body.idempotencyKey || `copy_${body.sourceDocId}_${targetCompetence}_${newId('r')}`,
        competence: targetCompetence,
        recipientContactId: (source.doc.recipient_contact_id as string) || null,
        payerContactId: (source.doc.payer_contact_id as string) || null,
        beneficiaryContactId: (source.doc.beneficiary_contact_id as string) || null,
        publicDescription: body.publicDescription || String(source.doc.public_description),
        discountAmount: Number(source.doc.discount_amount || 0),
        issRate: Number(source.doc.iss_rate || 0),
        issRetained: Boolean(source.doc.iss_retained),
        paymentMethod: String(source.doc.payment_method || 'PIX'),
        items: source.items.map((it) => ({
          catalogItemId: (it.catalog_item_id as string) || null,
          itemType: (it.item_type === 'PRODUCT' ? 'PRODUCT' : 'SERVICE') as 'SERVICE' | 'PRODUCT',
          description: String(it.description),
          quantity: Number(it.quantity),
          unit: String(it.unit || 'UN'),
          unitPrice: Number(body.overrideUnitPrice ?? it.unit_price),
          discount: Number(it.discount || 0),
          lc116Code: (it.lc116_code as string) || null,
          municipalServiceCode: (it.municipal_service_code as string) || null,
          ncm: (it.ncm as string) || null,
          cfop: (it.cfop as string) || null,
          cstCsosn: (it.cst_csosn as string) || null,
        })),
      });

      return NextResponse.json({ ok: true, ...created, copiedFrom: body.sourceDocId }, { status: 201 });
    }

    const created = await createFiscalDraft(ctx.tenant, body);
    return NextResponse.json({ ok: true, ...created }, { status: created.idempotentHit ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
