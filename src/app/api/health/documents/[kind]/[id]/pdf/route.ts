import { NextRequest, NextResponse } from 'next/server';
import { requireSession, handleApiError } from '@/lib/auth/session';
import { withOrgContext } from '@/lib/db';
import { generateHealthDocumentPdf } from '@/lib/pdf/generator';
import { SIMULATION_BANNER } from '@/modules/fiscal/coverage-matrix';
import { formatBRL, formatDateBR, formatDocument } from '@/modules/validators/br';
import { newId } from '@/lib/security/crypto';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ kind: string; id: string }> },
) {
  try {
    const { kind, id } = await context.params;

    if (kind === 'receita-saude') {
      const ctx = await requireSession('health:receita_saude');
      const row = await withOrgContext(ctx.tenant, async (db) => {
        const res = await db.query<Record<string, unknown>>(
          `SELECT r.*, p.full_name AS professional_name, p.cpf AS professional_cpf, p.council, p.council_uf, p.council_number,
                  pay.name AS payer_name, pay.document AS payer_doc,
                  ben.name AS beneficiary_name, ben.document AS beneficiary_doc
           FROM receita_saude_receipts r
           JOIN health_professionals p ON p.id = r.professional_id
           JOIN contacts pay ON pay.id = r.payer_contact_id
           JOIN contacts ben ON ben.id = r.beneficiary_contact_id
           WHERE r.id = $1`,
          [id],
        );
        if (res.rows.length === 0) throw new Error('Registro Receita Saúde não encontrado.');
        return res.rows[0];
      });

      const pdf = await generateHealthDocumentPdf({
        kind: 'receita_saude',
        isSimulated: Boolean(row.is_simulated),
        bannerText: row.is_simulated
          ? `${SIMULATION_BANNER} - CONTROLE INTERNO RECEITA SAUDE`
          : 'CONTROLE DE CONCILIACAO RECEITA SAUDE (RFB)',
        title: `Comprovante de Controle Receita Saude - Parcela ${row.installment_number}/${row.installments_total}`,
        subtitle:
          'IN RFB n 2.240/2024: Este PDF auxilia o controle de parcelas e conciliacao manual. O recibo tributario oficial deve ser emitido no app oficial Receita Saude / e-CAC.',
        fields: [
          ['Profissional PF', `${row.professional_name} (${row.council}-${row.council_uf} ${row.council_number})`],
          ['CPF Profissional', formatDocument(String(row.professional_cpf))],
          ['Pagador (Responsavel)', `${row.payer_name} (${formatDocument(String(row.payer_doc || ''))})`],
          ['Beneficiario (Paciente)', `${row.beneficiary_name} (${formatDocument(String(row.beneficiary_doc || ''))})`],
          ['Data Efetiva do Pagamento', formatDateBR(String(row.payment_date))],
          ['Valor da Parcela', formatBRL(String(row.amount))],
          ['Status Conciliacao', String(row.reconciliation_status)],
          ['Ref. Portal Oficial RFB', String(row.official_portal_receipt_ref || 'Pendente conciliacao manual')],
        ],
        paragraphs: [String(row.reconciliation_note || '')],
        footerNote: `EmissorBR Saude - Controle Receita Saude ${id} - Nao substitui recibo oficial RFB`,
      });

      return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="receita-saude-${id}.pdf"`,
        },
      });
    }

    if (kind === 'prescription') {
      // EXIGE acesso clínico explícito (bloqueia atendente, contador e proprietário sem perfil clínico!)
      const ctx = await requireSession('clinical:read');
      const row = await withOrgContext(ctx.tenant, async (db) => {
        const res = await db.query<Record<string, unknown>>(
          `SELECT rx.*, p.full_name AS professional_name, p.council, p.council_uf, p.council_number,
                  p.personal_icp_cert_subject, c.name AS patient_name, c.document AS patient_doc
           FROM clinical_prescriptions rx
           JOIN health_professionals p ON p.id = rx.professional_id
           JOIN contacts c ON c.id = rx.patient_contact_id
           WHERE rx.id = $1`,
          [id],
        );
        if (res.rows.length === 0) throw new Error('Prescrição não encontrada ou acesso negado.');
        await db.query(
          `INSERT INTO clinical_access_logs (id, org_id, user_id, resource_type, resource_id, action, details)
           VALUES ($1,$2,$3,'prescription',$4,'VIEW','Download PDF')`,
          [newId('clog'), ctx.org.id, ctx.user.id, id],
        );
        return res.rows[0];
      });

      const items = (row.content_items as Array<{ medication: string; dosage: string; instructions: string }>) || [];
      const pdf = await generateHealthDocumentPdf({
        kind: 'prescription',
        isSimulated: Boolean(row.is_simulated),
        bannerText: row.is_simulated
          ? `${SIMULATION_BANNER} - PRESCRICAO SIMULADA`
          : 'PRESCRICAO ELETRONICA - ASSINATURA PESSOAL ICP-BRASIL',
        title: `Receituario (${row.modality})`,
        subtitle:
          'Conteudo definido integralmente pelo profissional habilitado. QR Code oficial SNCR omitido em simulacao.',
        fields: [
          ['Profissional Prescritor', `${row.professional_name} (${row.council}-${row.council_uf} ${row.council_number})`],
          ['Paciente', `${row.patient_name} (${formatDocument(String(row.patient_doc || ''))})`],
          ['Modalidade', String(row.modality)],
          ['Status / Ambiente', `${row.status} (${row.environment})`],
          ['Numeracao SNCR Anvisa', String(row.sncr_number || 'Nao aplicavel (Receita Simples)')],
          ['Assinatura', String(row.signature_type || 'Pendente')],
        ],
        paragraphs: items.map((it, i) => `${i + 1}. ${it.medication} - ${it.dosage} | Uso: ${it.instructions}`),
        footerNote: `EmissorBR Saude - Prescricao ${id} - Documento sigiloso (LGPD)`,
      });

      return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="prescricao-${id}.pdf"`,
        },
      });
    }

    if (kind === 'attestation') {
      const ctx = await requireSession('clinical:read');
      const row = await withOrgContext(ctx.tenant, async (db) => {
        const res = await db.query<Record<string, unknown>>(
          `SELECT att.*, p.full_name AS professional_name, p.council, p.council_uf, p.council_number,
                  c.name AS patient_name, c.document AS patient_doc
           FROM clinical_attestations att
           JOIN health_professionals p ON p.id = att.professional_id
           JOIN contacts c ON c.id = att.patient_contact_id
           WHERE att.id = $1`,
          [id],
        );
        if (res.rows.length === 0) throw new Error('Atestado não encontrado ou acesso negado.');
        await db.query(
          `INSERT INTO clinical_access_logs (id, org_id, user_id, resource_type, resource_id, action, details)
           VALUES ($1,$2,$3,'attestation',$4,'VIEW','Download PDF')`,
          [newId('clog'), ctx.org.id, ctx.user.id, id],
        );
        return res.rows[0];
      });

      const pdf = await generateHealthDocumentPdf({
        kind: 'attestation',
        isSimulated: true,
        bannerText: `${SIMULATION_BANNER} - RASCUNHO INTERNO (CONECTOR EXTERNO DESLIGADO)`,
        title: `Rascunho Interno - ${row.doc_kind}`,
        subtitle:
          'ATENCAO: Conector externo (Atesta CFM / CFO) desligado por padrao. Este PDF e um rascunho interno sem validade oficial ate assinatura/emissao em canal valido.',
        fields: [
          ['Profissional', `${row.professional_name} (${row.council}-${row.council_uf} ${row.council_number})`],
          ['Paciente', `${row.patient_name} (${formatDocument(String(row.patient_doc || ''))})`],
          ['Data / Periodo', `${formatDateBR(String(row.issue_date))} | ${row.period_text}`],
          ['Finalidade / Afastamento', `${row.purpose} | ${row.leave_days} dia(s)`],
          ['CID', row.include_cid ? `${row.cid_code} (Base: ${row.cid_legal_basis})` : 'Oculto por padrao (sigilo clinico)'],
          ['Status Conector', String(row.connector_status)],
        ],
        paragraphs: [
          'Para emissao com validade juridica, utilize o canal oficial do respectivo conselho (CFM ou prescricao.cfo.org.br com e-CPF ICP-Brasil).',
        ],
        footerNote: `EmissorBR Saude - Rascunho Interno ${id} - SEM VALOR CLINICO OFICIAL`,
      });

      return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="rascunho-atestado-${id}.pdf"`,
        },
      });
    }

    return NextResponse.json({ error: 'Tipo de documento de saúde inválido.' }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
