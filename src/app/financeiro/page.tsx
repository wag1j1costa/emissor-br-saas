'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useSession } from '@/components/SessionProvider';

function brl(v: string | number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export default function FinanceiroPage() {
  const { session } = useSession();
  const [regime, setRegime] = useState<'competencia' | 'caixa'>('competencia');
  const [data, setData] = useState<{
    summary: { totalReceivableOpen: string; totalPayableOpen: string; totalOverdue: string; cashIn: string; cashOut: string; netCashFlow: string };
    entries: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
  } | null>(null);
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [entryType, setEntryType] = useState<'RECEIVABLE' | 'PAYABLE'>('RECEIVABLE');
  const [installments, setInstallments] = useState('1');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/finance?regime=${regime}`, { cache: 'no-store' });
    if (res.ok) setData(await res.json());
  }, [regime]);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function addEntry(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entryType, description: desc, amount: Number(amount), installmentsTotal: Number(installments) }),
    });
    if (res.ok) {
      setMsg('Lançamento financeiro criado!');
      setDesc('');
      setAmount('');
      load();
    }
  }

  async function registerPayment(entryId: string, payAmount: number, action: 'pay' | 'reverse') {
    const res = await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, entryId, amount: payAmount, idempotencyKey: `${action}_${entryId}_${Date.now()}` }),
    });
    if (res.ok) {
      setMsg(action === 'pay' ? 'Baixa registrada no fluxo de caixa.' : 'Estorno registrado.');
      load();
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Financeiro (Separado da Assinatura SaaS)</h1>
            <p className="text-sm text-slate-600">Contas a receber e pagar, parcelas, baixas parciais, estornos e visão de competência vs caixa.</p>
          </div>
          <div className="flex gap-1 bg-slate-200 p-1 rounded-lg">
            <button type="button" onClick={() => setRegime('competencia')} className={`px-3 py-1.5 rounded text-xs font-semibold ${regime === 'competencia' ? 'bg-white text-slate-900' : 'text-slate-700'}`}>
              Regime de Competência
            </button>
            <button type="button" onClick={() => setRegime('caixa')} className={`px-3 py-1.5 rounded text-xs font-semibold ${regime === 'caixa' ? 'bg-white text-slate-900' : 'text-slate-700'}`}>
              Regime de Caixa
            </button>
          </div>
        </div>

        {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 text-sm">{msg}</div>}

        {data && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">A Receber em aberto</div><div className="text-xl font-bold text-teal-800 mt-1">{brl(data.summary.totalReceivableOpen)}</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">A Pagar em aberto</div><div className="text-xl font-bold text-slate-900 mt-1">{brl(data.summary.totalPayableOpen)}</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Inadimplência</div><div className="text-xl font-bold text-red-700 mt-1">{brl(data.summary.totalOverdue)}</div></div>
            <div className="bg-white border border-slate-200 rounded-xl p-4"><div className="text-xs text-slate-500">Fluxo de Caixa Líquido</div><div className="text-xl font-bold text-emerald-800 mt-1">{brl(data.summary.netCashFlow)}</div></div>
          </div>
        )}

        <form onSubmit={addEntry} className="bg-white border border-slate-200 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
          <select value={entryType} onChange={(e) => setEntryType(e.target.value as typeof entryType)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="RECEIVABLE">Conta a Receber</option>
            <option value="PAYABLE">Conta a Pagar</option>
          </select>
          <input required placeholder="Descrição" value={desc} onChange={(e) => setDesc(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input required type="number" step="0.01" placeholder="Valor total (R$)" value={amount} onChange={(e) => setAmount(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <input type="number" min={1} max={36} value={installments} onChange={(e) => setInstallments(e.target.value)} title="Parcelas" className="w-16 rounded-lg border border-slate-300 px-2 py-2 text-sm" />
            <button type="submit" className="flex-1 bg-teal-700 text-white rounded-lg text-xs font-semibold px-3">Lançar</button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
          {(data?.entries || []).length === 0 ? (
            <p className="p-5 text-sm text-slate-600">Nenhum lançamento financeiro encontrado.</p>
          ) : (
            (data?.entries || []).map((e) => {
              const total = Number(e.amount);
              const paid = Number(e.paid_amount || 0);
              const rem = Math.max(0, total - paid);
              return (
                <div key={String(e.id)} className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">
                      <span className={`text-[11px] px-2 py-0.5 rounded mr-2 ${e.entry_type === 'RECEIVABLE' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>
                        {e.entry_type === 'RECEIVABLE' ? 'RECEBER' : 'PAGAR'}
                      </span>
                      {String(e.description)}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Venc.: {String(e.due_date).slice(0, 10)} • Comp.: {String(e.competence)} • Pago: {brl(paid)} de {brl(total)} ({String(e.status)})
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {rem > 0 && (
                      <>
                        <button type="button" onClick={() => registerPayment(String(e.id), Number((rem / 2).toFixed(2)), 'pay')} className="text-xs bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded font-medium">
                          Baixa 50%
                        </button>
                        <button type="button" onClick={() => registerPayment(String(e.id), rem, 'pay')} className="text-xs bg-teal-700 text-white px-2.5 py-1 rounded font-semibold">
                          Quitar ({brl(rem)})
                        </button>
                      </>
                    )}
                    {paid > 0 && (
                      <button type="button" onClick={() => registerPayment(String(e.id), paid, 'reverse')} className="text-xs bg-red-50 text-red-800 border border-red-200 px-2.5 py-1 rounded font-medium">
                        Estornar
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </AppShell>
  );
}
