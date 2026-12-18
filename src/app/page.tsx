'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  FilePlus2,
  AlertTriangle,
  TrendingUp,
  Wallet,
  XCircle,
  CalendarClock,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { LandingPage } from '@/components/LandingPage';
import { useSession } from '@/components/SessionProvider';

interface DashboardData {
  competence: string;
  kpis: {
    billedMonth: string;
    receivedMonth: string;
    billedVsReceivedDiff: string;
    rejectedCount: number;
    upcomingDueCount: number;
    pendenciesCount: number;
  };
  drilldown: {
    billedDocs: Array<{ id: string; model: string; number: number | null; net_amount: string; status: string }>;
    rejectedDocs: Array<{ id: string; model: string; friendly_error: string | null; status: string }>;
    upcomingDue: Array<{ id: string; description: string; due_date: string; amount: string; paid_amount: string; status: string }>;
    pendencies: Array<{ id: string; severity: string; title: string; howToFix: string; href: string }>;
  };
}

function brl(v: string | number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export default function DashboardPage() {
  const { session, loading: sessionLoading } = useSession();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeDrill, setActiveDrill] = useState<'pendencies' | 'billed' | 'rejected' | 'due'>('pendencies');

  useEffect(() => {
    if (!session) return;
    fetch('/api/dashboard', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setData(d);
        if (d && d.kpis.rejectedCount > 0) setActiveDrill('rejected');
        else if (d && d.kpis.pendenciesCount > 0) setActiveDrill('pendencies');
        else setActiveDrill('billed');
      })
      .finally(() => setLoading(false));
  }, [session]);

  if (!sessionLoading && !session) {
    return <LandingPage />;
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Topo com CTA principal Emitir nota */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Início — {session?.org.name}</h1>
            <p className="text-sm text-slate-600 mt-1">
              Competência atual: <strong>{data?.competence || '—'}</strong> • Acompanhe faturamento, recebimentos e pendências em linguagem simples.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/emitir"
              className="inline-flex items-center gap-2 bg-teal-700 hover:bg-teal-800 text-white px-5 py-3 rounded-xl font-semibold text-sm shadow-sm"
            >
              <FilePlus2 className="w-5 h-5" />
              Emitir nota
            </Link>
            <Link
              href="/onboarding"
              className="inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-3 rounded-xl font-medium text-sm"
            >
              Assistente inicial
            </Link>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-28 rounded-xl bg-slate-200/70 animate-pulse" />
            ))}
          </div>
        ) : data ? (
          <>
            {/* KPIs clicáveis com drill-down */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <button
                type="button"
                onClick={() => setActiveDrill('billed')}
                className={`text-left bg-white border rounded-xl p-4 transition-all hover:shadow-sm ${
                  activeDrill === 'billed' ? 'border-teal-600 ring-2 ring-teal-100' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-slate-600 text-xs font-medium">
                  <span>Faturado no mês (Competência)</span>
                  <TrendingUp className="w-4 h-4 text-teal-700" />
                </div>
                <div className="text-xl font-bold text-slate-900 mt-2">{brl(data.kpis.billedMonth)}</div>
                <div className="text-xs text-teal-700 mt-1">Ver notas faturadas →</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveDrill('due')}
                className="text-left bg-white border border-slate-200 rounded-xl p-4 hover:shadow-sm"
              >
                <div className="flex items-center justify-between text-slate-600 text-xs font-medium">
                  <span>Recebido no mês (Caixa)</span>
                  <Wallet className="w-4 h-4 text-emerald-700" />
                </div>
                <div className="text-xl font-bold text-emerald-800 mt-2">{brl(data.kpis.receivedMonth)}</div>
                <div className="text-xs text-slate-600 mt-1">
                  Diferença p/ faturado: <strong>{brl(data.kpis.billedVsReceivedDiff)}</strong>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveDrill('rejected')}
                className={`text-left bg-white border rounded-xl p-4 transition-all hover:shadow-sm ${
                  activeDrill === 'rejected' ? 'border-red-600 ring-2 ring-red-100' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-slate-600 text-xs font-medium">
                  <span>Notas rejeitadas / incertas</span>
                  <XCircle className="w-4 h-4 text-red-600" />
                </div>
                <div className="text-xl font-bold text-red-700 mt-2">{data.kpis.rejectedCount}</div>
                <div className="text-xs text-red-700 mt-1">Corrigir agora →</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveDrill('due')}
                className={`text-left bg-white border rounded-xl p-4 transition-all hover:shadow-sm ${
                  activeDrill === 'due' ? 'border-amber-600 ring-2 ring-amber-100' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-slate-600 text-xs font-medium">
                  <span>Vencimentos em aberto</span>
                  <CalendarClock className="w-4 h-4 text-amber-700" />
                </div>
                <div className="text-xl font-bold text-slate-900 mt-2">{data.kpis.upcomingDueCount}</div>
                <div className="text-xs text-amber-800 mt-1">Abrir financeiro →</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveDrill('pendencies')}
                className={`text-left bg-white border rounded-xl p-4 transition-all hover:shadow-sm ${
                  activeDrill === 'pendencies' ? 'border-slate-800 ring-2 ring-slate-200' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between text-slate-600 text-xs font-medium">
                  <span>Pendências de configuração</span>
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                </div>
                <div className="text-xl font-bold text-slate-900 mt-2">{data.kpis.pendenciesCount}</div>
                <div className="text-xs text-slate-700 mt-1">Ver checklist →</div>
              </button>
            </div>

            {/* Painel de registros por trás do indicador selecionado (Drill-down) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              {activeDrill === 'pendencies' && (
                <div className="space-y-3">
                  <h2 className="font-bold text-slate-900 text-lg">Pendências de configuração</h2>
                  {data.drilldown.pendencies.length === 0 ? (
                    <div className="flex items-center gap-2 text-emerald-800 text-sm bg-emerald-50 p-4 rounded-xl">
                      <CheckCircle2 className="w-5 h-5" /> Tudo pronto para emissão no ambiente configurado!
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {data.drilldown.pendencies.map((p) => (
                        <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-amber-200 bg-amber-50/70 rounded-xl p-3.5">
                          <div>
                            <div className="font-semibold text-sm text-slate-900">{p.title}</div>
                            <div className="text-xs text-slate-700 mt-0.5">{p.howToFix}</div>
                          </div>
                          <Link href={p.href} className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline shrink-0">
                            Resolver <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeDrill === 'billed' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-slate-900 text-lg">Notas faturadas na competência ({data.competence})</h2>
                    <Link href="/notas" className="text-xs font-semibold text-teal-700 hover:underline">Ver todas na Central de Notas →</Link>
                  </div>
                  {data.drilldown.billedDocs.length === 0 ? (
                    <p className="text-sm text-slate-600">Nenhuma nota autorizada nesta competência ainda. Clique em &ldquo;Emitir nota&rdquo; para começar.</p>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {data.drilldown.billedDocs.map((d) => (
                        <div key={d.id} className="py-2.5 flex items-center justify-between text-sm">
                          <span className="font-medium text-slate-900">{d.model} #{d.number ?? '—'}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-semibold text-teal-800">{brl(d.net_amount)}</span>
                            <Link href="/notas" className="text-xs text-teal-700 underline">Abrir</Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeDrill === 'rejected' && (
                <div className="space-y-3">
                  <h2 className="font-bold text-slate-900 text-lg">Notas rejeitadas ou aguardando reconciliação</h2>
                  {data.drilldown.rejectedDocs.length === 0 ? (
                    <p className="text-sm text-slate-600">Nenhuma nota rejeitada ou incerta no momento.</p>
                  ) : (
                    <div className="space-y-2">
                      {data.drilldown.rejectedDocs.map((d) => (
                        <div key={d.id} className="border border-red-200 bg-red-50 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-sm text-red-900">{d.model} — Status: {d.status}</div>
                            <div className="text-xs text-red-800 mt-0.5">{d.friendly_error || 'Verifique detalhes na Central de Notas.'}</div>
                          </div>
                          <Link href="/notas" className="text-xs font-semibold text-red-900 underline shrink-0">
                            Corrigir na Central de Notas →
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeDrill === 'due' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-bold text-slate-900 text-lg">Vencimentos e cobranças em aberto</h2>
                    <Link href="/financeiro" className="text-xs font-semibold text-teal-700 hover:underline">Abrir Financeiro →</Link>
                  </div>
                  {data.drilldown.upcomingDue.length === 0 ? (
                    <p className="text-sm text-slate-600">Nenhum lançamento financeiro em aberto.</p>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {data.drilldown.upcomingDue.map((e) => (
                        <div key={e.id} className="py-2.5 flex items-center justify-between text-sm">
                          <div>
                            <div className="font-medium text-slate-900">{e.description}</div>
                            <div className="text-xs text-slate-500">Vencimento: {e.due_date}</div>
                          </div>
                          <span className="font-semibold text-slate-900">{brl(e.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
