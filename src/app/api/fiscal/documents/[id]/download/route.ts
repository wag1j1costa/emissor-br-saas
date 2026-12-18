import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { getPrivateObject } from '@/lib/storage';
import { generateFiscalDocumentPdf } from '@/lib/pdf/generator';

/**
 * Download individual de XML eletrônico, PDF real (DANFSe / DANFE / NFC-e) ou HTML auxiliar.
 * IMPORTANTE: Recuperação de documentos NUNCA é bloqueada por cancelamento do plano SaaS.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireSession('fiscal:read');
    const { id } = await context.params;
    const format = new URL(req.url).searchParams.get('format') || 'pdf'; // pdf | xml | aux

    const detail = await withOrgContext(ctx.tenant, async (db) => {
      const res = await db.query<Record<string, unknown>>(
        `SELECT d.*, i.legal_name AS issuer_name, i.document AS issuer_document,
                i.city_name AS issuer_city, i.state_uf AS issuer_uf
         FROM fiscal_documents d
         JOIN issuers i ON i.id = d.issuer_id
         WHERE d.id = $1`,
        [id],
      );
      if (res.rows.length === 0) throw new Error('Documento fiscal não encontrado.');
      const itemsRes = await db.query<Record<string, unknown>>(
        'SELECT * FROM fiscal_document_items WHERE fiscal_document_id = $1 ORDER BY id ASC',
        [id],
      );
      return { doc: res.rows[0], items: itemsRes.rows };
    });

    const doc = detail.doc;

    if (format === 'xml') {
      if (!doc.xml_storage_key) {
        return NextResponse.json({ error: 'XML ainda não foi gerado para este documento.' }, { status: 404 });
      }
      const buf = await getPrivateObject(ctx.org.id, String(doc.xml_storage_key));
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': `attachment; filename="${String(doc.model).toLowerCase()}_${doc.number ?? doc.id}.xml"`,
          'X-Document-Kind': doc.is_simulated ? 'SIMULATED-XML-NO-FISCAL-VALUE' : 'AUTHORIZED-ELECTRONIC-XML',
        },
      });
    }

    if (format === 'pdf') {
      const recipient = (doc.recipient_snapshot || {}) as { name?: string; document?: string };
      const pdfBuf = await generateFiscalDocumentPdf({
        id: String(doc.id),
        model: String(doc.model),
        environment: String(doc.environment),
        isSimulated: Boolean(doc.is_simulated),
        status: String(doc.status),
        number: doc.number != null ? Number(doc.number) : null,
        series: String(doc.series),
        accessKey: (doc.access_key as string | null) ?? null,
        protocol: (doc.protocol as string | null) ?? null,
        competence: String(doc.competence),
        issueDate: String(doc.issue_date),
        operationNature: String(doc.operation_nature),
        issuerName: String(doc.issuer_name),
        issuerDocument: String(doc.issuer_document),
        issuerCity: `${doc.issuer_city}/${doc.issuer_uf}`,
        recipientName: recipient.name || 'Consumidor Final',
        recipientDocument: recipient.document || null,
        publicDescription: String(doc.public_description || ''),
        grossAmount: String(doc.gross_amount),
        discountAmount: String(doc.discount_amount),
        issAmount: String(doc.iss_amount),
        issRetained: Boolean(doc.iss_retained),
        retentionsTotal: String(doc.retentions_total),
        netAmount: String(doc.net_amount),
        paymentMethod: (doc.payment_method as string | null) ?? 'PIX',
        changeAmount: doc.change_amount != null ? String(doc.change_amount) : null,
        contingencyMode: Boolean(doc.contingency_mode),
        ibsCbs: (doc.ibs_cbs_json as { ibs?: string; cbs?: string; nt?: string } | null) ?? null,
        items: detail.items.map((it) => ({
          description: String(it.description),
          quantity: String(it.quantity),
          unit: String(it.unit || 'UN'),
          unitPrice: String(it.unit_price),
          totalPrice: String(it.total_price),
          ncm: (it.ncm as string | null) ?? null,
          cfop: (it.cfop as string | null) ?? null,
          lc116Code: (it.lc116_code as string | null) ?? null,
          municipalServiceCode: (it.municipal_service_code as string | null) ?? null,
        })),
      });

      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${String(doc.model).toLowerCase()}_${doc.number ?? doc.id}.pdf"`,
          'X-Document-Kind': 'AUXILIARY-PDF-REPRESENTATION',
        },
      });
    }

    if (!doc.auxiliary_pdf_html) {
      return NextResponse.json({ error: 'Representação auxiliar HTML ainda não disponível.' }, { status: 404 });
    }

    return new NextResponse(String(doc.auxiliary_pdf_html), {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Document-Kind': 'AUXILIARY-VISUAL-REPRESENTATION',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
