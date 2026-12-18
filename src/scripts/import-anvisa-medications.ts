import { ensureMigrated, withSystemContext } from '@/lib/db';
import {
  ANVISA_CMED_OFFICIAL_URL,
  downloadAnvisaCmedCsv,
  getSnapshotFilePath,
  loadBundledAnvisaMedications,
  parseAnvisaCmedCsv,
  saveAnvisaSnapshot,
  upsertMedicationsBatch,
} from '@/modules/references/anvisa-importer';

async function main() {
  const args = new Set(process.argv.slice(2));
  const saveSnapshot = args.has('--save-snapshot');
  const snapshotOnly = args.has('--snapshot-only');
  const fromLocalSnapshot = args.has('--from-snapshot');

  let records;
  if (fromLocalSnapshot) {
    console.log(`[EmissorBR] Carregando snapshot local: ${getSnapshotFilePath()}`);
    records = loadBundledAnvisaMedications();
    if (records.length === 0) {
      throw new Error('Snapshot local não encontrado. Execute sem --from-snapshot para baixar da Anvisa.');
    }
  } else {
    console.log(`[EmissorBR] Baixando base oficial de Dados Abertos da Anvisa (${ANVISA_CMED_OFFICIAL_URL})...`);
    const csvText = await downloadAnvisaCmedCsv();
    records = parseAnvisaCmedCsv(csvText);
    console.log(`[EmissorBR] ${records.length} medicamentos/apresentações únicos (DCB + concentração/forma) extraídos.`);

    if (saveSnapshot) {
      const bytes = saveAnvisaSnapshot(records);
      console.log(
        `[EmissorBR] Snapshot compactado salvo em ${getSnapshotFilePath()} (${(bytes / 1024).toFixed(1)} KB).`,
      );
    }
  }

  if (snapshotOnly) {
    console.log('[EmissorBR] Modo --snapshot-only concluído.');
    return;
  }

  await ensureMigrated();
  const started = Date.now();
  const count = await withSystemContext(async (db) => upsertMedicationsBatch(db, records));
  const elapsed = Date.now() - started;
  console.log(`[EmissorBR] ${count} medicamentos Anvisa CMED sincronizados em ref_medications (${elapsed}ms).`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[EmissorBR] Erro ao importar medicamentos da Anvisa:', err);
    process.exit(1);
  });
