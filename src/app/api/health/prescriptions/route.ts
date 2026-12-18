import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { createClinicalPrescription } from '@/modules/health/service';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    // EXIGE permissão clínica explícita — bloqueia atendente, contador e proprietário sem perfil clínico!
    const ctx = await requireSession('clinical:read');
    const items = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT rx.*, p.full_name AS professional_name, p.council, p.council_uf, p.council_number,
                c.name AS patient_name
         FROM clinical_prescriptions rx
         JOIN health_professionals p ON p.id = rx.professional_id
         JOIN contacts c ON c.id = rx.patient_contact_id
         ORDER BY rx.created_at DESC`,
      );
      if (res.rows.length > 0) {
        await db.query(
          `INSERT INTO clinical_access_logs (id, org_id, user_id, resource_type, resource_id, action, details)
           VALUES ($1,$2,$3,'prescription','list','VIEW',$4)`,
          [newId('clog'), ctx.org.id, ctx.user.id, `Count=${res.rows.length}`],
        );
      }
      return res.rows;
    });
    return NextResponse.json({ prescriptions: items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('clinical:prescribe');
    const body = await req.json();

    if (body.action === 'revoke' && body.id) {
      await withOrgContext(ctx.tenant, async (db) => {
        await db.query(
          "UPDATE clinical_prescriptions SET status = 'revoked', revoked_at = NOW(), revoke_reason = $2 WHERE id = $1",
          [body.id, body.reason || 'Revogada pelo profissional prescritor'],
        );
        await db.query(
          `INSERT INTO clinical_access_logs (id, org_id, user_id, resource_type, resource_id, action, details)
           VALUES ($1,$2,$3,'prescription',$4,'REVOKE',$5)`,
          [newId('clog'), ctx.org.id, ctx.user.id, body.id, body.reason || 'Revogada'],
        );
      });
      return NextResponse.json({ ok: true });
    }

    const created = await createClinicalPrescription(ctx.tenant, {
      appointmentId: body.appointmentId,
      professionalId: body.professionalId,
      patientContactId: body.patientContactId,
      modality: body.modality || 'SIMPLES',
      environment: body.environment || 'demo',
      contentItems: body.contentItems || [],
      signNow: Boolean(body.signNow),
    });

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
