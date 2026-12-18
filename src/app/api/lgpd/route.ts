import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession('lgpd:manage');
    const data = await withOrgContext(ctx.tenant, async (db) => {
      const records = await db.query<Record<string, unknown>>('SELECT * FROM lgpd_processing_records ORDER BY created_at ASC');
      const consents = await db.query<Record<string, unknown>>(
        `SELECT lc.*, c.name AS contact_name FROM lgpd_consents lc
         LEFT JOIN contacts c ON c.id = lc.contact_id
         ORDER BY lc.recorded_at DESC LIMIT 50`,
      );
      const requests = await db.query<Record<string, unknown>>(
        `SELECT r.*, c.name AS contact_name FROM lgpd_subject_requests r
         LEFT JOIN contacts c ON c.id = r.contact_id
         ORDER BY r.created_at DESC LIMIT 50`,
      );
      return { processingRecords: records.rows, consents: consents.rows, subjectRequests: requests.rows };
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('lgpd:manage');
    const body = await req.json();

    if (body.kind === 'consent') {
      const id = await withOrgContext(ctx.tenant, async (db) => {
        const cid = newId('cons');
        await db.query(
          `INSERT INTO lgpd_consents (id, org_id, contact_id, purpose, granted, channel)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [cid, ctx.org.id, body.contactId || null, body.purpose, Boolean(body.granted), body.channel || 'portal'],
        );
        return cid;
      });
      return NextResponse.json({ ok: true, id }, { status: 201 });
    }

    if (body.kind === 'subject_request') {
      const result = await withOrgContext(ctx.tenant, async (db) => {
        let status = 'open';
        let legalRetentionNote: string | null = null;

        // Bloqueio automático de descarte quando há obrigação legal de guarda (fiscal 5 anos / clínico 20 anos)
        if (body.requestType === 'ELIMINACAO' && body.contactId) {
          const fiscalCount = await db.query<{ cnt: string }>(
            'SELECT COUNT(*)::text AS cnt FROM fiscal_documents WHERE recipient_contact_id = $1 OR payer_contact_id = $1',
            [body.contactId],
          );
          const healthCount = await db.query<{ cnt: string }>(
            'SELECT COUNT(*)::text AS cnt FROM health_appointments WHERE patient_contact_id = $1',
            [body.contactId],
          );
          const hasFiscal = Number(fiscalCount.rows[0]?.cnt || 0) > 0;
          const hasHealth = Number(healthCount.rows[0]?.cnt || 0) > 0;
          if (hasFiscal || hasHealth) {
            status = 'blocked_legal_retention';
            legalRetentionNote = [
              hasFiscal ? 'Documentos fiscais vinculados: guarda obrigatória mínima de 5 anos (CTN / Art. 16, I, LGPD).' : '',
              hasHealth ? 'Registros assistenciais vinculados: guarda obrigatória mínima de 20 anos (Lei 13.787/2018 / Art. 16, I, LGPD).' : '',
            ]
              .filter(Boolean)
              .join(' ');
          }
        }

        const rid = newId('dsr');
        await db.query(
          `INSERT INTO lgpd_subject_requests (id, org_id, contact_id, request_type, status, legal_retention_note)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [rid, ctx.org.id, body.contactId || null, body.requestType, status, legalRetentionNote],
        );
        return { id: rid, status, legalRetentionNote };
      });
      return NextResponse.json({ ok: true, ...result }, { status: 201 });
    }

    return NextResponse.json({ error: 'Tipo de solicitação LGPD inválido.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
