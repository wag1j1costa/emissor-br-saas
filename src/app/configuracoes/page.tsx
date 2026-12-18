'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { useSession } from '@/components/SessionProvider';
import { CheckCircle2, XCircle, AlertTriangle, Shield, Users, CreditCard, Activity, Upload, KeyRound } from 'lucide-react';

export default function ConfiguracoesPage() {
  const { session, hasPermission } = useSession();
  const [tab, setTab] = useState<'preparacao' | 'equipe' | 'assinatura' | 'lgpd' | 'admin'>('preparacao');
  const [issuersData, setIssuersData] = useState<{ issuers: Array<Record<string, unknown>>; coverageMatrix: Array<Record<string, unknown>> } | null>(null);
  const [teamData, setTeamData] = useState<{ members: Array<Record<string, unknown>>; invitations: Array<Record<string, unknown>> } | null>(null);
  const [billingData, setBillingData] = useState<{ plans: Array<Record<string, unknown>>; subscription: Record<string, unknown> | null; usage: Record<string, number> } | null>(null);
  const [lgpdData, setLgpdData] = useState<{ processingRecords: Array<Record<string, unknown>>; subjectRequests: Array<Record<string, unknown>> } | null>(null);
  const [opsData, setOpsData] = useState<Record<string, unknown> | null>(null);
  const [devCreds, setDevCreds] = useState<{
    warning: string;
    modules: Array<{ module: string; credentialType: string; identifier: string; testSecret: string; endpoint: string; status: string }>;
  } | null>(null);
  const [connMsg, setConnMsg] = useState('');
  const [certUploadIssuerId, setCertUploadIssuerId] = useState<string | null>(null);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassphrase, setCertPassphrase] = useState('');
  const [certPurpose, setCertPurpose] = useState('fiscal_nfse');
  const [certValidUntil, setCertValidUntil] = useState('');
  const [certUploading, setCertUploading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('accountant');
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const loadAll = useCallback(async () => {
    const [issRes, teamRes, billRes] = await Promise.all([
      fetch('/api/issuers', { cache: 'no-store' }),
      fetch('/api/team', { cache: 'no-store' }),
      fetch('/api/billing', { cache: 'no-store' }),
    ]);
    if (issRes.ok) setIssuersData(await issRes.json());
    if (teamRes.ok) setTeamData(await teamRes.json());
    if (billRes.ok) setBillingData(await billRes.json());

    if (hasPermission('lgpd:manage')) {
      const lRes = await fetch('/api/lgpd', { cache: 'no-store' });
      if (lRes.ok) setLgpdData(await lRes.json());
    }
    if (hasPermission('admin:ops')) {
      const oRes = await fetch('/api/admin/ops', { cache: 'no-store' });
      if (oRes.ok) setOpsData(await oRes.json());
    }
    const devRes = await fetch('/api/dev/test-credentials', { cache: 'no-store' });
    if (devRes.ok) setDevCreds(await devRes.json());
  }, [hasPermission]);

  useEffect(() => {
    if (session) loadAll();
  }, [session, loadAll]);

  async function testConnection(environment: string) {
    const res = await fetch('/api/issuers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'test_connection', environment }),
    });
    const data = await res.json();
    setConnMsg(data.message || 'Teste concluído.');
  }

  async function testCertSignature(issuerId: string) {
    const res = await fetch('/api/dev/test-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sign_self_test', issuerId }),
    });
    const data = await res.json();
    setConnMsg(
      data.ok
        ? `${data.message} Serial: ${data.serialNumber} | Assinatura: ${data.signaturePreview}`
        : data.error || 'Falha ao testar certificado.',
    );
  }

  async function handleCertUpload(e: React.FormEvent, issuerId: string) {
    e.preventDefault();
    if (!certFile) {
      setConnMsg('Selecione um arquivo .pfx ou .p12 antes de enviar.');
      return;
    }
    setCertUploading(true);
    setConnMsg('');
    try {
      const fd = new FormData();
      fd.append('file', certFile);
      fd.append('passphrase', certPassphrase);
      fd.append('purpose', certPurpose);
      fd.append('certType', 'A1');
      if (certValidUntil) fd.append('validUntil', certValidUntil);

      const res = await fetch(`/api/issuers/${issuerId}`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setConnMsg(data.error || 'Falha ao validar e salvar certificado A1.');
        return;
      }
      setConnMsg(data.message || 'Certificado A1 salvo com sucesso no cofre cifrado.');
      setCertUploadIssuerId(null);
      setCertFile(null);
      setCertPassphrase('');
      setCertValidUntil('');
      loadAll();
    } finally {
      setCertUploading(false);
    }
  }

  async function changeIssuerEnv(issuerId: string, fiscalEnvironment: 'demo' | 'homologacao') {
    const res = await fetch(`/api/issuers/${issuerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fiscalEnvironment }),
    });
    const data = await res.json();
    setConnMsg(res.ok ? `Ambiente do emissor alterado para ${fiscalEnvironment.toUpperCase()}.` : data.error);
    loadAll();
  }

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/team', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'invite', email: inviteEmail, role: inviteRole }),
    });
    const data = await res.json();
    setConnMsg(res.ok ? `Convite criado para ${inviteEmail} (${inviteRole}).` : data.error);
    setInviteEmail('');
    loadAll();
  }

  async function selectPlan(planCode: string) {
    const res = await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkout_test', planCode }),
    });
    const data = await res.json();
    setConnMsg(data.message || data.error);
    loadAll();
  }

  async function cancelPlan() {
    const res = await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cancel' }),
    });
    const data = await res.json();
    setConnMsg(data.message || data.error);
    loadAll();
  }

  async function startMfa() {
    const res = await fetch('/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'setup_mfa' }),
    });
    if (res.ok) setMfaSetup(await res.json());
  }

  async function confirmMfa() {
    const res = await fetch('/api/auth/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'confirm_mfa', code: mfaCode }),
    });
    const data = await res.json();
    setConnMsg(res.ok ? 'MFA TOTP ativado com sucesso para operações sensíveis!' : data.error);
    if (res.ok) setMfaSetup(null);
  }

  async function runWorkerOnce() {
    const res = await fetch('/api/admin/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'run_worker_once' }),
    });
    const data = await res.json();
    setConnMsg(data.processed ? `Worker processou job ${data.jobId} (${data.status}).` : 'Fila vazia no momento.');
    loadAll();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Configurações, Preparação Fiscal, Equipe e LGPD</h1>
          <p className="text-sm text-slate-600">
            Contadores podem revisar configurações fiscais e certificados sem acessar informações clínicas.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('preparacao')} className={`px-4 py-2 rounded-xl text-xs font-semibold border ${tab === 'preparacao' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'}`}>
            Preparação & Matriz Fiscal
          </button>
          <button type="button" onClick={() => setTab('equipe')} className={`px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${tab === 'equipe' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'}`}>
            <Users className="w-3.5 h-3.5" /> Equipe, Papéis & MFA
          </button>
          <button type="button" onClick={() => setTab('assinatura')} className={`px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${tab === 'assinatura' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'}`}>
            <CreditCard className="w-3.5 h-3.5" /> Assinatura SaaS
          </button>
          {hasPermission('lgpd:manage') && (
            <button type="button" onClick={() => setTab('lgpd')} className={`px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${tab === 'lgpd' ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'}`}>
              <Shield className="w-3.5 h-3.5" /> LGPD & Guarda Legal
            </button>
          )}
          {hasPermission('admin:ops') && (
            <button type="button" onClick={() => setTab('admin')} className={`px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${tab === 'admin' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>
              <Activity className="w-3.5 h-3.5" /> Admin Operacional
            </button>
          )}
        </div>

        {connMsg && <div className="bg-sky-50 border border-sky-200 text-sky-950 rounded-xl p-3.5 text-sm">{connMsg}</div>}

        {/* PREPARAÇÃO POR EMISSOR E MATRIZ DE COBERTURA */}
        {tab === 'preparacao' && issuersData && (
          <div className="space-y-5">
            {issuersData.issuers.map((iss) => {
              const readiness = (iss.readiness as Array<Record<string, unknown>>) || [];
              const certs = (iss.certificates as Array<Record<string, unknown>>) || [];
              const issId = String(iss.id);
              return (
                <div key={issId} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-slate-900">{String(iss.legal_name)}</h2>
                      <div className="text-xs text-slate-600">
                        Doc: {String(iss.document)} • Regime: <strong>{String(iss.tax_regime)}</strong> • Ambiente: <strong className="uppercase">{String(iss.fiscal_environment)}</strong> • {String(iss.city_name)}/{String(iss.state_uf)}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {hasPermission('fiscal:config') && (
                        <>
                          <select
                            aria-label="Ambiente fiscal do emissor"
                            value={String(iss.fiscal_environment)}
                            onChange={(e) => changeIssuerEnv(issId, e.target.value as 'demo' | 'homologacao')}
                            className="text-xs rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-800"
                          >
                            <option value="demo">Ambiente: Demonstração</option>
                            <option value="homologacao">Ambiente: Homologação (SNNFSe)</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setCertUploadIssuerId(certUploadIssuerId === issId ? null : issId)}
                            className="inline-flex items-center gap-1 text-xs bg-teal-50 border border-teal-300 text-teal-900 px-3 py-1.5 rounded-lg font-semibold hover:bg-teal-100"
                          >
                            <Upload className="w-3.5 h-3.5" /> Enviar Certificado A1 (.pfx/.p12)
                          </button>
                        </>
                      )}
                      {devCreds && (
                        <button type="button" onClick={() => testCertSignature(issId)} className="text-xs bg-slate-900 text-white px-3 py-1.5 rounded-lg font-semibold">
                          Testar assinatura RSA-2048 (Dev)
                        </button>
                      )}
                      <button type="button" onClick={() => testConnection(String(iss.fiscal_environment))} className="text-xs bg-teal-700 text-white px-3 py-1.5 rounded-lg font-semibold">
                        Testar conexão
                      </button>
                    </div>
                  </div>

                  {/* Formulário de Upload de Certificado Digital A1 (.pfx / .p12) */}
                  {certUploadIssuerId === issId && (
                    <form onSubmit={(e) => handleCertUpload(e, issId)} className="bg-slate-50 border border-teal-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                        <KeyRound className="w-4 h-4 text-teal-700" /> Upload de Certificado Digital A1 ICP-Brasil (.pfx ou .p12)
                      </div>
                      <p className="text-xs text-slate-600">
                        Usado na autenticação mútua TLS (mTLS) da NFS-e Padrão Nacional (`sefin.producaorestrita.nfse.gov.br` / `sefin.nfse.gov.br`). O arquivo e a senha são validados no servidor e armazenados cifrados em AES-256-GCM (nunca reutilizados para atos clínicos).
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label htmlFor={`cert-file-${issId}`} className="block text-xs font-medium text-slate-700">Arquivo .pfx ou .p12</label>
                          <input
                            id={`cert-file-${issId}`}
                            type="file"
                            accept=".pfx,.p12"
                            required
                            onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                            className="mt-1 w-full text-xs bg-white border border-slate-300 rounded-lg p-1.5"
                          />
                        </div>
                        <div>
                          <label htmlFor={`cert-pass-${issId}`} className="block text-xs font-medium text-slate-700">Senha do certificado</label>
                          <input
                            id={`cert-pass-${issId}`}
                            type="password"
                            required
                            value={certPassphrase}
                            onChange={(e) => setCertPassphrase(e.target.value)}
                            placeholder="Senha do arquivo A1"
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        </div>
                        <div>
                          <label htmlFor={`cert-purpose-${issId}`} className="block text-xs font-medium text-slate-700">Finalidade fiscal</label>
                          <select
                            id={`cert-purpose-${issId}`}
                            value={certPurpose}
                            onChange={(e) => setCertPurpose(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="fiscal_nfse">NFS-e Padrão Nacional (SNNFSe)</option>
                            <option value="fiscal_nfe">NF-e Modelo 55</option>
                            <option value="fiscal_nfce">NFC-e Modelo 65</option>
                            <option value="fiscal_geral">Fiscal Geral (Todos modelos)</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`cert-exp-${issId}`} className="block text-xs font-medium text-slate-700">Vencimento (opcional)</label>
                          <input
                            id={`cert-exp-${issId}`}
                            type="date"
                            value={certValidUntil}
                            onChange={(e) => setCertValidUntil(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button type="submit" disabled={certUploading} className="bg-teal-700 hover:bg-teal-800 text-white px-4 py-2 rounded-lg text-xs font-semibold disabled:opacity-60">
                          {certUploading ? 'Validando e cifrando...' : 'Validar e salvar no cofre'}
                        </button>
                        <button type="button" onClick={() => setCertUploadIssuerId(null)} className="text-xs text-slate-600 px-3">
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Certificados cadastrados neste emissor */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                    <div className="text-xs font-bold text-slate-800">Certificados no cofre deste emissor ({certs.length})</div>
                    {certs.length === 0 ? (
                      <div className="text-xs text-slate-600">Nenhum certificado enviado ainda. Clique em &ldquo;Enviar Certificado A1 (.pfx/.p12)&rdquo; acima.</div>
                    ) : (
                      certs.map((c) => (
                        <div key={String(c.id)} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-lg px-3 py-2">
                          <div>
                            <span className="font-semibold text-slate-900">{String(c.subject_cn)}</span>
                            <span className="ml-2 font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded">{String(c.cert_type)}</span>
                            <span className="ml-1 text-[11px] text-slate-500">({String(c.purpose)})</span>
                          </div>
                          <div className="text-slate-600">
                            Validade: {c.valid_until ? String(c.valid_until).slice(0, 10) : '—'} • <strong>{String(c.status)}</strong>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {readiness.map((r) => (
                      <div key={String(r.model)} className="border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between font-bold">
                          <span>{String(r.model)}</span>
                          {r.status === 'ready' ? (
                            <span className="text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Pronto</span>
                          ) : r.status === 'attention' ? (
                            <span className="text-amber-700 inline-flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> Atenção</span>
                          ) : (
                            <span className="text-red-700 inline-flex items-center gap-1"><XCircle className="w-4 h-4" /> Bloqueado</span>
                          )}
                        </div>
                        <div className="text-slate-600">Status cobertura: <code>{String(r.coverageStatus)}</code></div>
                        {Boolean(r.blockReason) && <div className="text-red-800"><strong>Motivo:</strong> {String(r.blockReason)}</div>}
                        <div className="text-slate-700"><strong>Como resolver:</strong> {String(r.howToFix)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {devCreds && (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-3">
                <div>
                  <h2 className="font-bold text-amber-950 text-sm">Certificados Digitais e Credenciais de Teste (Apenas DEV/DEMO)</h2>
                  <p className="text-xs text-amber-900 mt-0.5">{devCreds.warning}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {devCreds.modules.map((m) => (
                    <div key={m.module} className="bg-white border border-amber-200 rounded-xl p-3.5 text-xs space-y-1">
                      <div className="font-bold text-slate-900">{m.module}</div>
                      <div><strong>Tipo:</strong> {m.credentialType}</div>
                      <div className="font-mono text-[11px] text-slate-700">{m.identifier}</div>
                      <div className="font-mono text-[11px] text-teal-800">{m.testSecret}</div>
                      <div className="text-slate-600">{m.status}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h2 className="font-bold text-slate-900">Matriz de Cobertura por Modelo, Provedor e Ambiente</h2>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-2 pr-3">Modelo</th>
                    <th className="py-2 pr-3">Ambiente</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Provedor</th>
                    <th className="py-2">Evidência / Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {issuersData.coverageMatrix.map((c) => (
                    <tr key={String(c.id)}>
                      <td className="py-2 pr-3 font-bold">{String(c.model)}</td>
                      <td className="py-2 pr-3 uppercase">{String(c.environment)}</td>
                      <td className="py-2 pr-3 font-mono">{String(c.status)}</td>
                      <td className="py-2 pr-3">{String(c.provider)}</td>
                      <td className="py-2 text-slate-600">{String(c.evidence)} ({String(c.updatedAt)})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* EQUIPE E MFA */}
        {tab === 'equipe' && teamData && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="font-bold text-slate-900">Membros e Papéis (Proprietário não recebe acesso clínico automático)</h2>
              <div className="divide-y divide-slate-200">
                {teamData.members.map((m) => (
                  <div key={String(m.id)} className="py-2.5 flex flex-wrap justify-between gap-2 text-sm">
                    <div>
                      <strong>{String(m.name)}</strong> ({String(m.email)})
                      <div className="text-xs text-slate-600">
                        Papel: <strong>{String(m.role)}</strong> • Acesso clínico: {m.clinical_access_granted || m.role === 'health_professional' ? 'Sim' : 'Não'}
                      </div>
                    </div>
                    <span className="text-xs bg-slate-100 px-2 py-0.5 rounded h-fit">{String(m.status)}</span>
                  </div>
                ))}
              </div>
            </div>

            {hasPermission('team:manage') && (
              <form onSubmit={sendInvite} className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap gap-2 items-center">
                <input required type="email" placeholder="E-mail do convidado (ex.: contador@escritorio.test)" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="accountant">Contador (fiscal sem dados clínicos)</option>
                  <option value="attendant">Atendente (sem dados clínicos)</option>
                  <option value="finance">Financeiro</option>
                  <option value="health_professional">Profissional de Saúde</option>
                  <option value="admin">Administrador</option>
                </select>
                <button type="submit" className="bg-teal-700 text-white px-4 py-2 rounded-lg text-sm font-semibold">Convidar</button>
              </form>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="font-bold text-slate-900">Segurança — MFA (TOTP) para acessos sensíveis</h2>
              <p className="text-xs text-slate-600">Status atual: <strong>{session?.user.mfaEnabled ? 'MFA ATIVO' : 'Não ativado'}</strong></p>
              {!session?.user.mfaEnabled && !mfaSetup && (
                <button type="button" onClick={startMfa} className="bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-semibold">
                  Configurar autenticador TOTP (MFA)
                </button>
              )}
              {mfaSetup && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                  <div>Chave secreta Base32: <code className="font-mono font-bold">{mfaSetup.secret}</code></div>
                  <div className="flex gap-2">
                    <input placeholder="Código 6 dígitos" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} className="rounded border border-slate-300 bg-white px-2.5 py-1.5" />
                    <button type="button" onClick={confirmMfa} className="bg-teal-700 text-white px-3 py-1.5 rounded font-semibold">Validar e ativar</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ASSINATURAS SAAS */}
        {tab === 'assinatura' && billingData && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <h2 className="font-bold text-slate-900">Plano atual da organização</h2>
              <p className="text-sm text-slate-700">
                Plano: <strong>{String(billingData.subscription?.plan_name || 'Trial')}</strong> • Status: <strong>{String(billingData.subscription?.status || 'trialing')}</strong> • Emissões no mês: {billingData.usage?.docsThisMonth ?? 0}
              </p>
              <p className="text-xs text-emerald-800">
                Garantia legal: mesmo em caso de cancelamento da assinatura, o acesso para recuperação e download dos seus XMLs e documentos permanece liberado.
              </p>
              {hasPermission('saas:billing') && (
                <button type="button" onClick={cancelPlan} className="text-xs text-red-700 underline">
                  Cancelar assinatura (teste)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {billingData.plans.map((p) => (
                <div key={String(p.id)} className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-slate-900">{String(p.name)}</h3>
                    <div className="text-2xl font-bold text-teal-800 mt-1">R$ {Number(p.monthly_price).toFixed(2)}<span className="text-xs font-normal text-slate-500">/mês</span></div>
                    <ul className="text-xs text-slate-600 mt-3 space-y-1">
                      <li>• Até {String(p.max_users)} usuários</li>
                      <li>• Até {String(p.max_issuers)} emissores</li>
                      <li>• Até {String(p.max_monthly_docs)} notas/mês</li>
                      <li>• Módulo Saúde: {p.includes_health ? 'Incluído' : 'Não incluído'}</li>
                    </ul>
                  </div>
                  {hasPermission('saas:billing') && (
                    <button type="button" onClick={() => selectPlan(String(p.code))} className="w-full bg-teal-700 text-white py-2 rounded-lg text-xs font-semibold hover:bg-teal-800">
                      Checkout de TESTE (sem cobrança real)
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LGPD */}
        {tab === 'lgpd' && lgpdData && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-bold text-slate-900">Registro de Tratamento LGPD, Prazos de Guarda e Bloqueio Legal</h2>
            <div className="space-y-2">
              {lgpdData.processingRecords.map((r) => (
                <div key={String(r.id)} className="border border-slate-200 rounded-xl p-3.5 text-xs space-y-0.5">
                  <div className="font-bold text-slate-900">{String(r.data_category)}</div>
                  <div><strong>Finalidade:</strong> {String(r.purpose)}</div>
                  <div><strong>Base legal:</strong> {String(r.legal_basis)}</div>
                  <div className="text-amber-900"><strong>Guarda obrigatória:</strong> {String(r.retention_years)} anos — {String(r.retention_lock_reason)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ADMIN OPERACIONAL */}
        {tab === 'admin' && opsData && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900">Painel Administrativo — Métricas Agregadas (Zero Acesso a Conteúdo Privado)</h2>
              <button type="button" onClick={runWorkerOnce} className="bg-slate-900 text-white px-4 py-2 rounded-lg text-xs font-semibold">
                Processar próximo job da fila
              </button>
            </div>
            <p className="text-xs text-slate-600">{String(opsData.privacyNotice)}</p>
            <pre className="bg-slate-950 text-slate-100 p-4 rounded-xl text-xs overflow-x-auto">{JSON.stringify(opsData, null, 2)}</pre>
          </div>
        )}
      </div>
    </AppShell>
  );
}
