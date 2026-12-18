import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { isValidCpfOrCnpj, normalizeDocument } from '@/modules/validators/br';
import { newId } from '@/lib/security/crypto';

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireSession('crm:read');
    const url = new URL(req.url);
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const roleFilter = url.searchParams.get('role') || '';
    const includeArchived = url.searchParams.get('archived') === 'true';

    const data = await withOrgContext(ctx.tenant, async (db) => {
      const contactsRes = await db.query<Record<string, unknown>>(
        `SELECT * FROM contacts
         WHERE ($1::boolean = TRUE OR archived_at IS NULL)
         ORDER BY created_at DESC LIMIT 200`,
        [includeArchived],
      );
      const relsRes = await db.query<Record<string, unknown>>('SELECT * FROM contact_relationships');
      const tasksRes = await db.query<Record<string, unknown>>('SELECT * FROM crm_tasks ORDER BY due_date ASC NULLS LAST LIMIT 100');

      const filtered = contactsRes.rows.filter((c) => {
        if (q) {
          const hay = `${c.name} ${c.trade_name ?? ''} ${c.document ?? ''} ${c.email ?? ''} ${c.city_name ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (roleFilter) {
          const roles = Array.isArray(c.roles) ? c.roles : [];
          if (!roles.includes(roleFilter)) return false;
        }
        return true;
      });

      return { contacts: filtered, relationships: relsRes.rows, tasks: tasksRes.rows };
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

    if (body.action === 'create_task') {
      const taskId = await withOrgContext(ctx.tenant, async (db) => {
        const tid = newId('tsk');
        await db.query(
          `INSERT INTO crm_tasks (id, org_id, contact_id, title, due_date, notes, assigned_to)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [tid, ctx.org.id, body.contactId || null, body.title, body.dueDate || null, body.notes || null, ctx.user.id],
        );
        return tid;
      });
      return NextResponse.json({ ok: true, id: taskId }, { status: 201 });
    }

    if (body.action === 'archive' && body.id) {
      await withOrgContext(ctx.tenant, async (db) => {
        await db.query('UPDATE contacts SET archived_at = NOW() WHERE id = $1', [body.id]);
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'link_relationship') {
      const relId = await withOrgContext(ctx.tenant, async (db) => {
        const rid = newId('rel');
        await db.query(
          `INSERT INTO contact_relationships (id, org_id, source_contact_id, target_contact_id, relation_type)
           VALUES ($1,$2,$3,$4,$5)`,
          [rid, ctx.org.id, body.sourceContactId, body.targetContactId, body.relationType],
        );
        return rid;
      });
      return NextResponse.json({ ok: true, id: relId }, { status: 201 });
    }

    if (!body.name || String(body.name).trim().length < 2) {
      return NextResponse.json({ error: 'Informe o nome ou razão social.' }, { status: 400 });
    }

    let personType: 'PF' | 'PJ' = body.personType === 'PJ' ? 'PJ' : 'PF';
    let docClean: string | null = null;

    if (body.document && String(body.document).trim() !== '') {
      const check = isValidCpfOrCnpj(String(body.document));
      if (!check.valid || !check.type) {
        return NextResponse.json(
          { error: 'CPF ou CNPJ inválido. Aceitamos CPF numérico e CNPJ numérico ou alfanumérico vigente.' },
          { status: 400 },
        );
      }
      personType = check.type;
      docClean = check.normalized;
    }

    const created = await withOrgContext(ctx.tenant, async (db) => {
      if (docClean) {
        const dup = await db.query<{ id: string; name: string }>(
          'SELECT id, name FROM contacts WHERE document_clean = $1 AND archived_at IS NULL',
          [docClean],
        );
        if (dup.rows.length > 0) {
          throw new Error(`Já existe um cadastro ativo com este CPF/CNPJ nesta organização (${dup.rows[0].name}).`);
        }
      }

      const id = newId('cnt');
      const roles = Array.isArray(body.roles) && body.roles.length > 0 ? body.roles : ['cliente'];
      const tags = Array.isArray(body.tags) ? body.tags : [];

      await db.query(
        `INSERT INTO contacts (
          id, org_id, person_type, roles, name, trade_name, document, document_clean,
          email, phone, municipal_registration, state_registration, zip_code, address_line,
          city_name, city_ibge, state_uf, tags, origin, internal_notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
        [
          id,
          ctx.org.id,
          personType,
          JSON.stringify(roles),
          String(body.name).trim(),
          body.tradeName || null,
          body.document ? String(body.document).trim() : null,
          docClean,
          body.email || null,
          body.phone || null,
          body.municipalRegistration || null,
          body.stateRegistration || null,
          body.zipCode || null,
          body.addressLine || null,
          body.cityName || null,
          body.cityIbge || null,
          body.stateUf ? String(body.stateUf).toUpperCase() : null,
          JSON.stringify(tags),
          body.origin || 'Cadastro direto',
          body.internalNotes || null,
        ],
      );
      return { id, personType, documentClean: docClean };
    });

    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
