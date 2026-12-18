import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withSystemContext } from '@/lib/db';
import { processNextQueuedJob } from '@/modules/fiscal/engine';

/**
 * Painel Administrativo da Plataforma:
 * Exibe APENAS métricas agregadas, saúde das integrações, profundidade da fila e auditoria operacional,
 * SEM acesso padrão a conteúdo privado (clientes, notas detalhadas, prescrições ou atestados).
 */
export async function GET() {
  try {
    await requireSession('admin:ops');
    const metrics = await withSystemContext(async (db) => {
      const orgs = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM organizations');
      const users = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM users');
      const docsByStatus = await db.query<{ status: string; environment: string; cnt: string }>(
        'SELECT status, environment, COUNT(*)::text AS cnt FROM fiscal_documents GROUP BY status, environment',
      );
      const jobsByStatus = await db.query<{ status: string; cnt: string }>(
        'SELECT status, COUNT(*)::text AS cnt FROM jobs GROUP BY status',
      );
      const webhooks = await db.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM webhook_events');
      const audit = await db.query<{ id: string; action: string; entity_type: string; created_at: string }>(
        'SELECT id, action, entity_type, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 25',
      );

      return {
        privacyNotice: 'Painel restrito a indicadores agregados e operacionais. Conteúdo privado e clínico dos clientes nunca é exibido aqui.',
        totals: {
          organizations: Number(orgs.rows[0]?.cnt || 0),
          users: Number(users.rows[0]?.cnt || 0),
          webhooksProcessed: Number(webhooks.rows[0]?.cnt || 0),
        },
        fiscalByStatus: docsByStatus.rows,
        queueByStatus: jobsByStatus.rows,
        integrationsHealth: [
          { name: 'NFS-e Padrão Nacional (Simulador Demo)', status: 'operational', environment: 'demo' },
          {
            name: 'NFS-e Padrão Nacional (SEFIN Produção Restrita)',
            status: 'ready_pending_cert',
            environment: 'homologacao',
            endpoint: process.env.NFSE_NACIONAL_HOMOLOG_SEFIN_URL || 'https://sefin.producaorestrita.nfse.gov.br/API/SefinNacional',
          },
          { name: 'Produção Fiscal', status: process.env.ALLOW_FISCAL_PRODUCTION === 'true' ? 'enabled' : 'locked_by_policy', environment: 'producao' },
          { name: 'Anvisa SNCR (Homologação)', status: process.env.SNCR_CLIENT_ID ? 'configured' : 'pending_credentials', environment: 'homologacao' },
          { name: 'Atesta CFM', status: 'disabled_by_policy', environment: 'producao' },
        ],
        recentAudit: audit.rows,
      };
    });

    return NextResponse.json(metrics);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireSession('admin:ops');
    const body = await req.json();
    if (body.action === 'run_worker_once') {
      const res = await processNextQueuedJob();
      return NextResponse.json({ ok: true, ...res });
    }
    return NextResponse.json({ error: 'Ação administrativa desconhecida.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
