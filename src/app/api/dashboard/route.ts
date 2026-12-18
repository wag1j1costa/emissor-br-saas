import { NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';

export async function GET() {
  try {
    const ctx = await requireSession();
    const currentCompetence = new Date().toISOString().slice(0, 7);

    const data = await withOrgContext(ctx.tenant, async (db) => {
      const issuersRes = await db.query<{
        id: string;
        legal_name: string;
        document: string;
        tax_regime: string;
        fiscal_environment: string;
        production_accredited: boolean;
        municipal_registration: string | null;
        state_registration: string | null;
      }>('SELECT id, legal_name, document, tax_regime, fiscal_environment, production_accredited, municipal_registration, state_registration FROM issuers ORDER BY created_at ASC');

      const docsRes = await db.query<{
        id: string;
        model: string;
        status: string;
        competence: string;
        net_amount: string;
        gross_amount: string;
        friendly_error: string | null;
        is_simulated: boolean;
        number: number | null;
        created_at: string;
      }>(
        `SELECT id, model, status, competence, net_amount, gross_amount, friendly_error, is_simulated, number, created_at
         FROM fiscal_documents ORDER BY created_at DESC LIMIT 100`,
      );

      const entriesRes = await db.query<{
        id: string;
        entry_type: string;
        description: string;
        competence: string;
        due_date: string;
        amount: string;
        paid_amount: string;
        status: string;
      }>(
        `SELECT id, entry_type, description, competence, due_date, amount, paid_amount, status
         FROM financial_entries ORDER BY due_date ASC LIMIT 100`,
      );

      const paymentsRes = await db.query<{
        amount: string;
        is_reversal: boolean;
        payment_date: string;
      }>(
        `SELECT p.amount, p.is_reversal, p.payment_date
         FROM financial_payments p
         JOIN financial_entries e ON e.id = p.entry_id
         WHERE e.entry_type = 'RECEIVABLE'`,
      );

      const certsRes = await db.query<{ issuer_id: string; status: string; valid_until: string | null }>(
        'SELECT issuer_id, status, valid_until FROM issuer_certificates',
      );

      const catalogNoMun = await db.query<{ id: string; name: string }>(
        "SELECT id, name FROM catalog_items WHERE item_type = 'SERVICE' AND (municipal_service_code IS NULL OR municipal_service_code = '') AND active = TRUE",
      );

      let billedMonth = new Decimal(0);
      const billedDocs: typeof docsRes.rows = [];
      const rejectedDocs: typeof docsRes.rows = [];

      for (const d of docsRes.rows) {
        if (d.status === 'authorized' && d.competence === currentCompetence) {
          billedMonth = billedMonth.plus(d.net_amount || 0);
          billedDocs.push(d);
        }
        if (d.status === 'rejected' || d.status === 'uncertain') {
          rejectedDocs.push(d);
        }
      }

      let receivedMonth = new Decimal(0);
      for (const p of paymentsRes.rows) {
        const pMonth = String(p.payment_date).slice(0, 7);
        if (pMonth === currentCompetence) {
          receivedMonth = p.is_reversal
            ? receivedMonth.minus(p.amount || 0)
            : receivedMonth.plus(p.amount || 0);
        }
      }

      const diffBilledVsReceived = billedMonth.minus(receivedMonth);

      const upcomingDue = entriesRes.rows.filter(
        (e) => e.status === 'open' || e.status === 'partial' || e.status === 'overdue',
      );

      const pendencies: Array<{ id: string; severity: 'high' | 'medium'; title: string; howToFix: string; href: string }> = [];
      if (issuersRes.rows.length === 0) {
        pendencies.push({
          id: 'no-issuer',
          severity: 'high',
          title: 'Nenhum emissor configurado',
          howToFix: 'Complete o Assistente Inicial para cadastrar seu CPF ou CNPJ emissor.',
          href: '/onboarding',
        });
      }
      for (const iss of issuersRes.rows) {
        const hasCert = certsRes.rows.some((c) => c.issuer_id === iss.id && c.status === 'active');
        if (!hasCert) {
          pendencies.push({
            id: `no-cert-${iss.id}`,
            severity: 'medium',
            title: `Emissor ${iss.legal_name} sem certificado digital cadastrado`,
            howToFix: 'Cadastre um certificado ICP-Brasil A1 para homologação real ou continue no modo Demonstração.',
            href: '/configuracoes',
          });
        }
      }
      if (catalogNoMun.rows.length > 0) {
        pendencies.push({
          id: 'srv-missing-mun',
          severity: 'medium',
          title: `${catalogNoMun.rows.length} serviço(s) sem código municipal configurado`,
          howToFix: 'Abra Produtos e Serviços e selecione o código municipal para evitar rejeição E0160.',
          href: '/catalogo',
        });
      }

      return {
        competence: currentCompetence,
        kpis: {
          billedMonth: billedMonth.toFixed(2),
          receivedMonth: receivedMonth.toFixed(2),
          billedVsReceivedDiff: diffBilledVsReceived.toFixed(2),
          rejectedCount: rejectedDocs.length,
          upcomingDueCount: upcomingDue.length,
          pendenciesCount: pendencies.length,
        },
        drilldown: {
          billedDocs: billedDocs.slice(0, 10),
          rejectedDocs: rejectedDocs.slice(0, 10),
          upcomingDue: upcomingDue.slice(0, 10),
          pendencies,
        },
        issuersCount: issuersRes.rows.length,
      };
    });

    return NextResponse.json(data);
  } catch (err) {
    return handleApiError(err);
  }
}
