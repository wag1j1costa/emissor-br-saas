import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession('catalog:read');
    const items = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        'SELECT * FROM catalog_items WHERE active = TRUE ORDER BY item_type DESC, name ASC',
      );
      return res.rows;
    });
    return NextResponse.json({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('catalog:write');
    const body = await req.json();

    if (!body.name || !body.publicDescription) {
      return NextResponse.json(
        { error: 'Informe nome e descrição pública (texto que aparece na nota fiscal).' },
        { status: 400 },
      );
    }

    const id = await withOrgContext(ctx.tenant, async (db) => {
      const itemId = newId('cat');
      await db.query(
        `INSERT INTO catalog_items (
          id, org_id, item_type, name, public_description, internal_notes, sku, unit, unit_price,
          cost_price, stock_qty, origin_code, ncm, gtin, cest, cfop_default, cst_csosn_default,
          duration_minutes, lc116_code, municipal_service_code, municipal_city_ibge, iss_rate, iss_retained_default
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
        [
          itemId,
          ctx.org.id,
          body.itemType === 'PRODUCT' ? 'PRODUCT' : 'SERVICE',
          body.name,
          body.publicDescription,
          body.internalNotes || null,
          body.sku || null,
          body.unit || 'UN',
          Number(body.unitPrice || 0),
          Number(body.costPrice || 0),
          Number(body.stockQty || 0),
          body.originCode || '0',
          body.ncm || null,
          body.gtin || null,
          body.cest || null,
          body.cfopDefault || null,
          body.cstCsosnDefault || null,
          body.durationMinutes ? Number(body.durationMinutes) : null,
          body.lc116Code || null,
          body.municipalServiceCode || null,
          body.municipalCityIbge || null,
          body.issRate != null ? Number(body.issRate) : null,
          Boolean(body.issRetainedDefault),
        ],
      );
      return itemId;
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireSession('catalog:write');
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ error: 'ID do item é obrigatório.' }, { status: 400 });
    }

    await withOrgContext(ctx.tenant, async (db) => {
      await db.query(
        `UPDATE catalog_items
         SET name = COALESCE($2, name),
             public_description = COALESCE($3, public_description),
             internal_notes = COALESCE($4, internal_notes),
             unit_price = COALESCE($5, unit_price),
             lc116_code = COALESCE($6, lc116_code),
             municipal_service_code = COALESCE($7, municipal_service_code),
             ncm = COALESCE($8, ncm),
             cfop_default = COALESCE($9, cfop_default),
             cst_csosn_default = COALESCE($10, cst_csosn_default),
             stock_qty = COALESCE($11, stock_qty),
             updated_at = NOW()
         WHERE id = $1`,
        [
          body.id,
          body.name ?? null,
          body.publicDescription ?? null,
          body.internalNotes ?? null,
          body.unitPrice != null ? Number(body.unitPrice) : null,
          body.lc116Code ?? null,
          body.municipalServiceCode ?? null,
          body.ncm ?? null,
          body.cfopDefault ?? null,
          body.cstCsosnDefault ?? null,
          body.stockQty != null ? Number(body.stockQty) : null,
        ],
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
