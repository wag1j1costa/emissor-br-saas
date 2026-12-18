'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Decimal from 'decimal.js';
import { AppShell } from '@/components/AppShell';
import { SearchSelect } from '@/components/SearchSelect';
import { useSession } from '@/components/SessionProvider';
import { CheckCircle2, AlertCircle, UserPlus, Eye, EyeOff, Send } from 'lucide-react';

interface Issuer {
  id: string;
  legal_name: string;
  document: string;
  tax_regime: string;
  city_name: string;
  state_uf: string;
  fiscal_environment: 'demo' | 'homologacao' | 'producao';
}

interface Contact {
  id: string;
  name: string;
  document: string | null;
  person_type: string;
}

interface CatalogItem {
  id: string;
  item_type: 'SERVICE' | 'PRODUCT';
  name: string;
  public_description: string;
  unit: string;
  unit_price: string;
  lc116_code: string | null;
  municipal_service_code: string | null;
  ncm: string | null;
  cfop_default: string | null;
  cst_csosn_default: string | null;
  iss_rate: string | null;
}

function brl(v: number | string) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export default function EmitirPage() {
  const { session } = useSession();
  const [step, setStep] = useState(1);
  const [showFiscalDetails, setShowFiscalDetails] = useState(false);

  const [issuers, setIssuers] = useState<Issuer[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);

  // Campos da emissão em 4 etapas
  const [issuerId, setIssuerId] = useState('');
  const [model, setModel] = useState<'NFSE' | 'NFE_55' | 'NFCE_65'>('NFSE');
  const [competence, setCompetence] = useState(new Date().toISOString().slice(0, 7));
  const [recipientId, setRecipientId] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('450');
  const [lc116Code, setLc116Code] = useState('14.01');
  const [municipalCode, setMunicipalCode] = useState('07498');
  const [ncm, setNcm] = useState('84143011');
  const [cfop, setCfop] = useState('5102');
  const [cstCsosn, setCstCsosn] = useState('102');
  const [ibsCbsCst, setIbsCbsCst] = useState('000');

  const [discountAmount, setDiscountAmount] = useState('0');
  const [issRate, setIssRate] = useState('0');
  const [issRetained, setIssRetained] = useState(false);
  const [irrf, setIrrf] = useState('0');
  const [inss, setInss] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('PIX');
  const [paymentReceived, setPaymentReceived] = useState('');
  const [contingencyMode, setContingencyMode] = useState(false);
  const [confirmRealOperation, setConfirmRealOperation] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => `web_${Date.now()}`);

  // Cadastro rápido de cliente sem sair da emissão
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcDoc, setQcDoc] = useState('');
  const [qcEmail, setQcEmail] = useState('');
  const [qcMsg, setQcMsg] = useState('');

  // Resultado da emissão
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [technicalError, setTechnicalError] = useState<Record<string, unknown> | null>(null);
  const [emittedDoc, setEmittedDoc] = useState<{
    id: string;
    status: string;
    number?: number;
    accessKey?: string;
    protocol?: string;
    isSimulated?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!session) return;
    Promise.all([
      fetch('/api/issuers').then((r) => r.json()),
      fetch('/api/contacts').then((r) => r.json()),
      fetch('/api/catalog').then((r) => r.json()),
    ]).then(([issData, cntData, catData]) => {
      const issList = issData.issuers || [];
      setIssuers(issList);
      if (issList.length > 0) setIssuerId(issList[0].id);

      const cntList = cntData.contacts || [];
      setContacts(cntList);
      if (cntList.length > 0) setRecipientId(cntList[0].id);

      const catList = catData.items || [];
      setCatalog(catList);
      const firstSrv =
        catList.find((c: CatalogItem) => c.item_type === 'SERVICE' && Boolean(c.municipal_service_code)) ||
        catList.find((c: CatalogItem) => c.item_type === 'SERVICE') ||
        catList[0];
      if (firstSrv) applyCatalogItem(firstSrv);
    });
  }, [session]);

  function applyCatalogItem(item: CatalogItem) {
    setSelectedCatalogId(item.id);
    setDescription(item.public_description);
    setUnitPrice(String(item.unit_price));
    if (item.item_type === 'SERVICE') {
      setModel('NFSE');
      setLc116Code(item.lc116_code || '');
      setMunicipalCode(item.municipal_service_code || '');
      setIssRate(String(item.iss_rate || '0'));
    } else {
      setModel('NFE_55');
      setNcm(item.ncm || '');
      setCfop(item.cfop_default || '5102');
      setCstCsosn(item.cst_csosn_default || '102');
    }
  }

  async function handleQuickClient(e: React.FormEvent) {
    e.preventDefault();
    setQcMsg('');
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: qcName, document: qcDoc, email: qcEmail, roles: ['cliente'] }),
    });
    const data = await res.json();
    if (!res.ok) {
      setQcMsg(data.error || 'Erro ao cadastrar cliente.');
      return;
    }
    const listRes = await fetch('/api/contacts').then((r) => r.json());
    setContacts(listRes.contacts || []);
    setRecipientId(data.id);
    setQuickClientOpen(false);
    setQcName('');
    setQcDoc('');
    setQcEmail('');
  }

  const activeIssuer = issuers.find((i) => i.id === issuerId);
  const activeRecipient = contacts.find((c) => c.id === recipientId);
  const grossDec = new Decimal(quantity || 0).mul(unitPrice || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const discDec = new Decimal(discountAmount || 0);
  const issAmt = Decimal.max(0, grossDec.minus(discDec)).mul(issRate || 0).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const retTotal = new Decimal(irrf || 0).plus(inss || 0).plus(issRetained ? issAmt : 0);
  const netDec = Decimal.max(0, grossDec.minus(discDec).minus(retTotal));

  async function handleTransmit() {
    setErrorMsg('');
    setTechnicalError(null);
    setSubmitting(true);
    try {
      // 1. Cria rascunho idempotente
      const draftRes = await fetch('/api/fiscal/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          issuerId,
          model,
          idempotencyKey,
          competence,
          recipientContactId: recipientId || null,
          publicDescription: description,
          discountAmount: Number(discountAmount || 0),
          issRate: Number(issRate || 0),
          issRetained,
          retentions: { irrf: Number(irrf || 0), inss: Number(inss || 0) },
          paymentMethod,
          paymentReceived: paymentReceived ? Number(paymentReceived) : netDec.toNumber(),
          contingencyMode,
          items: [
            {
              catalogItemId: selectedCatalogId || null,
              itemType: model === 'NFSE' ? 'SERVICE' : 'PRODUCT',
              description,
              quantity: Number(quantity || 1),
              unit: 'UN',
              unitPrice: Number(unitPrice || 0),
              lc116Code: model === 'NFSE' ? lc116Code : null,
              municipalServiceCode: model === 'NFSE' ? municipalCode : null,
              ncm: model !== 'NFSE' ? ncm : null,
              cfop: model !== 'NFSE' ? cfop : null,
              cstCsosn: model !== 'NFSE' ? cstCsosn : null,
            },
          ],
        }),
      });
      const draftData = await draftRes.json();
      if (!draftRes.ok) {
        setErrorMsg(draftData.error || 'Erro ao salvar rascunho.');
        return;
      }

      // 2. Transmite documento
      const txRes = await fetch(`/api/fiscal/documents/${draftData.id}/transmit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmRealOperation }),
      });
      const txData = await txRes.json();
      if (!txRes.ok) {
        setErrorMsg(txData.error || 'Falha ao transmitir nota.');
        return;
      }

      if (txData.status === 'rejected' || txData.status === 'uncertain') {
        setErrorMsg(txData.friendlyError || 'A nota foi rejeitada. Verifique os detalhes.');
        setTechnicalError(txData.technicalError || null);
        setEmittedDoc({ id: draftData.id, status: txData.status });
        return;
      }

      setEmittedDoc({
        id: draftData.id,
        status: txData.status,
        number: txData.number,
        accessKey: txData.accessKey,
        protocol: txData.protocol,
        isSimulated: txData.isSimulated,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Emitir Nota Fiscal</h1>
            <p className="text-sm text-slate-600">Fluxo guiado em 4 etapas — linguagem simples com opção de detalhes fiscais.</p>
          </div>
          <button
            type="button"
            onClick={() => setShowFiscalDetails((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
          >
            {showFiscalDetails ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {showFiscalDetails ? 'Ocultar detalhes fiscais' : 'Mostrar detalhes fiscais'}
          </button>
        </div>

        {/* Barra das 4 etapas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {['1. Destinatário', '2. Itens', '3. Valores', '4. Revisão'].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx + 1)}
              className={`p-3 rounded-xl border text-left text-xs sm:text-sm font-semibold ${
                step === idx + 1
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {emittedDoc && emittedDoc.status === 'authorized' && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-5 space-y-3" role="status">
            <div className="flex items-center gap-2 text-emerald-900 font-bold text-lg">
              <CheckCircle2 className="w-6 h-6" />
              <span>
                {model} #{emittedDoc.number} {emittedDoc.isSimulated ? 'emitida em SIMULAÇÃO (sem valor fiscal)' : 'autorizada'}!
              </span>
            </div>
            <p className="text-xs text-emerald-900">
              Chave/Ref.: <code className="font-mono">{emittedDoc.accessKey}</code> • Protocolo: <code className="font-mono">{emittedDoc.protocol}</code>
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/fiscal/documents/${emittedDoc.id}/download?format=pdf`}
                className="bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-semibold hover:bg-emerald-800"
              >
                Baixar PDF (DANFSe/DANFE)
              </a>
              <a
                href={`/api/fiscal/documents/${emittedDoc.id}/download?format=xml`}
                className="bg-white border border-emerald-700 text-emerald-900 px-4 py-2 rounded-lg text-xs font-semibold hover:bg-emerald-100"
              >
                Baixar XML ({emittedDoc.isSimulated ? 'Simulado' : 'Oficial'})
              </a>
              <a
                href={`/api/fiscal/documents/${emittedDoc.id}/download?format=aux`}
                target="_blank"
                rel="noreferrer"
                className="bg-white border border-slate-300 text-slate-800 px-3 py-2 rounded-lg text-xs font-medium"
              >
                Visualizar HTML
              </a>
              <Link href="/notas" className="bg-white border border-slate-300 text-slate-800 px-4 py-2 rounded-lg text-xs font-semibold">
                Ver na Central de Notas
              </Link>
              <button
                type="button"
                onClick={() => {
                  setEmittedDoc(null);
                  setIdempotencyKey(`web_${Date.now()}`);
                  setStep(1);
                }}
                className="text-xs font-semibold text-teal-800 underline ml-auto"
              >
                Nova emissão
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="bg-red-50 border border-red-300 rounded-2xl p-4 space-y-2">
            <div className="flex items-start gap-2 text-red-900 text-sm font-semibold">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {emittedDoc?.id && (
              <Link href="/notas" className="inline-block text-xs font-semibold text-red-900 underline">
                Abrir nota rejeitada na Central de Notas para corrigir sem duplicar →
              </Link>
            )}
            {technicalError && (
              <details className="text-xs text-red-900 bg-white/80 rounded-lg p-2.5 border border-red-200">
                <summary className="cursor-pointer font-semibold">Retorno técnico para o contador</summary>
                <pre className="mt-2 overflow-x-auto text-[11px]">{JSON.stringify(technicalError, null, 2)}</pre>
              </details>
            )}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-6 shadow-sm">
          {/* ETAPA 1: DESTINATÁRIO E EMISSOR */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="emit-issuer" className="block text-sm font-medium text-slate-800">Emissor (sua empresa)</label>
                  <select
                    id="emit-issuer"
                    value={issuerId}
                    onChange={(e) => setIssuerId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {issuers.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.legal_name} ({i.tax_regime} • {i.fiscal_environment.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="emit-model" className="block text-sm font-medium text-slate-800">Tipo de documento</label>
                  <select
                    id="emit-model"
                    value={model}
                    onChange={(e) => setModel(e.target.value as typeof model)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="NFSE">NFS-e — Prestação de Serviços (Padrão Nacional)</option>
                    <option value="NFE_55">NF-e Modelo 55 — Venda de Produtos / Peças (B2B/Geral)</option>
                    <option value="NFCE_65">NFC-e Modelo 65 — Venda ao Consumidor Final</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="emit-client" className="block text-sm font-medium text-slate-800">
                    Para quem é a nota (Tomador / Destinatário)
                  </label>
                  <button
                    type="button"
                    onClick={() => setQuickClientOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Cadastrar cliente sem sair
                  </button>
                </div>
                <select
                  id="emit-client"
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{model === 'NFCE_65' ? 'Consumidor final não identificado' : 'Selecione um cliente...'}</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.document ? `— ${c.document}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {quickClientOpen && (
                <form onSubmit={handleQuickClient} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="font-semibold text-sm text-slate-900">Cadastro rápido de cliente</div>
                  {qcMsg && <div className="text-xs text-red-700">{qcMsg}</div>}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      required
                      placeholder="Nome ou Razão Social"
                      value={qcName}
                      onChange={(e) => setQcName(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <input
                      required
                      placeholder="CPF ou CNPJ (num./alfanum.)"
                      value={qcDoc}
                      onChange={(e) => setQcDoc(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="email"
                      placeholder="E-mail (opcional)"
                      value={qcEmail}
                      onChange={(e) => setQcEmail(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="bg-teal-700 text-white px-4 py-1.5 rounded-lg text-xs font-semibold">
                      Salvar e selecionar cliente
                    </button>
                    <button type="button" onClick={() => setQuickClientOpen(false)} className="text-xs text-slate-600 px-3">
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* ETAPA 2: ITENS */}
          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label htmlFor="emit-cat" className="block text-sm font-medium text-slate-800">
                  Escolher do catálogo (preenche padrões editáveis)
                </label>
                <select
                  id="emit-cat"
                  value={selectedCatalogId}
                  onChange={(e) => {
                    const found = catalog.find((c) => c.id === e.target.value);
                    if (found) applyCatalogItem(found);
                  }}
                  className="mt-1 w-full max-w-full min-w-0 truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Preencher manualmente...</option>
                  {catalog.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.item_type === 'SERVICE' ? 'Serviço' : 'Produto'}] {c.name} — {brl(c.unit_price)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="emit-desc" className="block text-sm font-medium text-slate-800">
                  Descrição pública (texto que vai na nota — nunca inclua dados clínicos sensíveis)
                </label>
                <textarea
                  id="emit-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="emit-qty" className="block text-sm font-medium text-slate-800">Quantidade</label>
                  <input id="emit-qty" type="number" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="emit-price" className="block text-sm font-medium text-slate-800">Valor unitário (R$)</label>
                  <input id="emit-price" type="number" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="emit-comp" className="block text-sm font-medium text-slate-800">Competência (mês)</label>
                  <input id="emit-comp" type="month" value={competence} onChange={(e) => setCompetence(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>

              {(showFiscalDetails || model !== 'NFSE') && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {model === 'NFSE' ? (
                    <>
                      <SearchSelect
                        id="emit-lc116"
                        label="Classificação Nacional (LC 116)"
                        kind="lc116"
                        value={lc116Code}
                        onChange={(val) => setLc116Code(val)}
                        placeholder="Pesquisar por código (ex.: 14.01) ou descrição..."
                        compact
                      />
                      <SearchSelect
                        id="emit-cmun"
                        label="Código Municipal do Serviço"
                        kind="municipal_service"
                        value={municipalCode}
                        onChange={(val, opt) => {
                          setMunicipalCode(val);
                          if (opt?.meta?.lc116Code) setLc116Code(String(opt.meta.lc116Code));
                        }}
                        placeholder="Pesquisar serviço municipal..."
                        compact
                      />
                    </>
                  ) : (
                    <>
                      <SearchSelect
                        id="emit-ncm"
                        label="NCM (8 dígitos)"
                        kind="ncm"
                        value={ncm}
                        onChange={(val, opt) => {
                          setNcm(val);
                          if (opt?.meta?.defaultCfop) setCfop(String(opt.meta.defaultCfop));
                        }}
                        placeholder="Pesquisar NCM por código ou produto..."
                        compact
                      />
                      <SearchSelect
                        id="emit-cfop"
                        label="CFOP (Natureza da Operação)"
                        kind="cfop"
                        value={cfop}
                        onChange={(val) => setCfop(val)}
                        placeholder="Pesquisar CFOP (ex.: 5102, venda, devolução)..."
                        compact
                      />
                      <SearchSelect
                        id="emit-cst"
                        label="CSOSN (Simples/MEI) ou CST ICMS"
                        kind="cst_csosn"
                        value={cstCsosn}
                        onChange={(val) => setCstCsosn(val)}
                        placeholder="Pesquisar CSOSN / CST..."
                        compact
                      />
                      <SearchSelect
                        id="emit-ibscbs"
                        label="IBS / CBS — Reforma Tributária (NT 2025.002)"
                        kind="ibs_cbs"
                        value={ibsCbsCst}
                        onChange={(val) => setIbsCbsCst(val)}
                        placeholder="Pesquisar CST IBS/CBS..."
                        compact
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ETAPA 3: VALORES E PAGAMENTO */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="emit-disc" className="block text-sm font-medium text-slate-800">Desconto (R$)</label>
                  <input id="emit-disc" type="number" step="0.01" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="emit-pay" className="block text-sm font-medium text-slate-800">Forma de pagamento</label>
                  <select id="emit-pay" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="PIX">PIX</option>
                    <option value="BOLETO">Boleto Bancário</option>
                    <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                    <option value="CARTAO_DEBITO">Cartão de Débito</option>
                    <option value="DINHEIRO">Dinheiro</option>
                  </select>
                </div>
                {model === 'NFCE_65' && (
                  <div>
                    <label htmlFor="emit-rec" className="block text-sm font-medium text-slate-800">Valor recebido (p/ troco)</label>
                    <input id="emit-rec" type="number" step="0.01" value={paymentReceived} onChange={(e) => setPaymentReceived(e.target.value)} placeholder={netDec.toFixed(2)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                )}
              </div>

              {model === 'NFSE' && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-800">ISS e Retenções na fonte (MEI normalmente deixa 0%)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="emit-iss" className="block text-xs font-medium text-slate-700">Alíquota ISS (%)</label>
                      <input id="emit-iss" type="number" step="0.01" value={issRate} onChange={(e) => setIssRate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm" />
                    </div>
                    <div>
                      <label htmlFor="emit-irrf" className="block text-xs font-medium text-slate-700">IRRF Retido (R$)</label>
                      <input id="emit-irrf" type="number" step="0.01" value={irrf} onChange={(e) => setIrrf(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm" />
                    </div>
                    <div>
                      <label htmlFor="emit-inss" className="block text-xs font-medium text-slate-700">INSS Retido (R$)</label>
                      <input id="emit-inss" type="number" step="0.01" value={inss} onChange={(e) => setInss(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm" />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-800 pt-5">
                      <input type="checkbox" checked={issRetained} onChange={(e) => setIssRetained(e.target.checked)} />
                      ISS retido pelo cliente
                    </label>
                  </div>
                </div>
              )}

              {model === 'NFCE_65' && (
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" checked={contingencyMode} onChange={(e) => setContingencyMode(e.target.checked)} />
                  Emitir em contingência offline (simulada)
                </label>
              )}
            </div>
          )}

          {/* ETAPA 4: REVISÃO COMPLETA */}
          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">Revisão final antes de transmitir</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div><span className="text-xs text-slate-500 block">Emissor</span><strong>{activeIssuer?.legal_name || '—'}</strong></div>
                <div><span className="text-xs text-slate-500 block">Destinatário</span><strong>{activeRecipient?.name || 'Consumidor não identificado'}</strong></div>
                <div><span className="text-xs text-slate-500 block">Ambiente</span><strong className="uppercase">{activeIssuer?.fiscal_environment || 'demo'}</strong></div>
                <div><span className="text-xs text-slate-500 block">Competência / Modelo</span><strong>{competence} • {model}</strong></div>
                <div className="sm:col-span-2"><span className="text-xs text-slate-500 block">Descrição pública</span><span>{description}</span></div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div className="border border-slate-200 rounded-xl p-3"><span className="text-xs text-slate-500 block">Bruto</span><strong>{brl(grossDec.toFixed(2))}</strong></div>
                <div className="border border-slate-200 rounded-xl p-3"><span className="text-xs text-slate-500 block">Descontos</span><strong>{brl(discDec.toFixed(2))}</strong></div>
                <div className="border border-slate-200 rounded-xl p-3"><span className="text-xs text-slate-500 block">Retenções</span><strong>{brl(retTotal.toFixed(2))}</strong></div>
                <div className="border border-teal-300 bg-teal-50 rounded-xl p-3"><span className="text-xs text-teal-800 block">Líquido</span><strong className="text-teal-900 text-base">{brl(netDec.toFixed(2))}</strong></div>
              </div>

              {activeIssuer && activeIssuer.fiscal_environment !== 'demo' && (
                <label className="flex items-start gap-2.5 bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-sm text-amber-950">
                  <input type="checkbox" checked={confirmRealOperation} onChange={(e) => setConfirmRealOperation(e.target.checked)} className="mt-1" />
                  <span>Confirmo explicitamente a transmissão no ambiente <strong>{activeIssuer.fiscal_environment.toUpperCase()}</strong> após revisar valores, cliente e códigos fiscais.</span>
                </label>
              )}
            </div>
          )}

          {/* Botões de navegação */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep((s) => s - 1)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              Voltar
            </button>
            {step < 4 ? (
              <button
                type="button"
                onClick={() => {
                  setStep((s) => s + 1);
                  if (typeof window !== 'undefined') window.scrollTo(0, 0);
                }}
                className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
              >
                Continuar
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={handleTransmit}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Transmitindo...' : activeIssuer?.fiscal_environment === 'demo' ? 'Emitir nota de teste (Simulação)' : 'Confirmar e transmitir'}
              </button>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
