import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { generateServiceOrderPdf } from '@/lib/pdf/generator';

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession('crm:read');
    const { id } = await context.params;

    const order = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT o.*, c.name AS contact_name
         FROM service_orders o
         JOIN contacts c ON c.id = o.contact_id
         WHERE o.id = $1`,
        [id],
      );
      if (res.rows.length === 0) throw new Error('Ordem de serviço não encontrada.');
      return res.rows[0];
    });

    const pdf = await generateServiceOrderPdf({
      orderNumber: String(order.order_number),
      status: String(order.status),
      contactName: String(order.contact_name),
      equipmentInfo: (order.equipment_info as string | null) ?? null,
      warrantyDays: Number(order.warranty_days || 90),
      totalParts: String(order.total_parts || 0),
      totalLabor: String(order.total_labor || 0),
      travelFee: String(order.travel_fee || 0),
      totalAmount: String(order.total_amount || 0),
      partsItems: (order.parts_items as Array<{ description: string; quantity: number; unitPrice: number }>) || [],
      laborItems: (order.labor_items as Array<{ description: string; quantity: number; unitPrice: number }>) || [],
    });

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${String(order.order_number).toLowerCase()}.pdf"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
