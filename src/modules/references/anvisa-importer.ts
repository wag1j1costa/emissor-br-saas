import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { DbClient } from '@/lib/db';

export const ANVISA_CMED_OFFICIAL_URL = 'https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv';
export const ANVISA_SNAPSHOT_RELATIVE_PATH = path.join(
  'src',
  'modules',
  'references',
  'data',
  'anvisa-cmed-medications.json.gz',
);

export type RegulatoryModality = 'SIMPLES' | 'RETENCAO_RET' | 'CONTROLE_ESPECIAL_RCE';

export interface AnvisaMedicationRecord {
  id: string;
  dcb: string;
  pres: string;
  cls: string;
  mod: RegulatoryModality;
  brands: string;
  tarja: string;
  reg: string | null;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseCsvRow(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === ';' && !inQ) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

const LOWER_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'com', 'sem', 'para', 'por', 'a', 'o']);

function formatSubstanceName(raw: string): string {
  const cleaned = raw
    .replace(/\s*;\s*/g, ' + ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word, idx) => {
      if (word === '+') return '+';
      const lower = word.toLowerCase();
      if (idx > 0 && LOWER_WORDS.has(lower)) return lower;
      if (/^\d/.test(word) && word.length <= 4) return word.toUpperCase();
      return lower
        .split('-')
        .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part))
        .join('-');
    })
    .join(' ');
}

function extractCorePresentation(raw: string): string {
  const cleaned = raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  // Remove detalhes de embalagem comercial (CT BL AL PLAS..., FR VD AMB X 100 ML...) mantendo concentração + forma farmacêutica
  const core = cleaned
    .replace(/\s+(CT|CX|ENV|FR|BG|BL|SER|AMP|FA|TB|EST|STR|POTE|BISN|CART|SAC|ENVE)\b.*$/i, '')
    .trim();
  return (core || cleaned).slice(0, 120);
}

function cleanTherapeuticClass(raw: string): string {
  const cleaned = raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Medicamento registrado Anvisa';
  // Formata "J1C1 - PENICILINAS ORAIS..." de forma legível
  const parts = cleaned.split(/\s+-\s+/);
  if (parts.length >= 2) {
    const code = parts[0].trim();
    const desc = parts
      .slice(1)
      .join(' - ')
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase());
    return `${code} — ${desc}`.slice(0, 120);
  }
  return cleaned.slice(0, 120);
}

function modalityRank(m: RegulatoryModality): number {
  if (m === 'CONTROLE_ESPECIAL_RCE') return 3;
  if (m === 'RETENCAO_RET') return 2;
  return 1;
}

function tarjaRank(t: string): number {
  const u = norm(t);
  if (u.includes('preta')) return 4;
  if (u.includes('restricao')) return 3;
  if (u.includes('vermelha')) return 2;
  if (u.includes('sem tarja')) return 1;
  return 0;
}

const CONTROLLED_RCE_KEYWORDS = [
  'clonazepam',
  'alprazolam',
  'diazepam',
  'lorazepam',
  'bromazepam',
  'midazolam',
  'zolpidem',
  'zopiclona',
  'eszopiclona',
  'metilfenidato',
  'lisdexanfetamina',
  'morfina',
  'fentanila',
  'oxicodona',
  'metadona',
  'codeina',
  'tapentadol',
  'buprenorfina',
  'fenobarbital',
  'isotretinoina',
];

function classifyModality(tarja: string, therapeuticClass: string, substance: string): RegulatoryModality {
  const tNorm = norm(tarja);
  const cUpper = therapeuticClass.toUpperCase();
  const sNorm = norm(substance);

  if (tNorm.includes('preta')) {
    return 'CONTROLE_ESPECIAL_RCE';
  }
  if (CONTROLLED_RCE_KEYWORDS.some((kw) => sNorm.includes(kw))) {
    return 'CONTROLE_ESPECIAL_RCE';
  }
  if (tNorm.includes('restricao')) {
    // Psicotrópicos/entorp/antiepilépticos/antidepressivos/antipsicóticos (Portaria 344/98)
    if (/^(N2A|N3A|N5A|N5B|N5C|N6A|N6B)\b/.test(cUpper)) {
      return 'CONTROLE_ESPECIAL_RCE';
    }
    return 'RETENCAO_RET';
  }
  // Antimicrobianos (RDC 471/2021) — classe ATC J1
  if (/^J1[A-Z0-9]*\b/.test(cUpper)) {
    return 'RETENCAO_RET';
  }
  return 'SIMPLES';
}

export function parseAnvisaCmedCsv(csvText: string): AnvisaMedicationRecord[] {
  const text = csvText.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  if (lines.length < 2) return [];

  const header = parseCsvRow(lines[0]).map((h) => norm(h).toUpperCase());
  const findIdx = (needle: string, fallback: number) => {
    const idx = header.findIndex((h) => h.includes(needle));
    return idx >= 0 ? idx : fallback;
  };

  const iSub = findIdx('SUBSTANCIA', 0);
  const iReg = findIdx('REGISTRO', 4);
  const iProd = findIdx('PRODUTO', 8);
  const iApres = findIdx('APRESENTACAO', 9);
  const iCls = findIdx('CLASSE TERAPEUTICA', 10);
  const iTarja = findIdx('TARJA', 72);

  type Bucket = {
    dcb: string;
    pres: string;
    cls: string;
    mod: RegulatoryModality;
    tarja: string;
    reg: string | null;
    brands: Set<string>;
  };

  const map = new Map<string, Bucket>();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < 15) continue;
    const cols = parseCsvRow(line);
    if (cols.length < 12) continue;

    const rawSub = (cols[iSub] || '').trim();
    const rawApres = (cols[iApres] || '').trim();
    if (!rawSub || !rawApres) continue;

    const dcb = formatSubstanceName(rawSub);
    const pres = extractCorePresentation(rawApres);
    if (!dcb || !pres) continue;

    const rawProd = (cols[iProd] || '').trim();
    const rawCls = (cols[iCls] || '').trim();
    const rawTarja = (cols[iTarja] || '').replace(/\(\*\)/g, '').replace(/^-$/, '').trim();
    const rawReg = (cols[iReg] || '').replace(/\D/g, '').trim() || null;

    const key = `${norm(dcb)}|${norm(pres)}`;
    const mod = classifyModality(rawTarja, rawCls, dcb);
    const cls = cleanTherapeuticClass(rawCls);
    const cleanTarja = rawTarja && rawTarja !== '-' ? rawTarja : '';

    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        dcb,
        pres,
        cls,
        mod,
        tarja: cleanTarja,
        reg: rawReg,
        brands: new Set<string>(),
      };
      map.set(key, bucket);
    } else {
      if (modalityRank(mod) > modalityRank(bucket.mod)) {
        bucket.mod = mod;
      }
      if (tarjaRank(cleanTarja) > tarjaRank(bucket.tarja)) {
        bucket.tarja = cleanTarja;
      }
      if (!bucket.reg && rawReg) {
        bucket.reg = rawReg;
      }
    }

    // Adiciona marca comercial se for distinta do próprio nome genérico DCB
    if (rawProd && norm(rawProd) !== norm(dcb) && bucket.brands.size < 5) {
      bucket.brands.add(rawProd.slice(0, 48));
    }
  }

  const records: AnvisaMedicationRecord[] = [];
  for (const [key, b] of map.entries()) {
    const hash = crypto.createHash('sha1').update(key).digest('hex').slice(0, 12);
    records.push({
      id: `anv_${hash}`,
      dcb: b.dcb,
      pres: b.pres,
      cls: b.cls,
      mod: b.mod,
      brands: Array.from(b.brands).join(', '),
      tarja: b.tarja || (b.mod === 'CONTROLE_ESPECIAL_RCE' ? 'Tarja Preta / Controle Especial' : b.mod === 'RETENCAO_RET' ? 'Tarja Vermelha sob restrição' : 'Tarja Vermelha / Venda Livre'),
      reg: b.reg,
    });
  }

  records.sort((a, b) => a.dcb.localeCompare(b.dcb, 'pt-BR') || a.pres.localeCompare(b.pres, 'pt-BR'));
  return records;
}

export function getSnapshotFilePath(): string {
  return path.join(process.cwd(), ANVISA_SNAPSHOT_RELATIVE_PATH);
}

export function saveAnvisaSnapshot(records: AnvisaMedicationRecord[], filePath = getSnapshotFilePath()): number {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const json = JSON.stringify(records);
  const gz = zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 9 });
  fs.writeFileSync(filePath, gz);
  return gz.length;
}

export function loadBundledAnvisaMedications(filePath = getSnapshotFilePath()): AnvisaMedicationRecord[] {
  if (!fs.existsSync(filePath)) return [];
  const gz = fs.readFileSync(filePath);
  const json = zlib.gunzipSync(gz).toString('utf8');
  return JSON.parse(json) as AnvisaMedicationRecord[];
}

export async function upsertMedicationsBatch(
  db: DbClient,
  records: AnvisaMedicationRecord[],
  sourceLabel = 'Anvisa CMED (dados.anvisa.gov.br)',
): Promise<number> {
  if (records.length === 0) return 0;

  const CHUNK_SIZE = 500;
  let total = 0;

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const ids: string[] = [];
    const dcbs: string[] = [];
    const press: string[] = [];
    const clss: string[] = [];
    const mods: string[] = [];
    const sources: string[] = [];
    const brands: string[] = [];
    const tarjas: string[] = [];
    const regs: (string | null)[] = [];
    const searchTexts: string[] = [];

    for (const r of chunk) {
      ids.push(r.id);
      dcbs.push(r.dcb);
      press.push(r.pres);
      clss.push(r.cls);
      mods.push(r.mod);
      sources.push(sourceLabel);
      brands.push(r.brands || '');
      tarjas.push(r.tarja || '');
      regs.push(r.reg ?? null);
      searchTexts.push(norm(`${r.dcb} ${r.pres} ${r.brands || ''} ${r.cls} ${r.mod} ${r.tarja || ''}`));
    }

    await db.query(
      `INSERT INTO ref_medications (
         id, dcb_name, presentation, therapeutic_class, regulatory_modality,
         anvisa_source, brand_aliases, tarja, anvisa_registry, search_text
       )
       SELECT * FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[], $5::text[],
         $6::text[], $7::text[], $8::text[], $9::text[], $10::text[]
       )
       ON CONFLICT (id) DO UPDATE SET
         dcb_name = EXCLUDED.dcb_name,
         presentation = EXCLUDED.presentation,
         therapeutic_class = EXCLUDED.therapeutic_class,
         regulatory_modality = EXCLUDED.regulatory_modality,
         anvisa_source = EXCLUDED.anvisa_source,
         brand_aliases = EXCLUDED.brand_aliases,
         tarja = EXCLUDED.tarja,
         anvisa_registry = EXCLUDED.anvisa_registry,
         search_text = EXCLUDED.search_text`,
      [ids, dcbs, press, clss, mods, sources, brands, tarjas, regs, searchTexts],
    );
    total += chunk.length;
  }

  return total;
}

export async function downloadAnvisaCmedCsv(url = ANVISA_CMED_OFFICIAL_URL): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'EmissorBR-SaaS/1.0 (Anvisa Open Data Sync)' },
  });
  if (!res.ok) {
    throw new Error(`Falha ao baixar CSV oficial da Anvisa (${res.status} ${res.statusText})`);
  }
  const buf = await res.arrayBuffer();
  return new TextDecoder('utf-8').decode(buf);
}
