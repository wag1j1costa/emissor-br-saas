import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';
import { evaluateMixedOperation } from '@/modules/fiscal/mixed-operation';
import { createFiscalDraft } from '@/modules/fiscal/engine';

export async function GET() {
  try {
    const ctx = await requireSession('crm:read');
    const data = await withOrgContext(ctx.tenant, async (db) => {
      const dealsRes = await db.query<Record<string, unknown>>(
        `SELECT d.*, c.name AS contact_name FROM commercial_deals d
         JOIN contacts c ON c.id = d.contact_id
         ORDER BY d.created_at DESC LIMIT 100`,
      );
      const ordersRes = await db.query<Record<string, unknown>>(
        `SELECT o.*, c.name AS contact_name, c.person_type AS contact_person_type
         FROM service_orders o
         JOIN contacts c ON c.id = o.contact_id
         ORDER BY o.created_at DESC LIMIT 100`,
      );
      return { deals: dealsRes.rows, serviceOrders: ordersRes.rows };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('crm:write');
    const body = await req.json();

    // Criar oportunidade / orçamento no funil comercial
    if (body.kind === 'deal') {
      const dealId = await withOrgContext(ctx.tenant, async (db) => {
        const id = newId('deal');
        await db.query(
          `INSERT INTO commercial_deals (id, org_id, contact_id, title, stage, valid_until, total_amount, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            id,
            ctx.org.id,
            body.contactId,
            body.title,
            body.stage || 'proposta',
            body.validUntil || null,
            Number(body.totalAmount || 0),
            body.notes || null,
          ],
        );
        return id;
      });
      return NextResponse.json({ ok: true, id: dealId }, { status: 201 });
    }

    // Avançar etapa ou aprovar orçamento
    if (body.kind === 'update_deal' && body.id) {
      await withOrgContext(ctx.tenant, async (db) => {
        await db.query(
          `UPDATE commercial_deals
           SET stage = COALESCE($2, stage),
               approved_at = CASE WHEN $2 = 'aprovado' THEN NOW() ELSE approved_at END,
               updated_at = NOW()
           WHERE id = $1`,
          [body.id, body.stage ?? null],
        );
      });
      return NextResponse.json({ ok: true });
    }

    // Converter Ordem de Serviço mista em rascunhos fiscais vinculados SEM DUPLICAR RECEITA
    if (body.kind === 'convert_to_fiscal' && body.serviceOrderId) {
      const orderInfo = await withOrgContext(ctx.tenant, async (db) => {
        const oRes = await db.query<Record<string, unknown>>(
          `SELECT o.*, c.person_type AS recipient_person_type
           FROM service_orders o
           JOIN contacts c ON c.id = o.contact_id
           WHERE o.id = $1`,
          [body.serviceOrderId],
        );
        if (oRes.rows.length === 0) throw new Error('Ordem de serviço não encontrada.');
        const order = oRes.rows[0];
        const issRes = await db.query<Record<string, unknown>>(
          'SELECT * FROM issuers WHERE id = $1',
          [order.issuer_id || body.issuerId],
        );
        if (issRes.rows.length === 0) throw new Error('Selecione um emissor para converter a OS.');
        return { order, issuer: issRes.rows[0] };
      });

      const parts = (orderInfo.order.parts_items as Array<Record<string, unknown>>) || [];
      const labor = (orderInfo.order.labor_items as Array<Record<string, unknown>>) || [];
      const travel = Number(orderInfo.order.travel_fee || 0);

      const plan = evaluateMixedOperation({
        issuerTaxRegime: String(orderInfo.issuer.tax_regime),
        issuerStateUf: String(orderInfo.issuer.state_uf),
        hasStateRegistration: Boolean(orderInfo.issuer.state_registration),
        recipientPersonType: orderInfo.order.recipient_person_type === 'PJ' ? 'PJ' : 'PF',
        partsItems: parts.map((p) => ({
          description: String(p.description),
          quantity: Number(p.quantity || 1),
          unitPrice: Number(p.unitPrice || 0),
          ncm: (p.ncm as string) || null,
          cfop: (p.cfop as string) || null,
        })),
        laborItems: labor.map((l) => ({
          description: String(l.description),
          quantity: Number(l.quantity || 1),
          unitPrice: Number(l.unitPrice || 0),
          lc116Code: (l.lc116Code as string) || null,
          municipalServiceCode: (l.municipalServiceCode as string) || null,
        })),
        travelFee: travel,
      });

      const competence = body.competence || new Date().toISOString().slice(0, 7);
      const createdDocIds: string[] = [];

      // 1. Rascunho exclusivo de SERVIÇO (mão de obra + deslocamento)
      if (Number(plan.totalLabor) > 0) {
        const laborItemsPayload = labor.map((l) => ({
          itemType: 'SERVICE' as const,
          description: String(l.description),
          quantity: Number(l.quantity || 1),
          unitPrice: Number(l.unitPrice || 0),
          lc116Code: (l.lc116Code as string) || '14.01',
          municipalServiceCode: (l.municipalServiceCode as string) || '07498',
        }));
        if (travel > 0) {
          laborItemsPayload.push({
            itemType: 'SERVICE' as const,
            description: 'Deslocamento técnico',
            quantity: 1,
            unitPrice: travel,
            lc116Code: '14.01',
            municipalServiceCode: '07498',
          });
        }
        const nfseDraft = await createFiscalDraft(ctx.tenant, {
          issuerId: String(orderInfo.issuer.id),
          model: 'NFSE',
          idempotencyKey: `os_${orderInfo.order.id}_nfse`,
          competence,
          recipientContactId: String(orderInfo.order.contact_id),
          publicDescription: `Serviços referentes à ${orderInfo.order.order_number} (mão de obra e deslocamento — peças faturadas separadamente sem duplicidade)`,
          sourceServiceOrderId: String(orderInfo.order.id),
          items: laborItemsPayload,
        });
        createdDocIds.push(nfseDraft.id);
      }

      // 2. Rascunho exclusivo de PEÇAS/MERCADORIAS (NF-e 55 para PJ ou NFC-e 65 para PF)
      if (Number(plan.totalParts) > 0) {
        const goodsModel = orderInfo.order.recipient_person_type === 'PJ' ? 'NFE_55' : 'NFCE_65';
        const goodsDraft = await createFiscalDraft(ctx.tenant, {
          issuerId: String(orderInfo.issuer.id),
          model: goodsModel,
          idempotencyKey: `os_${orderInfo.order.id}_${goodsModel.toLowerCase()}`,
          competence,
          recipientContactId: String(orderInfo.order.contact_id),
          operationNature: 'Venda de peças aplicadas em manutenção',
          publicDescription: `Peças referentes à ${orderInfo.order.order_number} (mão de obra faturada em NFS-e separada)`,
          sourceServiceOrderId: String(orderInfo.order.id),
          items: parts.map((p) => ({
            itemType: 'PRODUCT' as const,
            description: String(p.description),
            quantity: Number(p.quantity || 1),
            unitPrice: Number(p.unitPrice || 0),
            ncm: (p.ncm as string) || '84143011',
            cfop: (p.cfop as string) || '5102',
            cstCsosn: (p.cstCsosn as string) || '102',
          })),
        });
        createdDocIds.push(goodsDraft.id);
      }

      await withOrgContext(ctx.tenant, async (db) => {
        await db.query(
          `UPDATE service_orders SET status = 'invoiced', mixed_operation_plan = $2, linked_fiscal_doc_ids = $3, updated_at = NOW()
           WHERE id = $1`,
          [orderInfo.order.id, JSON.stringify(plan), JSON.stringify(createdDocIds)],
        );
      });

      return NextResponse.json({
        ok: true,
        plan,
        createdDocIds,
      });
    }

    // Criar nova Ordem de Serviço técnica
    const parts = Array.isArray(body.partsItems) ? body.partsItems : [];
    const labor = Array.isArray(body.laborItems) ? body.laborItems : [];
    const travelFee = new Decimal(body.travelFee || 0);
    const totalParts = parts.reduce(
      (acc: Decimal, p: { quantity: number; unitPrice: number }) =>
        acc.plus(new Decimal(p.quantity || 1).mul(p.unitPrice || 0)),
      new Decimal(0),
    );
    const totalLabor = labor
      .reduce(
        (acc: Decimal, l: { quantity: number; unitPrice: number }) =>
          acc.plus(new Decimal(l.quantity || 1).mul(l.unitPrice || 0)),
        new Decimal(0),
      )
      .plus(travelFee);
    const totalAmount = totalParts.plus(totalLabor);

    const created = await withOrgContext(ctx.tenant, async (db) => {
      const id = newId('os');
      const orderNumber = body.orderNumber || `OS-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
      await db.query(
        `INSERT INTO service_orders (
          id, org_id, issuer_id, contact_id, deal_id, order_number, status, scheduled_for,
          equipment_info, warranty_days, parts_items, labor_items, travel_fee,
          total_parts, total_labor, total_amount, internal_notes
        ) VALUES ($1,$2,$3,$4,$5,$6,'open',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          id,
          ctx.org.id,
          body.issuerId || null,
          body.contactId,
          body.dealId || null,
          orderNumber,
          body.scheduledFor || null,
          body.equipmentInfo || null,
          Number(body.warrantyDays ?? 90),
          JSON.stringify(parts),
          JSON.stringify(labor),
          travelFee.toFixed(2),
          totalParts.toFixed(2),
          totalLabor.toFixed(2),
          totalAmount.toFixed(2),
          body.internalNotes || null,
        ],
      );
      return { id, orderNumber, totalAmount: totalAmount.toFixed(2) };
    });

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
