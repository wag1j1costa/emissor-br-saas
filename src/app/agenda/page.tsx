'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useSession } from '@/components/SessionProvider';
import { Wrench, ArrowRight } from 'lucide-react';

interface DealRow {
  id: string;
  title: string;
  contact_name: string;
  stage: string;
  total_amount: string;
  valid_until: string | null;
}

interface ServiceOrderRow {
  id: string;
  order_number: string;
  contact_name: string;
  status: string;
  equipment_info: string | null;
  warranty_days: number;
  total_parts: string;
  total_labor: string;
  total_amount: string;
  linked_fiscal_doc_ids: string[];
}

export default function AgendaOsPage() {
  const { session } = useSession();
  const [deals, setDeals] = useState<DealRow[]>([]);
  const [orders, setOrders] = useState<ServiceOrderRow[]>([]);
  const [feedback, setFeedback] = useState('');
  const [planResult, setPlanResult] = useState<{
    guidance: string;
    totalParts: string;
    totalLabor: string;
    totalConsolidatedRevenue: string;
    reviewReasons: string[];
    createdDocIds: string[];
  } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch('/api/service-orders', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setDeals(data.deals || []);
      setOrders(data.serviceOrders || []);
    }
  }, []);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function convertOrder(orderId: string) {
    setFeedback('');
    const res = await fetch('/api/service-orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'convert_to_fiscal', serviceOrderId: orderId }),
    });
    const data = await res.json();
    if (res.ok) {
      setPlanResult({ ...data.plan, createdDocIds: data.createdDocIds });
      setFeedback('Rascunhos fiscais vinculados gerados sem duplicar o faturamento!');
      load();
    } else {
      setFeedback(data.error || 'Erro ao converter OS.');
    }
  }

  async function advanceDeal(id: string, stage: string) {
    await fetch('/api/service-orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'update_deal', id, stage }),
    });
    load();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Funil Comercial, Orçamentos e Ordens de Serviço</h1>
          <p className="text-sm text-slate-600">
            Para técnicos: registre equipamento, peças, mão de obra, deslocamento e garantia. Operações mistas separam bases fiscais sem duplicar receita.
            {session?.org.healthModuleEnabled && ' (A agenda clínica de Saúde permanece isolada no módulo Saúde.)'}
          </p>
        </div>

        {feedback && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3.5 text-sm">{feedback}</div>}

        {planResult && (
          <div className="bg-sky-50 border border-sky-300 rounded-2xl p-5 space-y-2 text-sm text-sky-950">
            <div className="font-bold">Plano Fiscal de Operação Mista (Sem Duplicação de Receita)</div>
            <p>{planResult.guidance}</p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="bg-white rounded-lg p-2 border border-sky-200">Peças (NF-e/NFC-e): <strong>R$ {planResult.totalParts}</strong></div>
              <div className="bg-white rounded-lg p-2 border border-sky-200">Serviço + Desloc. (NFS-e): <strong>R$ {planResult.totalLabor}</strong></div>
              <div className="bg-white rounded-lg p-2 border border-sky-200">Receita Total Consolidada: <strong>R$ {planResult.totalConsolidatedRevenue}</strong></div>
            </div>
            {planResult.reviewReasons.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-amber-900">
                {planResult.reviewReasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
            <Link href="/notas" className="inline-flex items-center gap-1 text-xs font-bold text-teal-800 underline">
              Abrir {planResult.createdDocIds.length} rascunho(s) vinculado(s) na Central de Notas <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Ordens de Serviço */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Wrench className="w-4 h-4 text-teal-700" /> Ordens de Serviço Técnicas
          </h2>
          {orders.length === 0 ? (
            <p className="text-sm text-slate-600">Nenhuma ordem de serviço cadastrada.</p>
          ) : (
            <div className="space-y-3">
              {orders.map((o) => (
                <div key={o.id} className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 text-sm">
                    <div className="font-bold text-slate-900">
                      {o.order_number} — {o.contact_name}{' '}
                      <span className="text-xs bg-slate-100 px-2 py-0.5 rounded ml-1">{o.status}</span>
                    </div>
                    <div className="text-xs text-slate-600">
                      Equipamento: {o.equipment_info || '—'} • Garantia: {o.warranty_days} dias
                    </div>
                    <div className="text-xs text-slate-700">
                      Peças: <strong>R$ {o.total_parts}</strong> • Mão de obra + desloc.: <strong>R$ {o.total_labor}</strong> • Total consolidado:{' '}
                      <strong className="text-teal-800">R$ {o.total_amount}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/service-orders/${o.id}/pdf`}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-900 px-3 py-2 rounded-lg text-xs font-semibold"
                    >
                      Baixar OS (PDF)
                    </a>
                    <button
                      type="button"
                      onClick={() => convertOrder(o.id)}
                      className="bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 rounded-lg text-xs font-semibold"
                    >
                      Gerar rascunhos fiscais (sem duplicar)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Funil Comercial */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
          <h2 className="font-bold text-slate-900">Funil Comercial e Orçamentos</h2>
          {deals.length === 0 ? (
            <p className="text-sm text-slate-600">Nenhuma oportunidade comercial ativa.</p>
          ) : (
            <div className="space-y-2">
              {deals.map((d) => (
                <div key={d.id} className="border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">{d.title}</div>
                    <div className="text-xs text-slate-600">
                      Cliente: {d.contact_name} • Etapa: <strong>{d.stage}</strong> • Total: R$ {d.total_amount}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {d.stage !== 'aprovado' && (
                      <button type="button" onClick={() => advanceDeal(d.id, 'aprovado')} className="text-xs bg-emerald-700 text-white px-3 py-1 rounded-lg font-semibold">
                        Aprovar orçamento
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
