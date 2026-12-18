import { runMigrations } from '@/lib/db';

async function main() {
  console.log('[EmissorBR] Executando migrações PostgreSQL...');
  await runMigrations();
  console.log('[EmissorBR] Migrações aplicadas com sucesso.');
  process.exit(0);
}

main().catch((err) => {
  console.error('[EmissorBR] Erro nas migrações:', err);
  process.exit(1);
});
