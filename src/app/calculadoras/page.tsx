'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Calculator, AlertTriangle } from 'lucide-react';

interface CalcOutput {
  status: 'ok' | 'blocked_missing_params';
  competence: string;
  jurisdiction: string;
  effectiveFrom: string;
  officialSource: string;
  tableVersion: string;
  roundingRule: string;
  blockingReasons: string[];
  warnings: string[];
  limitations: string[];
  outputs: Record<string, string | number | boolean | null> | null;
  memory: Array<{ label: string; formula: string; value: string }>;
}

export default function CalculadorasPage() {
  const [tab, setTab] = useState<'mei' | 'simples' | 'servicos' | 'saude_pf_pj'>('mei');
  const [competence, setCompetence] = useState('2026-12');
  const [result, setResult] = useState<CalcOutput | null>(null);

  // MEI
  const [meiActivity, setMeiActivity] = useState('SERVICOS');
  const [meiBilled, setMeiBilled] = useState('42000');
  const [meiUnbilled, setMeiUnbilled] = useState('3500');
  const [meiMonthsActive, setMeiMonthsActive] = useState('12');
  const [meiMonthsElapsed, setMeiMonthsElapsed] = useState('10');

  // Simples Nacional
  const [simplesAnexo, setSimplesAnexo] = useState('III');
  const [simplesRbt12, setSimplesRbt12] = useState('240000');
  const [simplesMonthly, setSimplesMonthly] = useState('22000');
  const [simplesFatorR, setSimplesFatorR] = useState(true);
  const [simplesPayroll, setSimplesPayroll] = useState('72000');

  // Serviços
  const [srvMode, setSrvMode] = useState<'GROSS_TO_NET' | 'TARGET_NET_TO_GROSS'>('GROSS_TO_NET');
  const [srvAmount, setSrvAmount] = useState('2000');
  const [srvIss, setSrvIss] = useState('3');
  const [srvIssRetained, setSrvIssRetained] = useState(false);
  const [srvIrrf, setSrvIrrf] = useState('1.5');
  const [srvOwnTax, setSrvOwnTax] = useState('6');

  // Saúde PF vs PJ
  const [saudeGross, setSaudeGross] = useState('18000');
  const [saudeExpenses, setSaudeExpenses] = useState('3500');
  const [saudeAccCost, setSaudeAccCost] = useState('650');
  const [saudeAnexo, setSaudeAnexo] = useState('III');

  async function runCalc(e: React.FormEvent) {
    e.preventDefault();
    let params: Record<string, unknown> = { competence };
    if (tab === 'mei') {
      params = {
        competence,
        activity: meiActivity,
        billedRevenueYtd: meiBilled,
        unbilledRevenueYtd: meiUnbilled,
        monthsActiveInYear: Number(meiMonthsActive),
        monthsElapsedInYear: Number(meiMonthsElapsed),
      };
    } else if (tab === 'simples') {
      params = {
        competence,
        anexo: simplesAnexo,
        rbt12: simplesRbt12,
        monthlyRevenue: simplesMonthly,
        subjectToFatorR: simplesFatorR,
        payroll12m: simplesPayroll,
      };
    } else if (tab === 'servicos') {
      params = {
        competence,
        mode: srvMode,
        amount: srvAmount,
        issRatePct: srvIss,
        issRetained: srvIssRetained,
        irrfRatePct: srvIrrf,
        ownTaxRatePct: srvOwnTax,
      };
    } else {
      params = {
        competence,
        monthlyGrossRevenue: saudeGross,
        monthlyDeductibleExpensesPf: saudeExpenses,
        monthlyAccountantCostPj: saudeAccCost,
        pjSimplesAnexo: saudeAnexo,
      };
    }

    const res = await fetch('/api/calculators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calculator: tab, params }),
    });
    setResult(await res.json());
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Calculator className="w-6 h-6 text-teal-700" /> Calculadoras Tributárias Versionadas (Decimal Exato)
          </h1>
          <p className="text-sm text-slate-600">
            Todas as estimativas exibem fórmula, memória de cálculo, fonte oficial, vigência e limitações. Quando falta parâmetro confiável, o resultado conclusivo é bloqueado.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'mei', label: 'MEI (Limite e DAS Fixo)' },
            { id: 'simples', label: 'Simples Nacional & Fator R' },
            { id: 'servicos', label: 'Serviços (ISS, Retenções & Preço Reverso)' },
            { id: 'saude_pf_pj', label: 'Saúde: Comparativo PF vs PJ' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id as typeof tab);
                setResult(null);
              }}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border ${
                tab === t.id ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={runCalc} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Competência (tabela versionada)</label>
              <input type="month" value={competence} onChange={(e) => setCompetence(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>

            {tab === 'mei' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Atividade MEI</label>
                  <select value={meiActivity} onChange={(e) => setMeiActivity(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="SERVICOS">Serviços (DAS 2026: R$ 86,05)</option>
                    <option value="COMERCIO">Comércio/Indústria (DAS 2026: R$ 82,05)</option>
                    <option value="COMERCIO_SERVICOS">Comércio e Serviços (DAS 2026: R$ 87,05)</option>
                    <option value="CAMINHONEIRO">MEI Caminhoneiro (Teto R$ 251.600)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Faturamento c/ nota no ano (R$)</label>
                  <input type="number" step="0.01" value={meiBilled} onChange={(e) => setMeiBilled(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Receitas sem nota (R$)</label>
                  <input type="number" step="0.01" value={meiUnbilled} onChange={(e) => setMeiUnbilled(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Meses ativos no ano (1-12)</label>
                  <input type="number" min={1} max={12} value={meiMonthsActive} onChange={(e) => setMeiMonthsActive(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Meses decorridos (1-12)</label>
                  <input type="number" min={1} max={12} value={meiMonthsElapsed} onChange={(e) => setMeiMonthsElapsed(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </>
            )}

            {tab === 'simples' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Anexo Base</label>
                  <select value={simplesAnexo} onChange={(e) => setSimplesAnexo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="I">Anexo I — Comércio</option>
                    <option value="II">Anexo II — Indústria</option>
                    <option value="III">Anexo III — Serviços</option>
                    <option value="IV">Anexo IV — Serviços (CPP à parte)</option>
                    <option value="V">Anexo V — Intelectuais / Fator R</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">RBT12 (12 meses) (R$)</label>
                  <input type="number" step="0.01" value={simplesRbt12} onChange={(e) => setSimplesRbt12(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Receita do Mês (R$)</label>
                  <input type="number" step="0.01" value={simplesMonthly} onChange={(e) => setSimplesMonthly(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Folha + Pró-labore 12m (Fator R)</label>
                  <input type="number" step="0.01" value={simplesPayroll} onChange={(e) => setSimplesPayroll(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 pt-5">
                  <input type="checkbox" checked={simplesFatorR} onChange={(e) => setSimplesFatorR(e.target.checked)} />
                  Atividade sujeita ao Fator R (28%)
                </label>
              </>
            )}

            {tab === 'servicos' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Modo de simulação</label>
                  <select value={srvMode} onChange={(e) => setSrvMode(e.target.value as typeof srvMode)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="GROSS_TO_NET">Bruto → Líquido a receber</option>
                    <option value="TARGET_NET_TO_GROSS">Líquido desejado → Preço bruto</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Valor (R$)</label>
                  <input type="number" step="0.01" value={srvAmount} onChange={(e) => setSrvAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Alíquota ISS municipal (%)</label>
                  <input type="number" step="0.01" value={srvIss} onChange={(e) => setSrvIss(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">IRRF Retido na fonte (%)</label>
                  <input type="number" step="0.01" value={srvIrrf} onChange={(e) => setSrvIrrf(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Imposto próprio à parte (%)</label>
                  <input type="number" step="0.01" value={srvOwnTax} onChange={(e) => setSrvOwnTax(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 pt-5">
                  <input type="checkbox" checked={srvIssRetained} onChange={(e) => setSrvIssRetained(e.target.checked)} />
                  ISS retido pelo cliente
                </label>
              </>
            )}

            {tab === 'saude_pf_pj' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Faturamento bruto mensal (R$)</label>
                  <input type="number" step="0.01" value={saudeGross} onChange={(e) => setSaudeGross(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Despesas Livro-Caixa PF (R$)</label>
                  <input type="number" step="0.01" value={saudeExpenses} onChange={(e) => setSaudeExpenses(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Custo contabilidade/taxas PJ (R$)</label>
                  <input type="number" step="0.01" value={saudeAccCost} onChange={(e) => setSaudeAccCost(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Anexo PJ para simulação</label>
                  <select value={saudeAnexo} onChange={(e) => setSaudeAnexo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="III">Anexo III (com Fator R ≥ 28%)</option>
                    <option value="V">Anexo V (sem Fator R)</option>
                  </select>
                </div>
              </>
            )}
          </div>

          <button type="submit" className="bg-teal-700 hover:bg-teal-800 text-white px-6 py-2.5 rounded-lg text-sm font-semibold">
            Calcular estimativa com memória de cálculo
          </button>
        </form>

        {result && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm">
            {result.status === 'blocked_missing_params' ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-900 space-y-1">
                <div className="font-bold flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Resultado bloqueado por ausência de parâmetros confiáveis</div>
                <ul className="list-disc pl-5 text-xs">
                  {result.blockingReasons.map((r) => <li key={r}>{r}</li>)}
                </ul>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <span className="text-xs font-semibold bg-amber-100 text-amber-900 px-2 py-0.5 rounded">ESTIMATIVA SUJEITA A REVISÃO CONTÁBIL</span>
                    <div className="text-xs text-slate-600 mt-1">
                      Fonte: <strong>{result.officialSource}</strong> • Vigência: {result.effectiveFrom} • Tabela: {result.tableVersion}
                    </div>
                  </div>
                </div>

                {result.warnings.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-950 space-y-1">
                    {result.warnings.map((w) => <div key={w}>• {w}</div>)}
                  </div>
                )}

                {result.outputs && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {Object.entries(result.outputs).map(([k, v]) => (
                      <div key={k} className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <div className="text-[11px] text-slate-500 uppercase">{k}</div>
                        <div className="font-bold text-slate-900 text-base mt-0.5">{String(v ?? '—')}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <h2 className="font-bold text-sm text-slate-900 mb-2">Memória de cálculo ({result.roundingRule})</h2>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                    {result.memory.map((step) => (
                      <div key={step.label} className="p-3 flex flex-wrap justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">{step.label}</div>
                          <div className="text-slate-500 font-mono">{step.formula}</div>
                        </div>
                        <div className="font-bold text-teal-800">{step.value}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <strong>Limitações e jurisdição ({result.jurisdiction}):</strong>
                  {result.limitations.map((l) => <div key={l}>— {l}</div>)}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
