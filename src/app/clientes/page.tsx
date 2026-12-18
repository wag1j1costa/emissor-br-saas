'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useSession } from '@/components/SessionProvider';
import { UserPlus, Upload, Download, Search, Archive } from 'lucide-react';

interface ContactRow {
  id: string;
  person_type: string;
  roles: string[];
  name: string;
  document: string | null;
  email: string | null;
  phone: string | null;
  city_name: string | null;
  state_uf: string | null;
  origin: string | null;
}

export default function ClientesPage() {
  const { session } = useSession();
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Novo contato
  const [name, setName] = useState('');
  const [document, setDocument] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cityName, setCityName] = useState('São Paulo');
  const [stateUf, setStateUf] = useState('SP');
  const [roleChoice, setRoleChoice] = useState('cliente');

  // Importação CSV com prévia e erros por linha
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState(
    'nome;documento;email;cidade;uf;papel\nEmpresa Exemplo Alfanumérica;12.ABC.345/01DE-35;fin@exemplo.test;São Paulo;SP;cliente\nLinha Inválida;12345;erro@test;RJ;RJ;cliente',
  );
  const [csvPreview, setCsvPreview] = useState<{
    rows: Array<{ lineNumber: number; name: string; document: string; errors: string[] }>;
    validCount: number;
    errorCount: number;
  } | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (roleFilter) qs.set('role', roleFilter);
    const res = await fetch(`/api/contacts?${qs.toString()}`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      setContacts(data.contacts || []);
    }
  }, [q, roleFilter]);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, document, email, phone, cityName, stateUf, roles: [roleChoice] }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || 'Erro ao cadastrar.');
      return;
    }
    setMsg('Cadastro salvo com sucesso!');
    setName('');
    setDocument('');
    setEmail('');
    setPhone('');
    load();
  }

  async function handleCsv(commit: boolean) {
    setErr('');
    const res = await fetch('/api/contacts/csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText, commit }),
    });
    const data = await res.json();
    setCsvPreview(data);
    if (commit) {
      setMsg(`Importação concluída: ${data.importedCount} linha(s) válidas importadas.`);
      load();
    }
  }

  async function handleArchive(id: string) {
    await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'archive', id }),
    });
    load();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {session?.org.healthModuleEnabled ? 'Pacientes, Responsáveis e Clientes (CRM)' : 'Clientes e Contatos (CRM)'}
            </h1>
            <p className="text-sm text-slate-600">
              Aceitamos CPF e CNPJ numérico ou alfanumérico (padrão 2026). Prevenção automática de duplicidade por organização.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setCsvOpen((v) => !v)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800">
              <Upload className="w-4 h-4" /> Importar CSV
            </button>
            <a href="/api/contacts/csv" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
              <Download className="w-4 h-4" /> Exportar CSV
            </a>
          </div>
        </div>

        {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 text-sm">{msg}</div>}
        {err && <div role="alert" className="bg-red-50 border border-red-200 text-red-900 rounded-xl p-3 text-sm">{err}</div>}

        {/* Importação CSV com prévia e erros por linha */}
        {csvOpen && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
            <h2 className="font-bold text-sm text-slate-900">Importação CSV com prévia e validação linha a linha</h2>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full font-mono text-xs rounded-lg border border-slate-300 p-2.5"
            />
            <div className="flex gap-2">
              <button type="button" onClick={() => handleCsv(false)} className="px-4 py-2 rounded-lg border border-teal-700 text-teal-800 text-xs font-semibold">
                Gerar prévia
              </button>
              <button type="button" onClick={() => handleCsv(true)} className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold">
                Importar linhas válidas
              </button>
            </div>
            {csvPreview && (
              <div className="text-xs space-y-1.5">
                <div className="font-semibold">
                  Válidas: <span className="text-emerald-700">{csvPreview.validCount}</span> • Com erro:{' '}
                  <span className="text-red-700">{csvPreview.errorCount}</span>
                </div>
                {csvPreview.rows.map((r) => (
                  <div key={r.lineNumber} className={`p-2 rounded border ${r.errors.length ? 'bg-red-50 border-red-200 text-red-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
                    <strong>Linha {r.lineNumber}:</strong> {r.name} ({r.document}) —{' '}
                    {r.errors.length ? r.errors.join(' ') : 'OK para importação'}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Cadastro novo contato */}
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
            <UserPlus className="w-4 h-4 text-teal-700" /> Novo cadastro
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input required placeholder="Nome ou Razão Social" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder="CPF ou CNPJ (numérico ou alfanumérico)" value={document} onChange={(e) => setDocument(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select aria-label="Papel do contato" value={roleChoice} onChange={(e) => setRoleChoice(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="cliente">Cliente / Tomador Fiscal</option>
              <option value="pagador">Pagador / Responsável Financeiro</option>
              <option value="paciente">Paciente (Beneficiário)</option>
              <option value="fornecedor">Fornecedor</option>
            </select>
            <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder="Telefone / WhatsApp" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="flex gap-2">
              <input placeholder="Cidade" value={cityName} onChange={(e) => setCityName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <input maxLength={2} placeholder="UF" value={stateUf} onChange={(e) => setStateUf(e.target.value.toUpperCase())} className="w-16 rounded-lg border border-slate-300 px-2 py-2 text-sm uppercase" />
            </div>
          </div>
          <button type="submit" className="bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-teal-800">
            Salvar cadastro
          </button>
        </form>

        {/* Busca e lista */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                placeholder="Buscar por nome, CPF/CNPJ ou cidade..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <select aria-label="Filtrar papel" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">Todos os papéis</option>
              <option value="cliente">Cliente</option>
              <option value="paciente">Paciente</option>
              <option value="pagador">Pagador</option>
              <option value="responsavel">Responsável</option>
            </select>
          </div>

          <div className="divide-y divide-slate-200">
            {contacts.map((c) => (
              <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <div className="font-semibold text-slate-900">
                    {c.name}{' '}
                    <span className="text-xs font-normal bg-slate-100 px-2 py-0.5 rounded ml-1">{c.person_type}</span>
                    {Array.isArray(c.roles) &&
                      c.roles.map((r) => (
                        <span key={r} className="text-[11px] bg-teal-50 text-teal-800 px-2 py-0.5 rounded ml-1">
                          {r}
                        </span>
                      ))}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Doc: {c.document || '—'} • {c.email || 'Sem e-mail'} • {c.city_name || '—'}/{c.state_uf || '—'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleArchive(c.id)}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-red-700 px-2 py-1 rounded border border-slate-200"
                >
                  <Archive className="w-3.5 h-3.5" /> Arquivar
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
