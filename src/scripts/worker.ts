import { ensureMigrated } from '@/lib/db';
import { processNextQueuedJob } from '@/modules/fiscal/engine';

async function main() {
  await ensureMigrated();
  console.log('[EmissorBR Worker] Fila persistente iniciada. Aguardando tarefas...');

  // Loop contínuo com polling leve
  while (true) {
    try {
      const res = await processNextQueuedJob();
      if (res.processed) {
        console.log(`[EmissorBR Worker] Job ${res.jobId} finalizado com status=${res.status}`);
        continue;
      }
    } catch (err) {
      console.error('[EmissorBR Worker] Erro ao processar job:', err);
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

main().catch((err) => {
  console.error('[EmissorBR Worker] Falha fatal:', err);
  process.exit(1);
});
