'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, UserPlus, LogIn, Sparkles } from 'lucide-react';
import { useSession } from '@/components/SessionProvider';
import type { DemoAccountDescriptor } from '@/lib/env';

interface LoginClientProps {
  demoMode: boolean;
  demoAccounts: DemoAccountDescriptor[];
  govbrEnabled: boolean;
  govbrMode: 'staging' | 'production' | 'dev_simulator';
}

export function LoginClient({ demoMode, demoAccounts, govbrEnabled, govbrMode }: LoginClientProps) {
  const router = useRouter();
  const { refresh } = useSession();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState(demoMode && demoAccounts[0] ? demoAccounts[0].email : '');
  const [password, setPassword] = useState(demoMode && demoAccounts[0] ? demoAccounts[0].pass : '');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [activityProfile, setActivityProfile] = useState<'servicos' | 'comercio' | 'misto' | 'saude'>('servicos');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, orgName, activityProfile };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Não foi possível concluir o acesso.');
        return;
      }
      await refresh();
      router.push(mode === 'register' ? '/onboarding' : '/');
    } catch {
      setError('Falha de rede ao comunicar com o servidor.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-8 px-4">
      <div
        className={`w-full mx-auto grid grid-cols-1 gap-6 items-start ${
          demoMode && demoAccounts.length > 0 ? 'max-w-5xl lg:grid-cols-2' : 'max-w-md'
        }`}
      >
        {/* Cartão de Login / Cadastro */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="bg-teal-700 text-white px-2.5 py-1 rounded-md font-bold text-sm">EmissorBR</span>
            {demoMode && (
              <span className="text-xs font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {mode === 'login' ? 'Entrar na sua conta' : 'Criar espaço privado gratuito'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Emita sua primeira nota sem siglas, gerencie clientes, financeiro, calculadoras e rotinas de saúde com isolamento por empresa.
          </p>

          <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-lg mt-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <LogIn className="w-4 h-4" /> Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setEmail('');
                setPassword('');
              }}
              className={`py-2 rounded-md text-sm font-semibold flex items-center justify-center gap-1.5 ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <UserPlus className="w-4 h-4" /> Criar conta
            </button>
          </div>

          {error && (
            <div role="alert" className="mt-4 bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg p-3">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="reg-name" className="block text-sm font-medium text-slate-800">
                    Seu nome completo
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: João Técnico da Silva"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="reg-org" className="block text-sm font-medium text-slate-800">
                    Nome da sua empresa ou consultório
                  </label>
                  <input
                    id="reg-org"
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Ex.: João Refrigeração MEI"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="reg-profile" className="block text-sm font-medium text-slate-800">
                    Atividade principal
                  </label>
                  <select
                    id="reg-profile"
                    value={activityProfile}
                    onChange={(e) => setActivityProfile(e.target.value as typeof activityProfile)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 bg-white"
                  >
                    <option value="servicos">Serviços (técnico, MEI, consultor, prestador)</option>
                    <option value="misto">Serviços + Venda de Peças (manutenção/instalação)</option>
                    <option value="comercio">Comércio / Loja (NF-e e NFC-e)</option>
                    <option value="saude">Saúde (Médico, Dentista ou Clínica)</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-slate-800">
                E-mail
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com.br"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-slate-800">
                Senha {mode === 'register' && <span className="text-slate-500 font-normal">(mínimo 8 caracteres)</span>}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-teal-700 text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting
                ? 'Processando...'
                : mode === 'login'
                  ? 'Entrar no EmissorBR'
                  : 'Criar minha conta privada e começar'}
            </button>
          </form>

          {govbrEnabled && (
            <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
              <a
                href="/api/auth/govbr?profile=tecnico"
                className="w-full inline-flex items-center justify-center gap-2 bg-[#1351B4] hover:bg-[#0c326f] text-white py-2.5 px-4 rounded-full font-bold text-sm transition-colors"
              >
                Entrar com gov.br
                {govbrMode === 'dev_simulator' && (
                  <span className="text-[10px] font-normal bg-white/20 px-2 py-0.5 rounded-full">
                    Simulador OIDC PKCE (Dev)
                  </span>
                )}
              </a>
              <p className="text-[11px] text-slate-500 text-center">
                Fluxo OAuth 2.0 / OIDC com PKCE S256. Em produção comercial privada, gov.br permanece desabilitado conforme Decreto nº 8.936/2019.
              </p>
            </div>
          )}
        </div>

        {/* Painel de contas fictícias: renderizado SOMENTE fora de produção (ou com ENABLE_DEMO_ACCOUNTS=true) */}
        {demoMode && demoAccounts.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 text-teal-800 font-bold">
              <Sparkles className="w-5 h-5" />
              <h2>Explorar empresas fictícias (Contas Demo)</h2>
            </div>
            <p className="text-sm text-slate-600">
              Visível apenas em desenvolvimento/demonstração local (desabilitado automaticamente em produção). Clique em um perfil fictício para preencher os campos:
            </p>

            <div className="space-y-2.5">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setEmail(acc.email);
                    setPassword(acc.pass);
                    setError('');
                  }}
                  className="w-full text-left border border-slate-200 hover:border-teal-600 hover:bg-teal-50/50 rounded-xl p-3.5 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900">{acc.label}</span>
                    <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                      {acc.email}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{acc.desc}</p>
                </button>
              ))}
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <div>
                <strong>Isolamento e Segurança:</strong> Cada organização possui políticas PostgreSQL RLS próprias. Transmissão em produção permanece bloqueada por padrão.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
