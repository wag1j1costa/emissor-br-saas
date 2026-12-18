import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { SIMULATION_BANNER } from '@/modules/fiscal/coverage-matrix';
import { formatBRL, formatDateBR, formatDocument } from '@/modules/validators/br';

/**
 * Converte caracteres fora do WinAnsi (padrão Helvetica do pdf-lib) para ASCII seguro,
 * preservando acentos do português brasileiro (Latin-1 / WinAnsi suportados nativamente).
 */
function safePdfText(input: unknown): string {
  return String(input ?? '')
    .replace(/\u2014/g, '-') // em-dash
    .replace(/\u2013/g, '-') // en-dash
    .replace(/\u2192/g, '->') // arrow
    .replace(/\u2022/g, '*') // bullet
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapText(text: string, maxChars = 88): string[] {
  const clean = safePdfText(text).replace(/\s+/g, ' ').trim();
  if (!clean) return ['—'.replace(/\u2014/g, '-')];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length > maxChars) {
      if (current) lines.push(current);
      current = w;
    } else {
      current = current ? `${current} ${w}` : w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfWriter {
  public doc!: PDFDocument;
  public page!: PDFPage;
  public fontRegular!: PDFFont;
  public fontBold!: PDFFont;
  public y = 800;

  async init() {
    this.doc = await PDFDocument.create();
    this.fontRegular = await this.doc.embedFont(StandardFonts.Helvetica);
    this.fontBold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.addPage();
  }

  addPage() {
    this.page = this.doc.addPage([595.28, 841.89]); // A4
    this.y = 805;
  }

  ensureSpace(height: number) {
    if (this.y - height < 48) {
      this.addPage();
    }
  }

  drawBanner(text: string, color: 'red' | 'amber' | 'teal') {
    this.ensureSpace(34);
    const fill =
      color === 'red'
        ? rgb(0.72, 0.11, 0.11)
        : color === 'amber'
          ? rgb(0.71, 0.33, 0.04)
          : rgb(0.06, 0.46, 0.43);
    this.page.drawRectangle({ x: 36, y: this.y - 24, width: 523, height: 26, color: fill });
    this.page.drawText(safePdfText(text), {
      x: 46,
      y: this.y - 16,
      size: 10,
      font: this.fontBold,
      color: rgb(1, 1, 1),
    });
    this.y -= 36;
  }

  drawTitle(title: string, subtitle?: string) {
    this.ensureSpace(44);
    this.page.drawText(safePdfText(title), {
      x: 36,
      y: this.y,
      size: 16,
      font: this.fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    this.y -= 18;
    if (subtitle) {
      for (const line of wrapText(subtitle, 92)) {
        this.page.drawText(line, {
          x: 36,
          y: this.y,
          size: 9.5,
          font: this.fontRegular,
          color: rgb(0.28, 0.33, 0.41),
        });
        this.y -= 13;
      }
    }
    this.y -= 6;
  }

  drawSection(heading: string) {
    this.ensureSpace(28);
    this.page.drawLine({
      start: { x: 36, y: this.y + 4 },
      end: { x: 559, y: this.y + 4 },
      thickness: 0.8,
      color: rgb(0.8, 0.84, 0.88),
    });
    this.y -= 12;
    this.page.drawText(safePdfText(heading), {
      x: 36,
      y: this.y,
      size: 11,
      font: this.fontBold,
      color: rgb(0.06, 0.46, 0.43),
    });
    this.y -= 16;
  }

  drawField(label: string, value: string) {
    const lines = wrapText(value, 72);
    this.ensureSpace(lines.length * 13 + 6);
    this.page.drawText(safePdfText(`${label}:`), {
      x: 36,
      y: this.y,
      size: 9.5,
      font: this.fontBold,
      color: rgb(0.2, 0.25, 0.33),
    });
    lines.forEach((line, idx) => {
      this.page.drawText(line, {
        x: idx === 0 ? 175 : 175,
        y: this.y - idx * 13,
        size: 9.5,
        font: this.fontRegular,
        color: rgb(0.06, 0.09, 0.16),
      });
    });
    this.y -= lines.length * 13 + 4;
  }

  drawParagraph(text: string, size = 9.5) {
    const lines = wrapText(text, 92);
    this.ensureSpace(lines.length * (size + 3.5) + 6);
    for (const line of lines) {
      this.page.drawText(line, {
        x: 36,
        y: this.y,
        size,
        font: this.fontRegular,
        color: rgb(0.15, 0.2, 0.28),
      });
      this.y -= size + 3.5;
    }
    this.y -= 4;
  }

  drawFooter(note: string) {
    const pages = this.doc.getPages();
    pages.forEach((p, idx) => {
      p.drawLine({
        start: { x: 36, y: 36 },
        end: { x: 559, y: 36 },
        thickness: 0.5,
        color: rgb(0.8, 0.84, 0.88),
      });
      p.drawText(safePdfText(`${note}  |  Pagina ${idx + 1}/${pages.length}`), {
        x: 36,
        y: 24,
        size: 8,
        font: this.fontRegular,
        color: rgb(0.4, 0.45, 0.52),
      });
    });
  }

  async save(): Promise<Buffer> {
    const bytes = await this.doc.save();
    return Buffer.from(bytes);
  }
}

export async function generateFiscalDocumentPdf(doc: {
  id: string;
  model: string;
  environment: string;
  isSimulated: boolean;
  status: string;
  number: number | null;
  series: string;
  accessKey: string | null;
  protocol: string | null;
  competence: string;
  issueDate: string;
  operationNature: string;
  issuerName: string;
  issuerDocument: string;
  issuerCity: string;
  recipientName: string;
  recipientDocument?: string | null;
  publicDescription: string;
  grossAmount: string | number;
  discountAmount: string | number;
  issAmount: string | number;
  issRetained: boolean;
  retentionsTotal: string | number;
  netAmount: string | number;
  paymentMethod?: string | null;
  changeAmount?: string | number | null;
  contingencyMode?: boolean;
  ibsCbs?: { ibs?: string; cbs?: string; nt?: string } | null;
  items: Array<{
    description: string;
    quantity: number | string;
    unit: string;
    unitPrice: number | string;
    totalPrice: number | string;
    ncm?: string | null;
    cfop?: string | null;
    lc116Code?: string | null;
    municipalServiceCode?: string | null;
  }>;
}): Promise<Buffer> {
  const w = new PdfWriter();
  await w.init();

  if (doc.isSimulated) {
    w.drawBanner(SIMULATION_BANNER, 'red');
  } else if (doc.environment === 'homologacao') {
    w.drawBanner('AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL', 'amber');
  } else {
    w.drawBanner('DOCUMENTO AUXILIAR - EMISSORBR', 'teal');
  }

  const label =
    doc.model === 'NFSE'
      ? 'DANFSe - Documento Auxiliar de Nota Fiscal de Servico'
      : doc.model === 'NFE_55'
        ? 'DANFE - Documento Auxiliar de NF-e (Modelo 55)'
        : 'DANFE NFC-e - Documento Auxiliar ao Consumidor (Modelo 65)';

  w.drawTitle(
    `${label} #${doc.number ?? 'Rascunho'}`,
    'AVISO: Este PDF e uma representacao auxiliar para conferencia e impressao. O documento eletronico oficial e o arquivo XML acompanhado do respectivo protocolo.',
  );

  w.drawSection('Identificacao do Documento');
  w.drawField('Modelo / Serie / Numero', `${doc.model}  |  Serie ${doc.series}  |  Numero ${doc.number ?? 'Pendente'}`);
  w.drawField('Situacao / Ambiente', `${doc.status.toUpperCase()}  |  ${doc.environment.toUpperCase()}${doc.contingencyMode ? ' (CONTINGENCIA OFFLINE SIMULADA)' : ''}`);
  w.drawField('Competencia / Emissao', `${doc.competence}  |  ${formatDateBR(doc.issueDate)}`);
  w.drawField('Natureza da Operacao', doc.operationNature);
  w.drawField('Chave / Referencia', doc.accessKey || 'Nao gerada');
  w.drawField('Protocolo', doc.protocol || 'Nao gerado');

  w.drawSection('Emitente (Prestador / Remetente)');
  w.drawField('Razao Social / Nome', doc.issuerName);
  w.drawField('CPF / CNPJ', formatDocument(doc.issuerDocument));
  w.drawField('Municipio / UF', doc.issuerCity);

  w.drawSection('Destinatario (Tomador / Cliente)');
  w.drawField('Nome / Razao Social', doc.recipientName || 'Consumidor nao identificado');
  w.drawField('CPF / CNPJ', doc.recipientDocument ? formatDocument(doc.recipientDocument) : 'Nao informado');

  w.drawSection('Itens e Discriminacao Publica');
  w.drawParagraph(doc.publicDescription);
  for (const [idx, item] of doc.items.entries()) {
    const fiscalCodes =
      doc.model === 'NFSE'
        ? `LC116: ${item.lc116Code || '-'} | Mun: ${item.municipalServiceCode || '-'}`
        : `NCM: ${item.ncm || '-'} | CFOP: ${item.cfop || '-'}`;
    w.drawParagraph(
      `${idx + 1}. ${item.description}  (${item.quantity} ${item.unit} x ${formatBRL(item.unitPrice)} = ${formatBRL(item.totalPrice)})  [${fiscalCodes}]`,
      9,
    );
  }

  w.drawSection('Totais, Tributos e Pagamento');
  w.drawField('Valor Bruto', formatBRL(doc.grossAmount));
  w.drawField('Descontos', formatBRL(doc.discountAmount));
  if (doc.model === 'NFSE') {
    w.drawField(`ISS (${doc.issRetained ? 'Retido pelo cliente' : 'Proprio'})`, formatBRL(doc.issAmount));
    w.drawField('Total de Retencoes', formatBRL(doc.retentionsTotal));
  }
  if (doc.ibsCbs && (doc.ibsCbs.ibs || doc.ibsCbs.cbs)) {
    w.drawField('Transicao IBS / CBS (NT 2025.002)', `IBS: ${formatBRL(doc.ibsCbs.ibs || 0)} | CBS: ${formatBRL(doc.ibsCbs.cbs || 0)}`);
  }
  w.drawField('Valor Liquido', formatBRL(doc.netAmount));
  w.drawField('Forma de Pagamento', doc.paymentMethod || 'PIX');
  if (doc.changeAmount && Number(doc.changeAmount) > 0) {
    w.drawField('Troco', formatBRL(doc.changeAmount));
  }

  if (doc.model === 'NFCE_65' && doc.isSimulated) {
    w.drawParagraph('OBSERVACAO DE SEGURANCA: QR Code oficial SEFAZ omitido deliberadamente no modo de simulacao para evitar confusao com documento fiscal valido.', 8.5);
  }

  w.drawFooter(`EmissorBR - ID ${doc.id} - ${doc.isSimulated ? 'SIMULACAO SEM VALOR FISCAL' : 'Documento auxiliar'}`);
  return w.save();
}

export async function generateHealthDocumentPdf(params: {
  kind: 'receita_saude' | 'prescription' | 'attestation';
  isSimulated: boolean;
  title: string;
  subtitle: string;
  bannerText: string;
  fields: Array<[string, string]>;
  paragraphs: string[];
  footerNote: string;
}): Promise<Buffer> {
  const w = new PdfWriter();
  await w.init();

  w.drawBanner(params.bannerText, params.isSimulated ? 'red' : 'amber');
  w.drawTitle(params.title, params.subtitle);
  w.drawSection('Dados do Documento');
  for (const [k, v] of params.fields) {
    w.drawField(k, v);
  }
  if (params.paragraphs.length > 0) {
    w.drawSection('Conteudo / Registro');
    for (const p of params.paragraphs) {
      w.drawParagraph(p);
    }
  }
  w.drawFooter(params.footerNote);
  return w.save();
}

export async function generateAccountantPackagePdf(pkg: {
  organization: string;
  competence: string;
  totals: {
    documentsCount: number;
    authorizedCount: number;
    cancelledCount: number;
    rejectedCount: number;
    totalAuthorizedNet: string;
    totalIss: string;
  };
  documents: Array<{
    model: string;
    number: number | null;
    status: string;
    environment: string;
    is_simulated: boolean;
    net_amount: string;
    protocol: string | null;
  }>;
}): Promise<Buffer> {
  const w = new PdfWriter();
  await w.init();

  w.drawBanner('PACOTE MENSAL DO CONTADOR - SEM DADOS CLINICOS (LGPD)', 'teal');
  w.drawTitle(
    `Resumo Fiscal Mensal - ${pkg.organization}`,
    `Competencia: ${pkg.competence} | Este relatorio consolida documentos fiscais para conferencia contabil. Os arquivos XML continuam sendo os originais eletronicos.`,
  );

  w.drawSection('Totais da Competencia');
  w.drawField('Total de Documentos', String(pkg.totals.documentsCount));
  w.drawField('Autorizados / Cancelados / Rejeitados', `${pkg.totals.authorizedCount} / ${pkg.totals.cancelledCount} / ${pkg.totals.rejectedCount}`);
  w.drawField('Valor Liquido Autorizado', formatBRL(pkg.totals.totalAuthorizedNet));
  w.drawField('Total ISS Apurado', formatBRL(pkg.totals.totalIss));
  w.drawField('Dados Clinicos Incluidos', 'NAO (isolamento LGPD garantido)');

  w.drawSection('Relacao de Documentos');
  if (pkg.documents.length === 0) {
    w.drawParagraph('Nenhum documento emitido nesta competencia.');
  } else {
    for (const d of pkg.documents) {
      w.drawParagraph(
        `${d.model} #${d.number ?? '-'} | Status: ${d.status} | Amb.: ${d.is_simulated ? 'SIMULACAO' : d.environment} | Liquido: ${formatBRL(d.net_amount)} | Proto: ${d.protocol || '-'}`,
        9,
      );
    }
  }

  w.drawFooter(`EmissorBR - Pacote Contabil ${pkg.competence}`);
  return w.save();
}

export async function generateServiceOrderPdf(order: {
  orderNumber: string;
  status: string;
  contactName: string;
  equipmentInfo?: string | null;
  warrantyDays: number;
  totalParts: string | number;
  totalLabor: string | number;
  travelFee: string | number;
  totalAmount: string | number;
  partsItems: Array<{ description: string; quantity: number; unitPrice: number }>;
  laborItems: Array<{ description: string; quantity: number; unitPrice: number }>;
}): Promise<Buffer> {
  const w = new PdfWriter();
  await w.init();

  w.drawBanner('ORDEM DE SERVICO TECNICA - COMPROVANTE OPERACIONAL', 'teal');
  w.drawTitle(`Ordem de Servico ${order.orderNumber}`, `Cliente: ${order.contactName} | Situacao: ${order.status}`);

  w.drawSection('Equipamento e Garantia');
  w.drawField('Equipamento / Local', order.equipmentInfo || 'Nao informado');
  w.drawField('Garantia dos Servicos', `${order.warrantyDays} dias`);

  w.drawSection('Pecas / Materiais (Base NF-e / NFC-e)');
  if (order.partsItems.length === 0) {
    w.drawParagraph('Nenhuma peca lancada.');
  } else {
    for (const p of order.partsItems) {
      w.drawParagraph(`* ${p.description} (${p.quantity}x ${formatBRL(p.unitPrice)})`, 9.5);
    }
  }

  w.drawSection('Mao de Obra e Deslocamento (Base NFS-e)');
  if (order.laborItems.length === 0) {
    w.drawParagraph('Nenhum servico lancado.');
  } else {
    for (const l of order.laborItems) {
      w.drawParagraph(`* ${l.description} (${l.quantity}x ${formatBRL(l.unitPrice)})`, 9.5);
    }
  }
  w.drawField('Deslocamento Tecnico', formatBRL(order.travelFee));

  w.drawSection('Resumo Consolidado (Sem Duplicacao de Receita)');
  w.drawField('Total Pecas', formatBRL(order.totalParts));
  w.drawField('Total Mao de Obra + Desloc.', formatBRL(order.totalLabor));
  w.drawField('Total Geral da OS', formatBRL(order.totalAmount));

  w.drawFooter(`EmissorBR - Ordem de Servico ${order.orderNumber}`);
  return w.save();
}
