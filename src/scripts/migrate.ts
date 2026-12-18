import { runMigrations } from '@/lib/db';
import { ensureReferenceCatalogsSeeded } from '@/modules/references/service';

async function main() {
  console.log('[EmissorBR] Executando migrações PostgreSQL...');
  await runMigrations();
  console.log('[EmissorBR] Carregando tabelas de referência fiscal (LC 116, CFOP, CSOSN/CST, IBS/CBS, NCM, CNAE, IBGE)...');
  await ensureReferenceCatalogsSeeded();
  console.log('[EmissorBR] Migrações e tabelas fiscais aplicadas com sucesso.');
  process.exit(0);
}

main().catch((err) => {
  console.error('[EmissorBR] Erro nas migrações:', err);
  process.exit(1);
});
