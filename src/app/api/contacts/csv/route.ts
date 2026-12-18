import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { contactsToCsv, previewContactsCsv } from '@/modules/crm/csv';
import { newId } from '@/lib/security/crypto';

export async function GET() {
  try {
    const ctx = await requireSession('crm:export');
    const csv = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<{
        name: string;
        person_type: string;
        document: string | null;
        email: string | null;
        phone: string | null;
        city_name: string | null;
        state_uf: string | null;
      }>(
        'SELECT name, person_type, document, email, phone, city_name, state_uf FROM contacts WHERE archived_at IS NULL ORDER BY name ASC',
      );
      return contactsToCsv(res.rows);
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="contatos-emissorbr.csv"',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireSession('crm:write');
    const body = await req.json();
    const csvText = String(body.csvText || '');
    const commit = Boolean(body.commit);

    const result = await withOrgContext(ctx.tenant, async (db) => {
      const existingRes = await db.query<{ document_clean: string }>(
        'SELECT document_clean FROM contacts WHERE document_clean IS NOT NULL AND archived_at IS NULL',
      );
      const existingSet = new Set(existingRes.rows.map((r) => r.document_clean));
      const preview = previewContactsCsv(csvText, existingSet);

      let importedCount = 0;
      if (commit) {
        for (const row of preview.rows) {
          if (row.errors.length > 0) continue;
          await db.query(
            `INSERT INTO contacts (id, org_id, person_type, roles, name, document, document_clean, email, phone, city_name, state_uf, origin)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'Importação CSV')`,
            [
              newId('cnt'),
              ctx.org.id,
              row.personType,
              JSON.stringify(row.roles),
              row.name,
              row.document || null,
              row.documentClean || null,
              row.email || null,
              row.phone || null,
              row.cityName || null,
              row.stateUf || null,
            ],
          );
          importedCount++;
        }
      }
      return { ...preview, importedCount };
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
