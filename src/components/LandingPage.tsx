'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileCheck2,
  ShieldCheck,
  Calculator,
  BookOpen,
  HeartPulse,
  Wrench,
  Store,
  Building2,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Landmark,
  FileText,
  Sparkles,
} from 'lucide-react';
import { GLOSSARY, TUTORIALS, ERROR_DICTIONARY } from '@/modules/tutorials/content';
import { COVERAGE_MATRIX } from '@/modules/fiscal/coverage-matrix';

interface CalcResponse {
  status: 'ok' | 'blocked_missing_params';
  officialSource: string;
  effectiveFrom: string;
  tableVersion: string;
  roundingRule: string;
  blockingReasons: string[];
  warnings: string[];
  limitations: string[];
  outputs: Record<string, string | number | boolean | null> | null;
  memory: Array<{ label: string; formula: string; value: string }>;
}

export function LandingPage() {
  // Estado das calculadoras públicas ao vivo
  const [calcTab, setCalcTab] = useState<'mei' | 'simples' | 'servicos' | 'saude_pf_pj'>('mei');
  const [competence, setCompetence] = useState('2026-12');
  const [calcResult, setCalcResult] = useState<CalcResponse | null>(null);
  const [calcLoading, setCalcLoading] = useState(false);

  // Inputs MEI
  const [meiActivity, setMeiActivity] = useState('SERVICOS');
  const [meiBilled, setMeiBilled] = useState('42000');
  const [meiUnbilled, setMeiUnbilled] = useState('3500');
  const [meiMonthsActive, setMeiMonthsActive] = useState('12');
  const [meiMonthsElapsed, setMeiMonthsElapsed] = useState('10');

  // Inputs Simples
  const [simplesAnexo, setSimplesAnexo] = useState('III');
  const [simplesRbt12, setSimplesRbt12] = useState('240000');
  const [simplesMonthly, setSimplesMonthly] = useState('20000');
  const [simplesFatorR, setSimplesFatorR] = useState(true);
  const [simplesPayroll, setSimplesPayroll] = useState('72000');

  // Inputs Serviços
  const [srvMode, setSrvMode] = useState<'GROSS_TO_NET' | 'TARGET_NET_TO_GROSS'>('TARGET_NET_TO_GROSS');
  const [srvAmount, setSrvAmount] = useState('1500');
  const [srvIss, setSrvIss] = useState('3');
  const [srvIssRetained, setSrvIssRetained] = useState(true);
  const [srvOwnTax, setSrvOwnTax] = useState('6');

  // Inputs Saúde PF vs PJ
  const [saudeGross, setSaudeGross] = useState('18000');
  const [saudeExpenses, setSaudeExpenses] = useState('3500');
  const [saudeAccCost, setSaudeAccCost] = useState('650');

  // Estado da documentação interativa
  const [docTab, setDocTab] = useState<'tutoriais' | 'glossario' | 'cobertura' | 'govbr'>('tutoriais');
  const [activeTutorialSlug, setActiveTutorialSlug] = useState(TUTORIALS[0].slug);

  const activeTutorial = TUTORIALS.find((t) => t.slug === activeTutorialSlug) || TUTORIALS[0];

  async function runPublicCalc(e: React.FormEvent) {
    e.preventDefault();
    setCalcLoading(true);
    try {
      let params: Record<string, unknown> = { competence };
      if (calcTab === 'mei') {
        params = {
          competence,
          activity: meiActivity,
          billedRevenueYtd: meiBilled,
          unbilledRevenueYtd: meiUnbilled,
          monthsActiveInYear: Number(meiMonthsActive),
          monthsElapsedInYear: Number(meiMonthsElapsed),
        };
      } else if (calcTab === 'simples') {
        params = {
          competence,
          anexo: simplesAnexo,
          rbt12: simplesRbt12,
          monthlyRevenue: simplesMonthly,
          subjectToFatorR: simplesFatorR,
          payroll12m: simplesPayroll,
        };
      } else if (calcTab === 'servicos') {
        params = {
          competence,
          mode: srvMode,
          amount: srvAmount,
          issRatePct: srvIss,
          issRetained: srvIssRetained,
          ownTaxRatePct: srvOwnTax,
        };
      } else {
        params = {
          competence,
          monthlyGrossRevenue: saudeGross,
          monthlyDeductibleExpensesPf: saudeExpenses,
          monthlyAccountantCostPj: saudeAccCost,
          pjSimplesAnexo: 'III',
        };
      }

      const res = await fetch('/api/public/calculators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calculator: calcTab, params }),
      });
      setCalcResult(await res.json());
    } finally {
      setCalcLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Navbar pública fixa */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-lg text-slate-900">
            <span className="bg-teal-700 text-white px-2.5 py-0.5 rounded-lg text-sm">BR</span>
            <span>EmissorBR</span>
          </Link>

          <nav aria-label="Seções da página" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700">
            <a href="#recursos" className="hover:text-teal-800">Recursos</a>
            <a href="#calculadoras" className="hover:text-teal-800">Calculadoras</a>
            <a href="#documentacao" className="hover:text-teal-800">Documentação</a>
            <a href="#govbr" className="hover:text-teal-800">gov.br e Segurança</a>
            <a href="#planos" className="hover:text-teal-800">Planos</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="px-4 py-2 rounded-lg text-sm font-semibold text-slate-800 hover:bg-slate-100 border border-slate-300"
            >
              Entrar
            </Link>
            <Link
              href="/login"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-teal-700 text-white hover:bg-teal-800 shadow-sm"
            >
              Começar grátis
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 bg-teal-500/15 border border-teal-400/30 text-teal-200 text-xs font-semibold px-3 py-1.5 rounded-full">
              <Sparkles className="w-3.5 h-3.5" />
              <span>NFS-e Padrão Nacional • NF-e/NFC-e IBS/CBS 2026 • Receita Saúde &amp; SNCR • CNPJ Alfanumérico</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              Emita sua primeira nota para um CNPJ <span className="text-teal-300">sem precisar decorar siglas</span>.
            </h1>

            <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
              Feito para MEIs, técnicos, prestadores de serviços, comerciantes, médicos, dentistas e pequenas clínicas. Emita em 4 passos simples, baixe PDF e XML, controle o financeiro e use calculadoras tributárias com memória de cálculo oficial.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold px-6 py-3.5 rounded-xl text-sm shadow-lg"
              >
                Acessar sistema / Criar conta <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#calculadoras"
                className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-semibold px-6 py-3.5 rounded-xl text-sm"
              >
                <Calculator className="w-4 h-4" /> Testar calculadoras grátis
              </a>
              <a
                href="#documentacao"
                className="inline-flex items-center gap-2 bg-transparent hover:bg-white/10 border border-slate-600 text-slate-200 font-semibold px-5 py-3.5 rounded-xl text-sm"
              >
                <BookOpen className="w-4 h-4" /> Ler documentação
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 text-xs text-slate-300">
              <div className="bg-white/5 border border-white/10 rounded-xl p-3">
                <div className="font-bold text-white">4 etapas claras</div>
                <div>Destinatário, itens, valores e revisão</div>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3">
                <div className="font-bold text-white">PDF + XML reais</div>
                <div>DANFSe, DANFE, OS, Saúde e Contador</div>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3">
                <div className="font-bold text-white">Isolamento RLS</div>
                <div>PostgreSQL por empresa e sigilo clínico</div>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-xl p-3">
                <div className="font-bold text-white">Produção travada</div>
                <div>Simulação explícita até homologar</div>
              </div>
            </div>
          </div>

          {/* Cartão visual lateral de demonstração do fluxo */}
          <div className="lg:col-span-5">
            <div className="bg-white text-slate-900 rounded-2xl shadow-2xl p-6 space-y-4 border border-slate-200">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <div className="text-xs font-bold text-teal-800 uppercase">Prévia do Fluxo Guiado</div>
                  <div className="font-bold text-slate-900">Emissão sem duplicidade</div>
                </div>
                <span className="text-[11px] font-bold bg-amber-100 text-amber-900 px-2.5 py-1 rounded-full">
                  Ambiente Seguro
                </span>
              </div>

              <div className="space-y-3 text-sm">
                {[
                  { n: '1', t: 'Escolha o cliente ou cadastre na hora', d: 'Valida CPF e CNPJ numérico ou alfanumérico (2026).' },
                  { n: '2', t: 'Selecione serviço ou peça do catálogo', d: 'Operação mista separa mão de obra e peças sem duplicar receita.' },
                  { n: '3', t: 'Confira bruto, descontos, retenções e líquido', d: 'Linguagem simples com opção "Mostrar detalhes fiscais".' },
                  { n: '4', t: 'Emita, baixe o PDF/XML e repita no próximo mês', d: 'Idempotência protege contra clique duplo e timeouts.' },
                ].map((s) => (
                  <div key={s.n} className="flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-700 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {s.n}
                    </span>
                    <div>
                      <div className="font-semibold text-slate-900">{s.t}</div>
                      <div className="text-xs text-slate-600">{s.d}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Erro explicado em português:</strong> em vez de códigos obscuros, mostramos como corrigir (ex.: falta código municipal) preservando o retorno técnico para o contador.
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Seção de Públicos e Recursos */}
      <section id="recursos" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-10">
        <div className="text-center max-w-3xl mx-auto space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Um só sistema que se adapta à sua atividade
          </h2>
          <p className="text-slate-600 text-sm sm:text-base">
            O menu e os fluxos mudam conforme o seu perfil: quem presta serviço técnico não vê menus clínicos; quem atua na saúde tem sigilo assistencial completo.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Wrench,
              title: 'MEIs e Técnicos',
              points: [
                'NFS-e Padrão Nacional (DPS)',
                'OS com equipamento, peças, mão de obra e garantia',
                'Operação mista sem duplicar faturamento',
                'Acompanhamento de teto MEI e DAS fixo',
              ],
            },
            {
              icon: Store,
              title: 'Comércio e Mercadorias',
              points: [
                'NF-e modelo 55 e NFC-e modelo 65',
                'NCM, CFOP, CST/CSOSN, troco e CSC',
                'Grupo UB IBS/CBS (NT 2025.002)',
                'Cancelamento, CC-e (55) e contingência',
              ],
            },
            {
              icon: HeartPulse,
              title: 'Médicos, Dentistas e Clínicas',
              points: [
                'Agenda clínica isolada do funil comercial',
                'Receita Saúde PF por parcela (pagador ≠ paciente)',
                'Prescrições & contrato SNCR Anvisa',
                'Atestados com CID oculto por padrão',
              ],
            },
            {
              icon: Building2,
              title: 'Contadores e Multi-Empresa',
              points: [
                'Troca visível de organização com RLS no banco',
                'Perfil Contador revisa fiscal sem ver dados clínicos',
                'Pacote mensal em PDF + links XML',
                'Download liberado mesmo após cancelamento',
              ],
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-slate-900 text-base">{card.title}</h3>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {card.points.map((p) => (
                    <li key={p} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* Seção Interativa: Calculadoras Tributárias Ao Vivo */}
      <section id="calculadoras" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-bold uppercase text-teal-800">Ferramentas abertas — use agora sem login</span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2">
                <Calculator className="w-7 h-7 text-teal-700" /> Calculadoras Tributárias Versionadas
              </h2>
              <p className="text-sm text-slate-600">
                Cálculo exato em decimal com fórmula, memória passo a passo, vigência e fonte oficial. Não inventamos alíquotas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'mei', label: 'MEI (Limite e DAS 2026)' },
              { id: 'simples', label: 'Simples Nacional & Fator R' },
              { id: 'servicos', label: 'Serviços (ISS & Preço Reverso)' },
              { id: 'saude_pf_pj', label: 'Saúde: Comparativo PF vs PJ' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setCalcTab(t.id as typeof calcTab);
                  setCalcResult(null);
                }}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
                  calcTab === t.id
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={runPublicCalc} className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pub-comp" className="block text-xs font-semibold text-slate-700">Competência (tabela)</label>
                  <input id="pub-comp" type="month" value={competence} onChange={(e) => setCompetence(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                </div>

                {calcTab === 'mei' && (
                  <>
                    <div>
                      <label htmlFor="pub-mei-act" className="block text-xs font-semibold text-slate-700">Atividade MEI</label>
                      <select id="pub-mei-act" value={meiActivity} onChange={(e) => setMeiActivity(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                        <option value="SERVICOS">Serviços (DAS 2026: R$ 86,05)</option>
                        <option value="COMERCIO">Comércio (DAS 2026: R$ 82,05)</option>
                        <option value="COMERCIO_SERVICOS">Comércio + Serviços (R$ 87,05)</option>
                        <option value="CAMINHONEIRO">MEI Caminhoneiro (Teto R$ 251,6k)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pub-mei-billed" className="block text-xs font-semibold text-slate-700">Faturado c/ nota no ano (R$)</label>
                      <input id="pub-mei-billed" type="number" step="0.01" value={meiBilled} onChange={(e) => setMeiBilled(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label htmlFor="pub-mei-unbilled" className="block text-xs font-semibold text-slate-700">Receitas sem nota (R$)</label>
                      <input id="pub-mei-unbilled" type="number" step="0.01" value={meiUnbilled} onChange={(e) => setMeiUnbilled(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label htmlFor="pub-mei-ma" className="block text-xs font-semibold text-slate-700">Meses ativos no ano</label>
                      <input id="pub-mei-ma" type="number" min={1} max={12} value={meiMonthsActive} onChange={(e) => setMeiMonthsActive(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label htmlFor="pub-mei-me" className="block text-xs font-semibold text-slate-700">Meses decorridos</label>
                      <input id="pub-mei-me" type="number" min={1} max={12} value={meiMonthsElapsed} onChange={(e) => setMeiMonthsElapsed(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                  </>
                )}

                {calcTab === 'simples' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Anexo Base</label>
                      <select value={simplesAnexo} onChange={(e) => setSimplesAnexo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                        <option value="I">Anexo I — Comércio</option>
                        <option value="II">Anexo II — Indústria</option>
                        <option value="III">Anexo III — Serviços</option>
                        <option value="IV">Anexo IV — Serviços (CPP fora)</option>
                        <option value="V">Anexo V — Fator R</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">RBT12 (12 meses) R$</label>
                      <input type="number" step="0.01" value={simplesRbt12} onChange={(e) => setSimplesRbt12(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Receita do Mês (R$)</label>
                      <input type="number" step="0.01" value={simplesMonthly} onChange={(e) => setSimplesMonthly(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Folha + Pró-labore 12m</label>
                      <input type="number" step="0.01" value={simplesPayroll} onChange={(e) => setSimplesPayroll(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-800 pt-5">
                      <input type="checkbox" checked={simplesFatorR} onChange={(e) => setSimplesFatorR(e.target.checked)} />
                      Aplicar regra Fator R (28%)
                    </label>
                  </>
                )}

                {calcTab === 'servicos' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Simulação</label>
                      <select value={srvMode} onChange={(e) => setSrvMode(e.target.value as typeof srvMode)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                        <option value="TARGET_NET_TO_GROSS">Líquido desejado → Preço bruto</option>
                        <option value="GROSS_TO_NET">Bruto → Líquido a receber</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Valor (R$)</label>
                      <input type="number" step="0.01" value={srvAmount} onChange={(e) => setSrvAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">ISS Municipal (%)</label>
                      <input type="number" step="0.01" value={srvIss} onChange={(e) => setSrvIss(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Imposto próprio à parte (%)</label>
                      <input type="number" step="0.01" value={srvOwnTax} onChange={(e) => setSrvOwnTax(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-800 pt-5">
                      <input type="checkbox" checked={srvIssRetained} onChange={(e) => setSrvIssRetained(e.target.checked)} />
                      ISS retido na fonte pelo cliente
                    </label>
                  </>
                )}

                {calcTab === 'saude_pf_pj' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Faturamento bruto mensal (R$)</label>
                      <input type="number" step="0.01" value={saudeGross} onChange={(e) => setSaudeGross(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Despesas Livro-Caixa PF (R$)</label>
                      <input type="number" step="0.01" value={saudeExpenses} onChange={(e) => setSaudeExpenses(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Custo contábil PJ (R$)</label>
                      <input type="number" step="0.01" value={saudeAccCost} onChange={(e) => setSaudeAccCost(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    </div>
                  </>
                )}
              </div>

              <button
                type="submit"
                disabled={calcLoading}
                className="w-full bg-teal-700 hover:bg-teal-800 text-white py-2.5 rounded-xl font-semibold text-sm disabled:opacity-60"
              >
                {calcLoading ? 'Calculando...' : 'Calcular agora (com memória de cálculo)'}
              </button>
            </form>

            {/* Resultado da calculadora pública */}
            <div className="lg:col-span-6 bg-slate-900 text-slate-100 rounded-2xl p-6 space-y-4 min-h-[280px]">
              {!calcResult ? (
                <div className="h-full flex flex-col justify-center space-y-2 text-slate-300 text-sm">
                  <div className="font-bold text-white text-base">Memória de cálculo transparente</div>
                  <p>
                    Clique em <strong>&ldquo;Calcular agora&rdquo;</strong> para ver resultados exatos, fórmula, arredondamento, tabela versionada e limitações legais.
                  </p>
                  <p className="text-xs text-slate-400">
                    Exemplo MEI 2026: salário mínimo de R$ 1.621,00 → DAS de Serviços R$ 86,05 (fixo mensal, nunca uma porcentagem por nota).
                  </p>
                </div>
              ) : calcResult.status === 'blocked_missing_params' ? (
                <div className="bg-red-950/70 border border-red-700 rounded-xl p-4 text-xs text-red-100 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Resultado bloqueado por falta de parâmetro confiável
                  </div>
                  {calcResult.blockingReasons.map((r) => (
                    <div key={r}>• {r}</div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-3">
                    <span className="text-[11px] font-bold bg-amber-500/20 text-amber-200 px-2.5 py-1 rounded">
                      ESTIMATIVA — {calcResult.tableVersion}
                    </span>
                    <span className="text-xs text-slate-400">Vigência: {calcResult.effectiveFrom}</span>
                  </div>

                  {calcResult.memory.length > 0 && (
                    <div className="space-y-2">
                      {calcResult.memory.map((m) => (
                        <div key={m.label} className="flex items-center justify-between gap-2 text-xs border-b border-slate-800 pb-1.5">
                          <div>
                            <div className="font-semibold text-white">{m.label}</div>
                            <div className="font-mono text-[11px] text-slate-400">{m.formula}</div>
                          </div>
                          <div className="font-bold text-teal-300 shrink-0">{m.value}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] text-slate-400 space-y-1">
                    <div><strong>Fonte:</strong> {calcResult.officialSource}</div>
                    {calcResult.warnings.map((w) => (
                      <div key={w} className="text-amber-200">• {w}</div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Seção Documentação Completa para Usar o Sistema */}
      <section id="documentacao" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 space-y-6">
        <div className="space-y-1">
          <span className="text-xs font-bold uppercase text-teal-800">Documentação prática</span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-7 h-7 text-teal-700" /> Tudo que você precisa para usar o sistema
          </h2>
          <p className="text-sm text-slate-600">
            Tutoriais passo a passo com exemplos fictícios, glossário sem siglas, matriz de cobertura por modelo e estudo de viabilidade do gov.br.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'tutoriais', label: `Guias Passo a Passo (${TUTORIALS.length})` },
            { id: 'glossario', label: `Glossário & Erros Comuns (${GLOSSARY.length})` },
            { id: 'cobertura', label: 'Matriz de Cobertura Fiscal' },
            { id: 'govbr', label: 'Viabilidade & Integração gov.br' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDocTab(t.id as typeof docTab)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border ${
                docTab === t.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {docTab === 'tutoriais' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="space-y-2">
              {TUTORIALS.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  onClick={() => setActiveTutorialSlug(t.slug)}
                  className={`w-full text-left p-3.5 rounded-xl border ${
                    t.slug === activeTutorial.slug
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-semibold text-sm">{t.title}</div>
                  <div className={`text-xs mt-0.5 ${t.slug === activeTutorial.slug ? 'text-teal-100' : 'text-slate-500'}`}>
                    {t.estimatedMinutes} min • Revisado em {t.reviewedAt}
                  </div>
                </button>
              ))}
            </div>
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm">
              <div>
                <span className="text-xs font-semibold bg-teal-50 text-teal-900 px-2.5 py-1 rounded">
                  {activeTutorial.audience} • ~{activeTutorial.estimatedMinutes} min
                </span>
                <h3 className="text-xl font-bold text-slate-900 mt-2">{activeTutorial.title}</h3>
                <p className="text-sm text-slate-600 mt-1">{activeTutorial.summary}</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-800">
                <strong>Exemplo fictício:</strong> {activeTutorial.fictionalExample}
              </div>
              <ol className="space-y-2.5 text-sm">
                {activeTutorial.steps.map((s) => (
                  <li key={s.title} className="border border-slate-200 rounded-xl p-3.5">
                    <div className="font-bold text-slate-900">{s.title}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{s.detail}</p>
                  </li>
                ))}
              </ol>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-950 space-y-1">
                <div><strong>Erro comum:</strong> {activeTutorial.commonError}</div>
                <div><strong>Como resolver:</strong> {activeTutorial.solution}</div>
              </div>
            </div>
          </div>
        )}

        {docTab === 'glossario' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {GLOSSARY.map((g) => (
                <div key={g.term} className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-1">
                  <div className="font-bold text-slate-900 text-sm">{g.term}</div>
                  <p className="text-slate-700">{g.plainExplanation}</p>
                  <p className="text-slate-500">{g.technicalContext}</p>
                </div>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-slate-900 text-sm">Códigos de erro mais comuns e como corrigir</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ERROR_DICTIONARY.map((e) => (
                  <div key={e.code} className="border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                    <div className="flex justify-between font-bold">
                      <span className="font-mono text-red-800">{e.code}</span>
                      <span className="text-slate-500">{e.model}</span>
                    </div>
                    <div className="font-semibold text-slate-900">{e.friendlyMessage}</div>
                    <div className="text-teal-800">{e.howToFix}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {docTab === 'cobertura' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 overflow-x-auto shadow-sm">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="py-2 pr-3">Modelo</th>
                  <th className="py-2 pr-3">Ambiente</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2 pr-3">Provedor</th>
                  <th className="py-2">Evidência e Orientação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {COVERAGE_MATRIX.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-bold">{c.model}</td>
                    <td className="py-2.5 pr-3 uppercase">{c.environment}</td>
                    <td className="py-2.5 pr-3 font-mono">{c.status}</td>
                    <td className="py-2.5 pr-3">{c.provider}</td>
                    <td className="py-2.5 text-slate-600">{c.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {docTab === 'govbr' && (
          <div id="govbr" className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-sm">
            <div className="flex items-start gap-3">
              <Landmark className="w-6 h-6 text-teal-800 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-lg text-slate-900">
                  Integração com o gov.br (Login Único OIDC e Assinatura ITI): como funciona e viabilidade real
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Transparência regulatória baseada no Decreto nº 8.936/2019, Portarias SGD/MGI e documentação técnica oficial (`acesso.gov.br` e `assinatura-api.iti.br`).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1.5">
                <div className="font-bold text-amber-950">1. Restrição legal para SaaS privado</div>
                <p className="text-amber-900">
                  Tanto o <strong>Login Único gov.br</strong> (`sso.acesso.gov.br`) quanto a <strong>API de Assinatura Eletrônica gov.br</strong> (`assinatura-api.iti.br`) são restritos em produção a <strong>órgãos públicos e entidades autorizadas</strong> com domínio oficial (`.gov.br`, `.jus.br`, `.leg.br`, `.edu.br`). Empresas privadas comerciais não recebem credenciais de produção.
                </p>
              </div>
              <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 space-y-1.5">
                <div className="font-bold text-teal-950">2. Conector OIDC PKCE implementado</div>
                <p className="text-teal-900">
                  O contrato oficial OAuth 2.0 / OIDC com <strong>PKCE S256</strong>, `state`, `nonce` e escopos `govbr_confiabilidades` (Bronze/Prata/Ouro) está implementado no EmissorBR — desligado por padrão em produção (`ENABLE_GOVBR_OIDC=false`), pronto para entes elegíveis e testável via simulador local em modo `dev`/demo.
                </p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="font-bold text-slate-900">3. Caminho oficial para produção privada</div>
                <p className="text-slate-700">
                  Para empresas e clínicas privadas em produção: <strong>certificado ICP-Brasil</strong> (e-CNPJ A1/A3 para NFS-e/NF-e/NFC-e e e-CPF pessoal para atos clínicos/SNCR) + links diretos assistidos e conciliação manual para portais exclusivos do cidadão (Receita Saúde e Emissor Público MEI).
                </p>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Seção Planos + Garantia de Dados */}
      <section id="planos" className="bg-slate-100 border-t border-slate-200 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="text-center space-y-1">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Planos transparentes, sem aprisionamento</h2>
            <p className="text-sm text-slate-600">
              Mesmo após eventual cancelamento, o download dos seus XMLs e PDFs fiscais permanece liberado.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              { name: 'Essencial MEI & Técnico', price: 'R$ 49,90', items: ['Até 2 usuários e 1 emissor', 'Até 50 NFS-e/mês com PDF e XML', 'CRM, Catálogo e Calculadora MEI'] },
              { name: 'Profissional Serviços & Comércio', price: 'R$ 119,90', featured: true, items: ['Até 8 usuários e 3 emissores', 'Até 500 notas/mês (NFS-e, NF-e 55 e NFC-e 65)', 'OS mista, Funil, Financeiro e Pacote Contador'] },
              { name: 'Saúde & Clínicas Multi-Emissor', price: 'R$ 189,90', items: ['Até 15 usuários e 5 emissores (PF + PJ)', 'Módulo Saúde isolado (Receita Saúde, SNCR, Atestados)', 'Auditoria clínica e governança LGPD'] },
            ].map((p) => (
              <div
                key={p.name}
                className={`rounded-2xl p-6 flex flex-col justify-between gap-5 ${
                  p.featured
                    ? 'bg-slate-900 text-white border-2 border-teal-500 shadow-lg'
                    : 'bg-white text-slate-900 border border-slate-200 shadow-sm'
                }`}
              >
                <div className="space-y-3">
                  <h3 className="font-bold text-lg">{p.name}</h3>
                  <div className="text-3xl font-extrabold">
                    {p.price}
                    <span className={`text-xs font-normal ${p.featured ? 'text-slate-300' : 'text-slate-500'}`}>/mês</span>
                  </div>
                  <ul className={`text-xs space-y-2 ${p.featured ? 'text-slate-200' : 'text-slate-600'}`}>
                    {p.items.map((it) => (
                      <li key={it} className="flex items-center gap-2">
                        <FileCheck2 className={`w-4 h-4 shrink-0 ${p.featured ? 'text-teal-400' : 'text-teal-700'}`} />
                        <span>{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/login"
                  className={`text-center py-2.5 rounded-xl text-sm font-bold ${
                    p.featured ? 'bg-teal-500 text-slate-950 hover:bg-teal-400' : 'bg-teal-700 text-white hover:bg-teal-800'
                  }`}
                >
                  Testar 14 dias grátis
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="bg-slate-950 text-slate-400 py-8 px-4 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <ShieldCheck className="w-4 h-4 text-teal-400" />
            <span>EmissorBR SaaS — Isolamento PostgreSQL RLS • LGPD • Produção bloqueada até homologação</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#calculadoras" className="hover:text-white">Calculadoras</a>
            <a href="#documentacao" className="hover:text-white">Documentação</a>
            <Link href="/login" className="hover:text-white inline-flex items-center gap-1">
              <FileText className="w-3.5 h-3.5" /> Acessar conta
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
