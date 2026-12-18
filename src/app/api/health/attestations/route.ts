import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { createClinicalAttestation } from '@/modules/health/service';

export async function GET() {
  try {
    const ctx = await requireSession('clinical:read');
    const items = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT att.*, p.full_name AS professional_name, p.council, p.council_uf, p.council_number,
                c.name AS patient_name
         FROM clinical_attestations att
         JOIN health_professionals p ON p.id = att.professional_id
         JOIN contacts c ON c.id = att.patient_contact_id
         ORDER BY att.created_at DESC`,
      );
      return res.rows;
    });
    return NextResponse.json({
      attestations: items,
      connectors: {
        atestaCfmEnabled: process.env.ENABLE_ATESTA_CFM_CONNECTOR === 'true',
        cfoExternalEnabled: process.env.ENABLE_CFO_EXTERNAL_CONNECTOR === 'true',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('clinical:attest');
    const body = await req.json();

    const created = await createClinicalAttestation(ctx.tenant, {
      appointmentId: body.appointmentId,
      professionalId: body.professionalId,
      patientContactId: body.patientContactId,
      docKind: body.docKind || 'ATESTADO_ODONTOLOGICO',
      issueDate: body.issueDate || new Date().toISOString().slice(0, 10),
      periodText: body.periodText || 'Período da manhã',
      purpose: body.purpose || 'Justificativa de comparecimento/repouso',
      leaveDays: Number(body.leaveDays || 0),
      includeCid: Boolean(body.includeCid),
      cidCode: body.cidCode || null,
      cidLegalBasis: body.cidLegalBasis || null,
      externalChannelRef: body.externalChannelRef || null,
    });

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
