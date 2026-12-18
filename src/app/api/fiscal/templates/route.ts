import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';
import { createFiscalDraft } from '@/modules/fiscal/engine';

export async function GET() {
  try {
    const ctx = await requireSession('fiscal:read');
    const templates = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        'SELECT * FROM fiscal_templates ORDER BY is_favorite DESC, created_at DESC',
      );
      return res.rows;
    });
    return NextResponse.json({ templates });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('fiscal:emit');
    const body = await req.json();

    // Gerar rascunho de nova competência a partir de modelo recorrente (sem duplicar na mesma competência!)
    if (body.action === 'generate_for_competence' && body.templateId) {
      const competence = body.competence || new Date().toISOString().slice(0, 7);
      const tpl = await withOrgContext(ctx.tenant, async (db) => {
        const res = await db.query<Record<string, unknown>>(
          'SELECT * FROM fiscal_templates WHERE id = $1',
          [body.templateId],
        );
        if (res.rows.length === 0) throw new Error('Modelo favorito não encontrado.');
        return res.rows[0];
      });

      const payload = (tpl.payload_json || {}) as Record<string, unknown>;
      const draft = await createFiscalDraft(ctx.tenant, {
        issuerId: String(tpl.issuer_id),
        model: String(tpl.model) as 'NFSE' | 'NFE_55' | 'NFCE_65',
        idempotencyKey: `tpl_${tpl.id}_${competence}`,
        competence,
        recipientContactId: (payload.recipientContactId as string) || null,
        publicDescription: String(payload.publicDescription || tpl.name),
        items: [
          {
            itemType: tpl.model === 'NFSE' ? 'SERVICE' : 'PRODUCT',
            description: String(payload.publicDescription || tpl.name),
            quantity: 1,
            unitPrice: Number(body.overrideAmount ?? payload.grossAmount ?? 0),
            lc116Code: (payload.lc116Code as string) || '14.01',
            municipalServiceCode: (payload.municipalServiceCode as string) || '07498',
          },
        ],
      });

      await withOrgContext(ctx.tenant, async (db) => {
        await db.query('UPDATE fiscal_templates SET last_generated_competence = $2 WHERE id = $1', [
          tpl.id,
          competence,
        ]);
      });

      return NextResponse.json({
        ok: true,
        ...draft,
        reviewNotice: 'Rascunho gerado para a nova competência com revalidação pendente antes da transmissão.',
      });
    }

    const id = await withOrgContext(ctx.tenant, async (db) => {
      const tid = newId('tpl');
      await db.query(
        `INSERT INTO fiscal_templates (id, org_id, issuer_id, name, model, is_favorite, recurrence_day, requires_review, payload_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8)`,
        [
          tid,
          ctx.org.id,
          body.issuerId,
          body.name,
          body.model || 'NFSE',
          body.isFavorite !== false,
          body.recurrenceDay ? Number(body.recurrenceDay) : null,
          JSON.stringify(body.payload || {}),
        ],
      );
      return tid;
    });

    return NextResponse.json({ ok: true, id }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
