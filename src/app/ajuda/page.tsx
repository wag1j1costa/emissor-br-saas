'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useSession } from '@/components/SessionProvider';
import { ERROR_DICTIONARY, GLOSSARY, TUTORIALS } from '@/modules/tutorials/content';
import { BookOpen, Search, GraduationCap, ArrowRight } from 'lucide-react';

export default function AjudaPage() {
  const { session, refresh } = useSession();
  const [selectedSlug, setSelectedSlug] = useState(TUTORIALS[0].slug);
  const [errorQuery, setErrorQuery] = useState('');
  const [trainingBusy, setTrainingBusy] = useState(false);

  const activeTutorial = TUTORIALS.find((t) => t.slug === selectedSlug) || TUTORIALS[0];
  const filteredErrors = ERROR_DICTIONARY.filter((e) => {
    const q = errorQuery.trim().toLowerCase();
    if (!q) return true;
    return `${e.code} ${e.model} ${e.friendlyMessage} ${e.cause} ${e.howToFix}`.toLowerCase().includes(q);
  });

  async function toggleTraining() {
    if (!session) return;
    setTrainingBusy(true);
    try {
      await fetch('/api/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_training_mode', trainingMode: !session.org.trainingMode }),
      });
      await refresh();
    } finally {
      setTrainingBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-teal-700" /> Tutoriais, Glossário e Ajuda
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Guias práticos com exemplos fictícios, passos clicáveis, busca por mensagens de erro e Modo de Treino seguro.
            </p>
          </div>
          <button
            type="button"
            disabled={trainingBusy}
            onClick={toggleTraining}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border ${
              session?.org.trainingMode
                ? 'bg-amber-700 text-white border-amber-700'
                : 'bg-teal-50 text-teal-900 border-teal-300'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            {session?.org.trainingMode
              ? 'Modo Treino ATIVO (nunca transmite dados) — Desativar'
              : 'Ativar Modo Treino (nunca transmite dados)'}
          </button>
        </div>

        {/* 8 Tutoriais interativos */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="space-y-2">
            <h2 className="font-bold text-sm text-slate-800 px-1">Guias passo a passo ({TUTORIALS.length})</h2>
            {TUTORIALS.map((t) => (
              <button
                key={t.slug}
                type="button"
                onClick={() => setSelectedSlug(t.slug)}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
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
              <span className="text-xs font-semibold text-teal-800 bg-teal-50 px-2.5 py-1 rounded">
                {activeTutorial.audience} • ~{activeTutorial.estimatedMinutes} min • Revisado em {activeTutorial.reviewedAt}
              </span>
              <h2 className="text-xl font-bold text-slate-900 mt-2">{activeTutorial.title}</h2>
              <p className="text-sm text-slate-600 mt-1">{activeTutorial.summary}</p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-800">
              <strong>Exemplo fictício:</strong> {activeTutorial.fictionalExample}
            </div>

            <div className="space-y-3">
              {activeTutorial.steps.map((s) => (
                <div key={s.title} className="border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-sm text-slate-900">{s.title}</div>
                    <p className="text-xs text-slate-600 mt-1">{s.detail}</p>
                  </div>
                  <Link href={s.actionHref} className="inline-flex items-center gap-1 text-xs font-semibold bg-teal-700 text-white px-3 py-2 rounded-lg shrink-0 hover:bg-teal-800">
                    {s.actionLabel} <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ))}
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950 space-y-1">
              <div><strong>Erro comum:</strong> {activeTutorial.commonError}</div>
              <div><strong>Solução:</strong> {activeTutorial.solution}</div>
            </div>
          </div>
        </div>

        {/* Busca por mensagens de erro */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
          <h2 className="font-bold text-slate-900">Busca por mensagens e códigos de erro</h2>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              placeholder="Digite um código ou mensagem (ex.: E0160, NCM, CSC, timeout, certificado)..."
              value={errorQuery}
              onChange={(e) => setErrorQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredErrors.map((e) => (
              <div key={e.code} className="border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-red-800">{e.code}</span>
                  <span className="bg-slate-100 px-2 py-0.5 rounded font-medium">{e.model}</span>
                </div>
                <div className="font-semibold text-slate-900">{e.friendlyMessage}</div>
                <div className="text-slate-600"><strong>Causa:</strong> {e.cause}</div>
                <div className="text-teal-800"><strong>Como resolver:</strong> {e.howToFix}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Glossário contextual */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
          <h2 className="font-bold text-slate-900">Glossário fiscal e clínico em linguagem simples</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {GLOSSARY.map((g) => (
              <div key={g.term} className="border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                <div className="font-bold text-slate-900">{g.term}</div>
                <p className="text-slate-700">{g.plainExplanation}</p>
                <p className="text-slate-500">{g.technicalContext}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
