import { ensureMigrated, withSystemContext } from '@/lib/db';
import type { ReferenceKind, ReferenceOption } from '@/modules/references/types';
export type { ReferenceKind, ReferenceOption };
import {
  REF_CFOP,
  REF_CNAE,
  REF_LC116_SERVICES,
  REF_MEDICATIONS,
  REF_MUNICIPALITIES,
  REF_MUNICIPAL_SERVICES,
  REF_NCM,
  REF_TAX_CODES,
} from '@/modules/references/seed-data';
import {
  loadBundledAnvisaMedications,
  upsertMedicationsBatch,
} from '@/modules/references/anvisa-importer';

let referenceSeedPromise: Promise<void> | null = null;

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Popula as tabelas de referência fiscal no PostgreSQL de forma idempotente (executa 1x por banco).
 * Seguro em produção: contém apenas códigos tributários oficiais públicos (zero dados de clientes/demo).
 */
export async function ensureReferenceCatalogsSeeded(): Promise<void> {
  if (referenceSeedPromise) return referenceSeedPromise;

  referenceSeedPromise = (async () => {
    await ensureMigrated();
    await withSystemContext(async (db) => {
      const check = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM ref_lc116_services');
      const medCheck = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM ref_medications');
      const anvisaSnapshot = loadBundledAnvisaMedications();
      const expectedMedsMin = anvisaSnapshot.length > 0 ? anvisaSnapshot.length : REF_MEDICATIONS.length;
      if (
        Number(check.rows[0]?.cnt || 0) >= REF_LC116_SERVICES.length &&
        Number(medCheck.rows[0]?.cnt || 0) >= expectedMedsMin
      ) {
        return;
      }

      for (const m of REF_MUNICIPALITIES) {
        await db.query(
          `INSERT INTO ref_municipalities (ibge_code, name, state_uf, nfse_nacional_enabled, search_text)
           VALUES ($1,$2,$3,TRUE,$4) ON CONFLICT (ibge_code) DO NOTHING`,
          [m.ibge, m.name, m.uf, norm(`${m.ibge} ${m.name} ${m.uf}`)],
        );
      }

      for (const c of REF_CNAE) {
        await db.query(
          `INSERT INTO ref_cnae (code, description, activity_group, mei_allowed, simples_anexo, subject_to_fator_r, notes, search_text)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (code) DO NOTHING`,
          [
            c.code,
            c.description,
            c.group,
            c.mei,
            c.anexo,
            c.fatorR,
            c.notes,
            norm(`${c.code} ${c.code.replace(/\D/g, '')} ${c.description} ${c.group} ${c.notes}`),
          ],
        );
      }

      for (const s of REF_LC116_SERVICES) {
        await db.query(
          `INSERT INTO ref_lc116_services (code, c_trib_nac, item_group, description, retention_possible, search_text)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (code) DO NOTHING`,
          [s.code, s.cTribNac, s.group, s.desc, s.ret, norm(`${s.code} ${s.cTribNac} ${s.group} ${s.desc}`)],
        );
      }

      for (const ms of REF_MUNICIPAL_SERVICES) {
        const id = `ms_${ms.ibge}_${ms.code}`;
        await db.query(
          `INSERT INTO ref_municipal_services (id, city_ibge, city_name, state_uf, municipal_code, lc116_code, description, default_iss_rate, search_text)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (city_ibge, municipal_code) DO NOTHING`,
          [
            id,
            ms.ibge,
            ms.city,
            ms.uf,
            ms.code,
            ms.lc116,
            ms.desc,
            ms.iss,
            norm(`${ms.code} ${ms.lc116} ${ms.city} ${ms.uf} ${ms.desc}`),
          ],
        );
      }

      for (const cf of REF_CFOP) {
        await db.query(
          `INSERT INTO ref_cfop (code, direction, scope, description, operation_kind, search_text)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (code) DO NOTHING`,
          [cf.code, cf.dir, cf.scope, cf.desc, cf.kind, norm(`${cf.code} ${cf.dir} ${cf.scope} ${cf.kind} ${cf.desc}`)],
        );
      }

      for (const tc of REF_TAX_CODES) {
        const id = `tc_${tc.family}_${tc.code}`;
        await db.query(
          `INSERT INTO ref_tax_codes (id, tax_family, code, description, regime_scope, extra_code, search_text)
           VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (tax_family, code) DO NOTHING`,
          [
            id,
            tc.family,
            tc.code,
            tc.desc,
            tc.scope,
            ('extra' in tc ? tc.extra : null) ?? null,
            norm(`${tc.family} ${tc.code} ${tc.scope} ${tc.desc}`),
          ],
        );
      }

      for (const n of REF_NCM) {
        await db.query(
          `INSERT INTO ref_ncm (code, description, category, cest, default_cfop, search_text)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (code) DO NOTHING`,
          [n.code, n.desc, n.cat, n.cest, n.cfop, norm(`${n.code} ${n.cat} ${n.desc} ${n.cest ?? ''}`)],
        );
      }

      if (anvisaSnapshot.length > 0) {
        await upsertMedicationsBatch(db, anvisaSnapshot, 'Anvisa CMED (dados.anvisa.gov.br)');
      } else {
        for (const med of REF_MEDICATIONS) {
          await db.query(
            `INSERT INTO ref_medications (id, dcb_name, presentation, therapeutic_class, regulatory_modality, search_text)
             VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
            [med.id, med.dcb, med.pres, med.cls, med.mod, norm(`${med.dcb} ${med.pres} ${med.cls} ${med.mod}`)],
          );
        }
      }
    });
  })().catch((err) => {
    referenceSeedPromise = null;
    throw err;
  });

  return referenceSeedPromise;
}

export function resetReferenceSeedCache() {
  referenceSeedPromise = null;
}

export async function searchReferenceCatalog(params: {
  kind: ReferenceKind;
  q?: string;
  cityIbge?: string;
  limit?: number;
}): Promise<ReferenceOption[]> {
  await ensureReferenceCatalogsSeeded();
  const qNorm = norm((params.q || '').trim());
  const like = `%${qNorm}%`;
  const limit = Math.min(50, Math.max(5, params.limit || 25));

  return withSystemContext(async (db) => {
    switch (params.kind) {
      case 'lc116': {
        const res = await db.query<{ code: string; c_trib_nac: string; item_group: string; description: string; retention_possible: boolean }>(
          `SELECT code, c_trib_nac, item_group, description, retention_possible
           FROM ref_lc116_services
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY code ASC LIMIT $3`,
          [qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.code,
          label: `${r.code} — ${r.description}`,
          sublabel: `${r.item_group} • cTribNac: ${r.c_trib_nac}${r.retention_possible ? ' • Permite retenção ISS' : ''}`,
          meta: { cTribNac: r.c_trib_nac, retentionPossible: r.retention_possible },
        }));
      }

      case 'municipal_service': {
        const city = (params.cityIbge || '').trim();
        const res = await db.query<{
          municipal_code: string;
          city_ibge: string;
          city_name: string;
          state_uf: string;
          lc116_code: string;
          description: string;
          default_iss_rate: string;
        }>(
          `SELECT municipal_code, city_ibge, city_name, state_uf, lc116_code, description, default_iss_rate
           FROM ref_municipal_services
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY CASE WHEN city_ibge = $3 THEN 0 WHEN city_ibge = '0000000' THEN 1 ELSE 2 END, municipal_code ASC
           LIMIT $4`,
          [qNorm, like, city, limit],
        );
        return res.rows.map((r) => ({
          value: r.municipal_code,
          label: `${r.municipal_code} — ${r.description}`,
          sublabel: `${r.city_name}/${r.state_uf} • LC 116: ${r.lc116_code} • ISS ref.: ${Number(r.default_iss_rate).toFixed(2)}%`,
          meta: { lc116Code: r.lc116_code, cityIbge: r.city_ibge, defaultIssRate: Number(r.default_iss_rate) },
        }));
      }

      case 'cfop': {
        const res = await db.query<{ code: string; direction: string; scope: string; operation_kind: string; description: string }>(
          `SELECT code, direction, scope, operation_kind, description
           FROM ref_cfop
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY CASE WHEN code IN ('5102','5101','5405','6102','6108') THEN 0 ELSE 1 END, code ASC
           LIMIT $3`,
          [qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.code,
          label: `${r.code} — ${r.description}`,
          sublabel: `${r.direction} • ${r.scope} • ${r.operation_kind}`,
          meta: { direction: r.direction, scope: r.scope, operationKind: r.operation_kind },
        }));
      }

      case 'cst_csosn': {
        const res = await db.query<{ tax_family: string; code: string; regime_scope: string; description: string }>(
          `SELECT tax_family, code, regime_scope, description
           FROM ref_tax_codes
           WHERE tax_family IN ('CSOSN', 'CST_ICMS') AND ($1 = '' OR search_text LIKE $2)
           ORDER BY CASE WHEN tax_family = 'CSOSN' THEN 0 ELSE 1 END, code ASC
           LIMIT $3`,
          [qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.code,
          label: `${r.code} (${r.tax_family === 'CSOSN' ? 'CSOSN Simples/MEI' : 'CST ICMS Normal'}) — ${r.description}`,
          sublabel: r.regime_scope,
          meta: { family: r.tax_family, regimeScope: r.regime_scope },
        }));
      }

      case 'pis_cofins':
      case 'ipi':
      case 'ibs_cbs': {
        const family =
          params.kind === 'pis_cofins' ? 'CST_PIS_COFINS' : params.kind === 'ipi' ? 'CST_IPI' : 'IBS_CBS';
        const res = await db.query<{ code: string; description: string; regime_scope: string; extra_code: string | null }>(
          `SELECT code, description, regime_scope, extra_code
           FROM ref_tax_codes
           WHERE tax_family = $1 AND ($2 = '' OR search_text LIKE $3)
           ORDER BY code ASC LIMIT $4`,
          [family, qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.code,
          label: `${r.code}${r.extra_code ? ` / ${r.extra_code}` : ''} — ${r.description}`,
          sublabel: r.regime_scope,
          meta: { cClassTrib: r.extra_code },
        }));
      }

      case 'ncm': {
        const res = await db.query<{ code: string; description: string; category: string; cest: string | null; default_cfop: string | null }>(
          `SELECT code, description, category, cest, default_cfop
           FROM ref_ncm
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY category ASC, code ASC LIMIT $3`,
          [qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.code,
          label: `${r.code} — ${r.description}`,
          sublabel: `${r.category}${r.cest ? ` • CEST: ${r.cest}` : ''} • CFOP sugerido: ${r.default_cfop || '5102'}`,
          meta: { cest: r.cest, defaultCfop: r.default_cfop, category: r.category },
        }));
      }

      case 'cnae': {
        const res = await db.query<{
          code: string;
          description: string;
          activity_group: string;
          mei_allowed: boolean;
          simples_anexo: string | null;
          subject_to_fator_r: boolean;
          notes: string | null;
        }>(
          `SELECT code, description, activity_group, mei_allowed, simples_anexo, subject_to_fator_r, notes
           FROM ref_cnae
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY code ASC LIMIT $3`,
          [qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.code,
          label: `${r.code} — ${r.description}`,
          sublabel: `${r.mei_allowed ? 'MEI permitido' : 'Vedado ao MEI'} • Simples Anexo ${r.simples_anexo || '—'}${r.subject_to_fator_r ? ' (Fator R)' : ''}`,
          meta: {
            meiAllowed: r.mei_allowed,
            activityGroup: r.activity_group,
            simplesAnexo: r.simples_anexo,
            subjectToFatorR: r.subject_to_fator_r,
            notes: r.notes,
          },
        }));
      }

      case 'municipality': {
        const res = await db.query<{ ibge_code: string; name: string; state_uf: string }>(
          `SELECT ibge_code, name, state_uf
           FROM ref_municipalities
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY name ASC LIMIT $3`,
          [qNorm, like, limit],
        );
        return res.rows.map((r) => ({
          value: r.ibge_code,
          label: `${r.name} / ${r.state_uf} (IBGE ${r.ibge_code})`,
          sublabel: `UF: ${r.state_uf} • NFS-e Padrão Nacional habilitada`,
          meta: { cityName: r.name, stateUf: r.state_uf, cityIbge: r.ibge_code },
        }));
      }

      case 'medication': {
        const prefixLike = `${qNorm}%`;
        const res = await db.query<{
          id: string;
          dcb_name: string;
          presentation: string;
          therapeutic_class: string;
          regulatory_modality: string;
          brand_aliases: string;
          tarja: string;
        }>(
          `SELECT id, dcb_name, presentation, therapeutic_class, regulatory_modality, brand_aliases, tarja
           FROM ref_medications
           WHERE ($1 = '' OR search_text LIKE $2)
           ORDER BY
             CASE
               WHEN $1 = '' THEN 0
               WHEN LOWER(dcb_name) LIKE $3 THEN 0
               WHEN search_text LIKE $3 THEN 1
               WHEN LOWER(brand_aliases) LIKE $2 THEN 2
               ELSE 3
             END,
             LENGTH(dcb_name) ASC,
             dcb_name ASC,
             presentation ASC
           LIMIT $4`,
          [qNorm, like, prefixLike, limit],
        );
        return res.rows.map((r) => {
          const brandHint = r.brand_aliases ? ` • Ref.: ${r.brand_aliases}` : '';
          const tarjaHint = r.tarja ? ` • ${r.tarja}` : '';
          return {
            value: `${r.dcb_name} — ${r.presentation}`,
            label: `${r.dcb_name} — ${r.presentation}`,
            sublabel: `${r.therapeutic_class}${tarjaHint} • Enquadramento ref.: ${r.regulatory_modality}${brandHint}`,
            meta: {
              regulatoryModality: r.regulatory_modality,
              dcbName: r.dcb_name,
              presentation: r.presentation,
              brandAliases: r.brand_aliases,
              tarja: r.tarja,
            },
          };
        });
      }
    }
  });
}
