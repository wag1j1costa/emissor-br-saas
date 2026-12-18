import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession('health:schedule');
    if (!ctx.org.healthModuleEnabled) {
      return NextResponse.json({ error: 'Módulo Saúde não está habilitado para esta organização.' }, { status: 403 });
    }

    const data = await withOrgContext(ctx.tenant, async (db) => {
      const profs = await db.query<Record<string, unknown>>(
        'SELECT * FROM health_professionals ORDER BY full_name ASC',
      );
      const appts = await db.query<Record<string, unknown>>(
        `SELECT a.id, a.professional_id, a.patient_contact_id, a.payer_contact_id,
                a.scheduled_at, a.duration_minutes, a.status, a.billing_mode,
                a.total_amount, a.installments_count,
                CASE WHEN $1::boolean THEN a.private_clinical_summary ELSE NULL END AS private_clinical_summary,
                p.full_name AS professional_name, p.council, p.council_uf, p.council_number,
                pat.name AS patient_name, pay.name AS payer_name
         FROM health_appointments a
         JOIN health_professionals p ON p.id = a.professional_id
         JOIN contacts pat ON pat.id = a.patient_contact_id
         LEFT JOIN contacts pay ON pay.id = a.payer_contact_id
         ORDER BY a.scheduled_at DESC LIMIT 100`,
        [ctx.tenant.hasClinicalAccess],
      );
      return {
        professionals: profs.rows,
        appointments: appts.rows,
        hasClinicalAccess: ctx.tenant.hasClinicalAccess,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('health:schedule');
    if (!ctx.org.healthModuleEnabled) {
      return NextResponse.json({ error: 'Módulo Saúde não habilitado.' }, { status: 403 });
    }
    const body = await req.json();

    if (body.kind === 'professional') {
      const id = await withOrgContext(ctx.tenant, async (db) => {
        const pid = newId('prof');
        await db.query(
          `INSERT INTO health_professionals (
            id, org_id, user_id, issuer_id, practice_mode, full_name, cpf,
            council, council_uf, council_number, specialty, rqe, verification_status,
            personal_icp_cert_subject
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'unverified_typed',$13)`,
          [
            pid,
            ctx.org.id,
            body.userId || ctx.user.id,
            body.issuerId || null,
            body.practiceMode || 'PF',
            body.fullName,
            body.cpf,
            body.council === 'CRM' ? 'CRM' : 'CRO',
            String(body.councilUf || 'SP').toUpperCase(),
            String(body.councilNumber),
            body.specialty || null,
            body.rqe || null,
            body.personalIcpCertSubject || null,
          ],
        );
        return pid;
      });
      return NextResponse.json(
        {
          ok: true,
          id,
          verificationNotice:
            'Registro salvo como "Digitado — não verificado". Um número digitado não comprova habilitação no conselho (CRM/CRO).',
        },
        { status: 201 },
      );
    }

    if (body.kind === 'appointment') {
      const id = await withOrgContext(ctx.tenant, async (db) => {
        const aid = newId('appt');
        await db.query(
          `INSERT INTO health_appointments (
            id, org_id, professional_id, patient_contact_id, payer_contact_id,
            scheduled_at, duration_minutes, status, billing_mode, total_amount,
            installments_count, private_clinical_summary
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [
            aid,
            ctx.org.id,
            body.professionalId,
            body.patientContactId,
            body.payerContactId || body.patientContactId,
            body.scheduledAt || new Date().toISOString(),
            Number(body.durationMinutes || 40),
            body.status || 'scheduled',
            body.billingMode || 'PF_RECEITA_SAUDE',
            Number(body.totalAmount || 0),
            Number(body.installmentsCount || 1),
            ctx.tenant.hasClinicalAccess ? body.privateClinicalSummary || null : null,
          ],
        );
        return aid;
      });
      return NextResponse.json({ ok: true, id }, { status: 201 });
    }

    if (body.kind === 'update_appointment_status' && body.id) {
      await withOrgContext(ctx.tenant, async (db) => {
        await db.query('UPDATE health_appointments SET status = $2, updated_at = NOW() WHERE id = $1', [
          body.id,
          body.status,
        ]);
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Tipo de operação inválido.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
