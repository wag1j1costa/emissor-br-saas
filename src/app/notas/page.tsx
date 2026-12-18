'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { SearchSelect } from '@/components/SearchSelect';
import { useSession } from '@/components/SessionProvider';
import { Download, Copy, RefreshCw, Ban, FileCode2, Briefcase } from 'lucide-react';

interface FiscalDocRow {
  id: string;
  model: string;
  environment: string;
  is_simulated: boolean;
  status: string;
  number: number | null;
  series: string;
  competence: string;
  access_key: string | null;
  protocol: string | null;
  public_description: string;
  net_amount: string;
  friendly_error: string | null;
  technical_error: Record<string, unknown> | null;
  recipient_snapshot: { name?: string; document?: string };
}

interface TemplateRow {
  id: string;
  name: string;
  model: string;
  recurrence_day: number | null;
  last_generated_competence: string | null;
}

function brl(v: string | number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export default function NotasPage() {
  const { session } = useSession();
  const [docs, setDocs] = useState<FiscalDocRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [modelFilter, setModelFilter] = useState('');
  const [competenceFilter, setCompetenceFilter] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Correção rápida de nota rejeitada
  const [fixingDocId, setFixingDocId] = useState<string | null>(null);
  const [fixMunCode, setFixMunCode] = useState('07498');
  const [fixLc116, setFixLc116] = useState('14.01');

  // Evento (Cancelamento / CC-e / Substituição)
  const [eventDocId, setEventDocId] = useState<string | null>(null);
  const [eventType, setEventType] = useState<'CANCEL' | 'CCE' | 'SUBSTITUTE'>('CANCEL');
  const [justification, setJustification] = useState('');

  const [accountantPkg, setAccountantPkg] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (statusFilter) qs.set('status', statusFilter);
    if (modelFilter) qs.set('model', modelFilter);
    if (competenceFilter) qs.set('competence', competenceFilter);

    const [dRes, tRes] = await Promise.all([
      fetch(`/api/fiscal/documents?${qs.toString()}`, { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/fiscal/templates', { cache: 'no-store' }).then((r) => r.json()),
    ]);
    setDocs(dRes.documents || []);
    setTemplates(tRes.templates || []);
  }, [statusFilter, modelFilter, competenceFilter]);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function handleFixAndRetransmit(docId: string) {
    setError('');
    setFeedback('');
    const detail = await fetch(`/api/fiscal/documents/${docId}`).then((r) => r.json());
    const firstItem = detail.items?.[0];
    if (firstItem) {
      await fetch(`/api/fiscal/documents/${docId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [{ id: firstItem.id, municipalServiceCode: fixMunCode, lc116Code: fixLc116, quantity: firstItem.quantity, unitPrice: firstItem.unit_price }],
        }),
      });
    }
    const txRes = await fetch(`/api/fiscal/documents/${docId}/transmit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const txData = await txRes.json();
    if (!txRes.ok || txData.status === 'rejected') {
      setError(txData.friendlyError || txData.error || 'Ainda rejeitada após correção.');
    } else {
      setFeedback(`Nota corrigida e autorizada (#${txData.number})!`);
      setFixingDocId(null);
    }
    load();
  }

  async function handleReconcile(docId: string) {
    setError('');
    const res = await fetch(`/api/fiscal/documents/${docId}/transmit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reconcile' }),
    });
    const data = await res.json();
    if (res.ok) setFeedback(`Reconciliação concluída: ${data.status} (#${data.number}).`);
    else setError(data.error || 'Erro ao reconciliar.');
    load();
  }

  async function handleCopyNextMonth(doc: FiscalDocRow) {
    const [y, m] = doc.competence.split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    const nextComp = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}`;
    const res = await fetch('/api/fiscal/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'copy_from', sourceDocId: doc.id, competence: nextComp }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback(`Rascunho criado para ${nextComp} a partir da nota #${doc.number ?? doc.id.slice(-4)} (sem duplicar). Transmita quando revisar.`);
      load();
    } else {
      setError(data.error || 'Erro ao copiar nota.');
    }
  }

  async function handleTransmitDraft(docId: string) {
    const res = await fetch(`/api/fiscal/documents/${docId}/transmit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = await res.json();
    if (res.ok && data.status === 'authorized') setFeedback(`Nota #${data.number} autorizada!`);
    else setError(data.friendlyError || data.error || 'Falha na transmissão.');
    load();
  }

  async function handleEventSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!eventDocId) return;
    setError('');
    const res = await fetch(`/api/fiscal/documents/${eventDocId}/transmit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'event', eventType, justification }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback(`Evento ${eventType} registrado (${data.protocol}). Original preservado sem edição.`);
      setEventDocId(null);
      setJustification('');
      load();
    } else {
      setError(data.error || 'Erro ao registrar evento.');
    }
  }

  async function handleAccountantPackage() {
    const comp = competenceFilter || new Date().toISOString().slice(0, 7);
    const res = await fetch(`/api/fiscal/accountant-package?competence=${comp}`);
    const data = await res.json();
    if (res.ok) setAccountantPkg(data);
    else setError(data.error || 'Sem permissão para pacote do contador.');
  }

  async function handleGenerateFromTemplate(tplId: string) {
    const comp = competenceFilter || new Date().toISOString().slice(0, 7);
    const res = await fetch('/api/fiscal/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'generate_for_competence', templateId: tplId, competence: comp }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback(data.idempotentHit ? `Rascunho recorrente para ${comp} já existe (duplicidade evitada).` : `Rascunho recorrente gerado para ${comp}. Revise antes de transmitir.`);
      load();
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Central de Notas</h1>
            <p className="text-sm text-slate-600">
              Diferenciamos claramente <strong>XML eletrônico</strong> do <strong>PDF/HTML auxiliar (DANFSe/DANFE)</strong>. Originais autorizados nunca são alterados.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/api/fiscal/accountant-package?competence=${competenceFilter || new Date().toISOString().slice(0, 7)}&format=pdf`}
              className="inline-flex items-center gap-2 bg-teal-700 text-white px-4 py-2 rounded-lg text-xs font-semibold hover:bg-teal-800"
            >
              <Download className="w-4 h-4" /> Relatório Contador (PDF)
            </a>
            <button
              type="button"
              onClick={handleAccountantPackage}
              className="inline-flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-semibold hover:bg-slate-800"
            >
              <Briefcase className="w-4 h-4" /> Pacote mensal (JSON)
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
          <select aria-label="Filtrar por modelo" value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">Todos os modelos</option>
            <option value="NFSE">NFS-e (Serviços)</option>
            <option value="NFE_55">NF-e 55 (Mercadorias)</option>
            <option value="NFCE_65">NFC-e 65 (Consumidor)</option>
          </select>
          <select aria-label="Filtrar por status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">Todas as situações</option>
            <option value="draft">Rascunho</option>
            <option value="authorized">Autorizada</option>
            <option value="rejected">Rejeitada</option>
            <option value="uncertain">Retorno Incerto (Timeout)</option>
            <option value="cancelled">Cancelada</option>
          </select>
          <input aria-label="Filtrar por competência" type="month" value={competenceFilter} onChange={(e) => setCompetenceFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="button" onClick={load} className="bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-sm font-semibold px-3 py-2">
            Atualizar lista
          </button>
        </div>

        {feedback && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3.5 text-sm">{feedback}</div>}
        {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-900 rounded-xl p-3.5 text-sm">{error}</div>}

        {accountantPkg && (
          <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Pacote Mensal do Contador — Competência {String(accountantPkg.competence)}</h2>
              <button type="button" onClick={() => setAccountantPkg(null)} className="text-xs underline">Fechar</button>
            </div>
            <p className="text-xs text-slate-300">{String(accountantPkg.note)} • Dados clínicos incluídos: <strong>NÃO</strong>.</p>
            <pre className="text-[11px] bg-slate-950 p-3 rounded-lg overflow-x-auto max-h-56">{JSON.stringify(accountantPkg.totals, null, 2)}</pre>
          </div>
        )}

        {/* Modelos favoritos e recorrência */}
        {templates.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h2 className="font-bold text-sm text-slate-900">Modelos favoritos e recorrência com revisão</h2>
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleGenerateFromTemplate(t.id)}
                  className="text-xs bg-teal-50 border border-teal-200 text-teal-900 px-3 py-1.5 rounded-lg font-medium hover:bg-teal-100"
                >
                  Gerar rascunho: {t.name} ({t.model})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Lista de documentos */}
        <div className="space-y-3">
          {docs.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
              Nenhuma nota encontrada para os filtros selecionados.
            </div>
          ) : (
            docs.map((doc) => (
              <div key={doc.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {doc.model} #{doc.number ?? 'Rascunho'}
                      </span>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        doc.status === 'authorized'
                          ? 'bg-emerald-100 text-emerald-900'
                          : doc.status === 'rejected'
                            ? 'bg-red-100 text-red-900'
                            : doc.status === 'uncertain'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-700'
                      }`}>
                        {doc.status}
                      </span>
                      <span className="text-[11px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-medium">
                        {doc.is_simulated ? 'SIMULAÇÃO' : doc.environment.toUpperCase()}
                      </span>
                      <span className="text-xs text-slate-500">Comp.: {doc.competence}</span>
                    </div>
                    <div className="text-sm text-slate-800 mt-1">
                      Cliente: <strong>{doc.recipient_snapshot?.name || 'Consumidor'}</strong> • {doc.public_description}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold text-teal-800">{brl(doc.net_amount)}</div>
                    {doc.protocol && <div className="text-[11px] font-mono text-slate-500">{doc.protocol}</div>}
                  </div>
                </div>

                {doc.friendly_error && (
                  <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-900 space-y-1">
                    <div className="font-semibold">{doc.friendly_error}</div>
                    {doc.technical_error && (
                      <details>
                        <summary className="cursor-pointer underline">Ver retorno técnico para o contador</summary>
                        <pre className="mt-1 text-[11px] overflow-x-auto">{JSON.stringify(doc.technical_error, null, 2)}</pre>
                      </details>
                    )}
                  </div>
                )}

                {/* Ações por estado */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  {doc.status === 'draft' && (
                    <button type="button" onClick={() => handleTransmitDraft(doc.id)} className="text-xs bg-teal-700 text-white px-3 py-1.5 rounded-lg font-semibold">
                      Transmitir rascunho
                    </button>
                  )}
                  {doc.status === 'rejected' && (
                    <button type="button" onClick={() => setFixingDocId(doc.id)} className="text-xs bg-amber-700 text-white px-3 py-1.5 rounded-lg font-semibold">
                      Corrigir código e retransmitir
                    </button>
                  )}
                  {doc.status === 'uncertain' && (
                    <button type="button" onClick={() => handleReconcile(doc.id)} className="inline-flex items-center gap-1 text-xs bg-amber-700 text-white px-3 py-1.5 rounded-lg font-semibold">
                      <RefreshCw className="w-3.5 h-3.5" /> Consultar / Reconciliar timeout
                    </button>
                  )}
                  {doc.status === 'authorized' && (
                    <>
                      <a href={`/api/fiscal/documents/${doc.id}/download?format=pdf`} className="inline-flex items-center gap-1 text-xs bg-teal-700 hover:bg-teal-800 text-white px-3 py-1.5 rounded-lg font-semibold">
                        <Download className="w-3.5 h-3.5" /> Baixar PDF
                      </a>
                      <a href={`/api/fiscal/documents/${doc.id}/download?format=xml`} className="inline-flex items-center gap-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-900 px-3 py-1.5 rounded-lg font-medium">
                        <FileCode2 className="w-3.5 h-3.5" /> Baixar XML
                      </a>
                      <a href={`/api/fiscal/documents/${doc.id}/download?format=aux`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1.5 rounded-lg font-medium">
                        HTML
                      </a>
                      <button type="button" onClick={() => handleCopyNextMonth(doc)} className="inline-flex items-center gap-1 text-xs bg-teal-50 border border-teal-200 text-teal-900 px-3 py-1.5 rounded-lg font-medium">
                        <Copy className="w-3.5 h-3.5" /> Copiar p/ mês seguinte
                      </button>
                      <button type="button" onClick={() => { setEventDocId(doc.id); setEventType('CANCEL'); }} className="inline-flex items-center gap-1 text-xs bg-red-50 border border-red-200 text-red-800 px-3 py-1.5 rounded-lg font-medium">
                        <Ban className="w-3.5 h-3.5" /> Cancelar / Evento
                      </button>
                    </>
                  )}
                </div>

                {fixingDocId === doc.id && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <SearchSelect
                        label="Classificação Nacional (LC 116)"
                        kind="lc116"
                        value={fixLc116}
                        onChange={(val) => setFixLc116(val)}
                        compact
                      />
                      <SearchSelect
                        label="Código Municipal do Serviço"
                        kind="municipal_service"
                        value={fixMunCode}
                        onChange={(val, opt) => {
                          setFixMunCode(val);
                          if (opt?.meta?.lc116Code) setFixLc116(String(opt.meta.lc116Code));
                        }}
                        compact
                      />
                    </div>
                    <button type="button" onClick={() => handleFixAndRetransmit(doc.id)} className="bg-teal-700 text-white px-3 py-1.5 rounded text-xs font-semibold">
                      Salvar correção e reenviar
                    </button>
                  </div>
                )}

                {eventDocId === doc.id && (
                  <form onSubmit={handleEventSubmit} className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap gap-2 items-center">
                      <select value={eventType} onChange={(e) => setEventType(e.target.value as typeof eventType)} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
                        <option value="CANCEL">Cancelamento</option>
                        {doc.model === 'NFSE' && <option value="SUBSTITUTE">Substituição (NFS-e)</option>}
                        {doc.model === 'NFE_55' && <option value="CCE">Carta de Correção (CC-e NF-e 55)</option>}
                      </select>
                      <input
                        required
                        minLength={15}
                        placeholder="Justificativa formal (mínimo 15 caracteres)"
                        value={justification}
                        onChange={(e) => setJustification(e.target.value)}
                        className="flex-1 min-w-[220px] rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                      />
                      <button type="submit" className="bg-red-700 text-white px-3 py-1 rounded text-xs font-semibold">Confirmar evento</button>
                      <button type="button" onClick={() => setEventDocId(null)} className="text-xs text-slate-600">Fechar</button>
                    </div>
                  </form>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
