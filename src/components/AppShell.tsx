'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  FilePlus2,
  FileText,
  Users,
  Package,
  Calendar,
  Wallet,
  Calculator,
  HeartPulse,
  HelpCircle,
  Settings,
  Menu,
  X,
  Building2,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { useSession } from '@/components/SessionProvider';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { session, loading, switchOrg, logout } = useSession();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6" role="status">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-slate-700 font-medium">Carregando seu ambiente fiscal seguro...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md text-center space-y-3 shadow-sm">
          <p className="text-slate-800 font-semibold">Sessão não iniciada ou expirada</p>
          <p className="text-sm text-slate-600">Entre novamente para continuar seu trabalho com segurança.</p>
          <Link
            href="/login"
            className="inline-block bg-teal-700 text-white px-4 py-2 rounded-lg font-medium hover:bg-teal-800"
          >
            Ir para Login
          </Link>
        </div>
      </div>
    );
  }

  const isHealth = session.org.healthModuleEnabled;

  const navItems = [
    { href: '/', label: 'Início', icon: Home },
    { href: '/emitir', label: 'Emitir', icon: FilePlus2, highlight: true },
    { href: '/notas', label: 'Notas', icon: FileText },
    { href: '/clientes', label: isHealth ? 'Pacientes e Clientes' : 'Clientes', icon: Users },
    { href: '/catalogo', label: 'Produtos e serviços', icon: Package },
    { href: '/agenda', label: 'Agenda e OS', icon: Calendar },
    ...(isHealth ? [{ href: '/saude', label: 'Saúde', icon: HeartPulse }] : []),
    { href: '/financeiro', label: 'Financeiro', icon: Wallet },
    { href: '/calculadoras', label: 'Calculadoras', icon: Calculator },
    { href: '/ajuda', label: 'Ajuda', icon: HelpCircle },
    { href: '/configuracoes', label: 'Configurações', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Banner persistente de separação de ambiente / simulação */}
      <div
        className="bg-amber-900 text-amber-50 text-xs sm:text-sm py-2 px-4 flex flex-wrap items-center justify-between gap-2"
        role="region"
        aria-label="Indicador de ambiente fiscal"
      >
        <div className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            SIMULAÇÃO — SEM VALOR FISCAL OU CLÍNICO
            {session.org.trainingMode ? ' • MODO TREINO ATIVO (NUNCA TRANSMITE)' : ' • PRODUÇÃO BLOQUEADA POR PADRÃO'}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="bg-amber-800 px-2 py-0.5 rounded font-medium">
            Perfil: {session.membership.roleLabel}
          </span>
          {!session.org.onboardingCompleted && (
            <Link href="/onboarding" className="underline font-semibold hover:text-white">
              Concluir Assistente Inicial
            </Link>
          )}
        </div>
      </div>

      {/* Cabeçalho superior com seletor visível de empresa */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-100"
              aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link href="/" className="flex items-center gap-2 font-bold text-slate-900 text-lg">
              <span className="bg-teal-700 text-white px-2 py-0.5 rounded-md text-sm">BR</span>
              <span>EmissorBR</span>
            </Link>
          </div>

          {/* Troca de organização sempre visível (nunca mistura certificados/contatos) */}
          <div className="flex items-center gap-2 sm:gap-4">
            <div className="flex items-center gap-2 bg-slate-100 border border-slate-300 rounded-lg px-2.5 py-1.5">
              <Building2 className="w-4 h-4 text-teal-800 shrink-0" />
              <label htmlFor="workspace-switcher" className="sr-only">
                Empresa ativa
              </label>
              <select
                id="workspace-switcher"
                value={session.org.id}
                onChange={(e) => switchOrg(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none max-w-[160px] sm:max-w-[260px]"
              >
                {session.workspaces.map((w) => (
                  <option key={w.org_id} value={w.org_id}>
                    {w.org_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden md:flex flex-col text-right">
              <span className="text-xs font-semibold text-slate-900">{session.user.name}</span>
              <span className="text-[11px] text-slate-600">{session.user.email}</span>
            </div>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-700 hover:text-red-700 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-red-200"
              aria-label="Sair da conta"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto flex">
        {/* Sidebar Desktop */}
        <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 bg-white p-3">
          <nav aria-label="Navegação principal" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-teal-700 text-white'
                      : item.highlight
                        ? 'bg-teal-50 text-teal-900 border border-teal-200 hover:bg-teal-100'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        {/* Drawer Mobile */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-40 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)}>
            <aside
              className="w-72 max-w-[85vw] h-full bg-white p-4 shadow-xl overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <span className="font-bold text-slate-900">Menu EmissorBR</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg border border-slate-200"
                  aria-label="Fechar menu lateral"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Navegação móvel" className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        active ? 'bg-teal-700 text-white' : 'text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </aside>
          </div>
        )}

        {/* Conteúdo principal */}
        <main className="flex-1 min-w-0 max-w-full overflow-x-clip p-4 pb-24 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
