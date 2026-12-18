import { NextRequest, NextResponse } from 'next/server';
import Decimal from 'decimal.js';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { generateAccountantPackagePdf } from '@/lib/pdf/generator';

/**
 * Pacote mensal para o contador — reúne resumo fiscal e referências de XML por competência (JSON ou PDF),
 * garantindo explicitamente ZERO informações clínicas.
 */
export async function GET(req: NextRequest) {
  try {
    const ctx = await requireSession('fiscal:accountant_package');
    const url = new URL(req.url);
    const competence = url.searchParams.get('competence') || new Date().toISOString().slice(0, 7);
    const format = url.searchParams.get('format') || 'json';

    const pkg = await withOrgContext(ctx.tenant, async (db) => {
      const docs = await db.query<{
        id: string;
        model: string;
        environment: string;
        is_simulated: boolean;
        status: string;
        series: string;
        number: number | null;
        access_key: string | null;
        protocol: string | null;
        gross_amount: string;
        discount_amount: string;
        retentions_total: string;
        iss_amount: string;
        net_amount: string;
        authorized_at: string | null;
        cancelled_at: string | null;
      }>(
        `SELECT id, model, environment, is_simulated, status, series, number, access_key, protocol,
                gross_amount, discount_amount, retentions_total, iss_amount, net_amount, authorized_at, cancelled_at
         FROM fiscal_documents
         WHERE competence = $1
         ORDER BY number ASC NULLS LAST`,
        [competence],
      );

      let totalAuthorized = new Decimal(0);
      let totalIss = new Decimal(0);
      for (const d of docs.rows) {
        if (d.status === 'authorized') {
          totalAuthorized = totalAuthorized.plus(d.net_amount || 0);
          totalIss = totalIss.plus(d.iss_amount || 0);
        }
      }

      return {
        organization: ctx.org.name,
        competence,
        generatedAt: new Date().toISOString(),
        clinicalDataIncluded: false,
        note: 'Diferença importante: arquivos XML constituem os documentos eletrônicos oficiais; os links DANFSe/DANFE são representações auxiliares.',
        totals: {
          documentsCount: docs.rows.length,
          authorizedCount: docs.rows.filter((d) => d.status === 'authorized').length,
          cancelledCount: docs.rows.filter((d) => d.status === 'cancelled').length,
          rejectedCount: docs.rows.filter((d) => d.status === 'rejected').length,
          totalAuthorizedNet: totalAuthorized.toFixed(2),
          totalIss: totalIss.toFixed(2),
        },
        documents: docs.rows.map((d) => ({
          ...d,
          xmlDownloadUrl: `/api/fiscal/documents/${d.id}/download?format=xml`,
          pdfDownloadUrl: `/api/fiscal/documents/${d.id}/download?format=pdf`,
          auxiliaryDanfUrl: `/api/fiscal/documents/${d.id}/download?format=aux`,
        })),
      };
    });

    if (format === 'pdf') {
      const pdfBuf = await generateAccountantPackagePdf(pkg);
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="pacote-contador-${competence}.pdf"`,
        },
      });
    }

    return NextResponse.json(pkg);
  } catch (err) {
    return handleApiError(err);
  }
}
