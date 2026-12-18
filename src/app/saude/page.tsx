'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { SearchSelect } from '@/components/SearchSelect';
import { useSession } from '@/components/SessionProvider';
import { HeartPulse, ShieldAlert, Lock, FileCheck2 } from 'lucide-react';

export default function SaudePage() {
  const { session } = useSession();
  const [tab, setTab] = useState<'agenda' | 'receita_saude' | 'receitas' | 'atestados'>('receita_saude');
  const [overview, setOverview] = useState<{
    professionals: Array<Record<string, unknown>>;
    appointments: Array<Record<string, unknown>>;
    hasClinicalAccess: boolean;
  }>({ professionals: [], appointments: [], hasClinicalAccess: false });
  const [receipts, setReceipts] = useState<Array<Record<string, unknown>>>([]);
  const [prescriptions, setPrescriptions] = useState<Array<Record<string, unknown>>>([]);
  const [attestations, setAttestations] = useState<Array<Record<string, unknown>>>([]);
  const [clinicalBlockedMsg, setClinicalBlockedMsg] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Form Receita Saúde (Fluxo A)
  const [rsInstallment, setRsInstallment] = useState('1');
  const [rsAmount, setRsAmount] = useState('500');
  const [rsDate, setRsDate] = useState(new Date().toISOString().slice(0, 10));

  // Form Prescrição (Fluxo B — sem sugestões automáticas!)
  const [rxModality, setRxModality] = useState<'SIMPLES' | 'CONTROLE_ESPECIAL_RCE' | 'RETENCAO_RET'>('SIMPLES');
  const [rxMedication, setRxMedication] = useState('');
  const [rxDosage, setRxDosage] = useState('');
  const [rxInstructions, setRxInstructions] = useState('');

  // Form Atestado (Fluxo C — CID oculto por padrão)
  const [attKind, setAttKind] = useState<'ATESTADO_ODONTOLOGICO' | 'ATESTADO_MEDICO' | 'DECLARACAO_COMPARECIMENTO'>('ATESTADO_ODONTOLOGICO');
  const [attPeriod, setAttPeriod] = useState('Período matutino (09h às 10h)');
  const [attLeaveDays, setAttLeaveDays] = useState('1');
  const [includeCid, setIncludeCid] = useState(false);
  const [cidCode, setCidCode] = useState('');
  const [cidBasis, setCidBasis] = useState('');

  const load = useCallback(async () => {
    const ovRes = await fetch('/api/health/overview', { cache: 'no-store' });
    if (ovRes.ok) setOverview(await ovRes.json());

    const rsRes = await fetch('/api/health/receita-saude', { cache: 'no-store' });
    if (rsRes.ok) setReceipts((await rsRes.json()).receipts || []);

    const rxRes = await fetch('/api/health/prescriptions', { cache: 'no-store' });
    if (rxRes.ok) {
      setPrescriptions((await rxRes.json()).prescriptions || []);
      setClinicalBlockedMsg('');
    } else if (rxRes.status === 403) {
      setClinicalBlockedMsg('Acesso clínico restrito: atendentes, contadores e proprietários sem perfil clínico não visualizam receitas nem atestados.');
    }

    const attRes = await fetch('/api/health/attestations', { cache: 'no-store' });
    if (attRes.ok) setAttestations((await attRes.json()).attestations || []);
  }, []);

  useEffect(() => {
    if (session?.org.healthModuleEnabled) load();
  }, [session, load]);

  const firstAppt = overview.appointments[0];
  const firstProf = overview.professionals[0];

  async function submitReceitaSaude(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!firstAppt || !firstProf) return;
    const res = await fetch('/api/health/receita-saude', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appointmentId: firstAppt.id,
        professionalId: firstProf.id,
        payerContactId: firstAppt.payer_contact_id || firstAppt.patient_contact_id,
        beneficiaryContactId: firstAppt.patient_contact_id,
        installmentNumber: Number(rsInstallment),
        installmentsTotal: Number(firstAppt.installments_count || 2),
        paymentDate: rsDate,
        amount: Number(rsAmount),
      }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Erro ao registrar recibo.');
    else {
      setMsg('Parcela Receita Saúde registrada! Emita no app oficial Receita Saúde da RFB e concilie aqui.');
      load();
    }
  }

  async function submitPrescription(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!firstAppt || !firstProf) return;
    const res = await fetch('/api/health/prescriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appointmentId: firstAppt.id,
        professionalId: firstProf.id,
        patientContactId: firstAppt.patient_contact_id,
        modality: rxModality,
        environment: 'demo',
        signNow: true,
        contentItems: [{ medication: rxMedication, dosage: rxDosage, instructions: rxInstructions }],
      }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Erro ao gerar prescrição.');
    else {
      setMsg(`Prescrição assinada em simulação${data.sncrNumber ? ` (SNCR Simulado: ${data.sncrNumber})` : ''}.`);
      setRxMedication('');
      setRxDosage('');
      setRxInstructions('');
      load();
    }
  }

  async function submitAttestation(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (!firstAppt || !firstProf) return;
    const res = await fetch('/api/health/attestations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appointmentId: firstAppt.id,
        professionalId: firstProf.id,
        patientContactId: firstAppt.patient_contact_id,
        docKind: attKind,
        periodText: attPeriod,
        leaveDays: Number(attLeaveDays),
        includeCid,
        cidCode: includeCid ? cidCode : null,
        cidLegalBasis: includeCid ? cidBasis : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) setErr(data.error || 'Erro ao criar atestado.');
    else {
      setMsg(`${data.banner} — ${data.officialGuidance}`);
      load();
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <HeartPulse className="w-6 h-6 text-teal-700" /> Módulo Saúde (Isolado do Funil Comercial)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Separação rigorosa entre Profissional PF (Receita Saúde), Clínica PJ (NFS-e) e atos clínicos (Receitas/Atestados). Certificado fiscal nunca assina ato clínico.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'receita_saude', label: 'Fluxo A: Faturamento & Receita Saúde' },
            { id: 'receitas', label: 'Fluxo B: Receitas & SNCR Anvisa' },
            { id: 'atestados', label: 'Fluxo C: Atestados & Declarações' },
            { id: 'agenda', label: 'Profissionais & Agenda Clínica' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border ${
                tab === t.id ? 'bg-teal-700 text-white border-teal-700' : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3.5 text-sm">{msg}</div>}
        {err && <div role="alert" className="bg-red-50 border border-red-200 text-red-900 rounded-xl p-3.5 text-sm">{err}</div>}

        {/* FLUXO A: RECEITA SAÚDE */}
        {tab === 'receita_saude' && (
          <div className="space-y-4">
            <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 text-xs text-sky-950">
              <strong>IN RFB nº 2.240/2024:</strong> Profissionais PF emitem um recibo Receita Saúde para cada pagamento efetivo (incluindo parcelas), separando pagador e beneficiário. Clínicas PJ seguem fluxo de NFS-e (nunca Receita Saúde).
            </div>

            <form onSubmit={submitReceitaSaude} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
              <h2 className="font-bold text-sm text-slate-900">Registrar parcela / recibo Receita Saúde (Profissional PF)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Nº da Parcela</label>
                  <input type="number" min={1} value={rsInstallment} onChange={(e) => setRsInstallment(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Valor da Parcela (R$)</label>
                  <input type="number" step="0.01" value={rsAmount} onChange={(e) => setRsAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Data efetiva do pagamento</label>
                  <input type="date" value={rsDate} onChange={(e) => setRsDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>
              <button type="submit" className="bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-semibold">
                Registrar parcela Receita Saúde
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
              {receipts.length === 0 ? (
                <p className="p-4 text-sm text-slate-600">Nenhum recibo Receita Saúde registrado ainda.</p>
              ) : (
                receipts.map((r) => (
                  <div key={String(r.id)} className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <div className="font-bold text-slate-900">
                        Parcela {String(r.installment_number)}/{String(r.installments_total)} — R$ {Number(r.amount).toFixed(2)}
                      </div>
                      <div className="text-xs text-slate-600">
                        Pagador: <strong>{String(r.payer_name)}</strong> • Beneficiário (Paciente): <strong>{String(r.beneficiary_name)}</strong> • Data: {String(r.payment_date).slice(0, 10)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/health/documents/receita-saude/${String(r.id)}/pdf`}
                        className="text-xs bg-teal-700 text-white px-2.5 py-1 rounded font-semibold hover:bg-teal-800"
                      >
                        Baixar PDF
                      </a>
                      <span className="text-xs bg-amber-100 text-amber-900 px-2.5 py-1 rounded font-semibold">
                        {String(r.reconciliation_status)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* FLUXO B: PRESCRIÇÕES E SNCR */}
        {tab === 'receitas' && (
          clinicalBlockedMsg ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-6 flex items-start gap-3 text-red-900 text-sm">
              <Lock className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <strong>Acesso bloqueado (LGPD / Sigilo Clínico):</strong> {clinicalBlockedMsg}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-950">
                <strong>Regras clínicas e SNCR (Anvisa RDC 1.000/2025 e 1.046/2026):</strong> Nenhum medicamento, dose ou diagnóstico é sugerido automaticamente. O SNCR abrange modalidades controladas/retenção (RCE/RET) — não é emissor universal de receitas simples. Assinatura exige e-CPF ICP-Brasil pessoal.
              </div>
              <form onSubmit={submitPrescription} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
                <h2 className="font-bold text-sm text-slate-900">Nova prescrição (preenchimento manual exclusivo do profissional)</h2>
                <select aria-label="Modalidade da receita" value={rxModality} onChange={(e) => setRxModality(e.target.value as typeof rxModality)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  <option value="SIMPLES">Receita Simples (sem numeração SNCR)</option>
                  <option value="CONTROLE_ESPECIAL_RCE">Receita de Controle Especial — RCE (SNCR Anvisa)</option>
                  <option value="RETENCAO_RET">Receita Sujeita à Retenção — RET (SNCR Anvisa)</option>
                </select>
                <div className="space-y-3">
                  <SearchSelect
                    id="rx-med-search"
                    label="Busca passiva Anvisa CMED / DCB — 6.100+ medicamentos (opcional — confirme modalidade; nunca sugere dose nem diagnóstico)"
                    kind="medication"
                    value={rxMedication}
                    onChange={(val, opt) => {
                      setRxMedication(val);
                      const mod = opt?.meta?.regulatoryModality as 'SIMPLES' | 'CONTROLE_ESPECIAL_RCE' | 'RETENCAO_RET' | undefined;
                      if (mod) setRxModality(mod);
                    }}
                    placeholder="Buscar por princípio ativo DCB ou nome de referência (ex.: Amoxicilina, Dipirona, Rivotril, Losartana)..."
                    compact
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Item prescrito (pode editar livremente)" value={rxMedication} onChange={(e) => setRxMedication(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    <input required placeholder="Posologia / dose (definida pelo profissional)" value={rxDosage} onChange={(e) => setRxDosage(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    <input required placeholder="Orientações de uso (definidas pelo profissional)" value={rxInstructions} onChange={(e) => setRxInstructions(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
                <button type="submit" className="bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-semibold">
                  Revisar e assinar (Simulação)
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
                {prescriptions.map((p) => (
                  <div key={String(p.id)} className="p-4 text-sm flex flex-wrap justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">
                        {String(p.modality)} — Paciente: {String(p.patient_name)}
                      </div>
                      <div className="text-xs text-slate-600">
                        Profissional: {String(p.professional_name)} ({String(p.council)}-{String(p.council_uf)} {String(p.council_number)}) • Status: {String(p.status)}
                        {p.sncr_number ? ` • SNCR: ${String(p.sncr_number)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 h-fit">
                      <a
                        href={`/api/health/documents/prescription/${String(p.id)}/pdf`}
                        className="text-xs bg-teal-700 text-white px-2.5 py-1 rounded font-semibold hover:bg-teal-800"
                      >
                        Baixar PDF
                      </a>
                      <span className="text-[11px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-semibold">
                        SIMULAÇÃO — SEM VALOR CLÍNICO
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        )}

        {/* FLUXO C: ATESTADOS E DECLARAÇÕES */}
        {tab === 'atestados' && (
          clinicalBlockedMsg ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-6 flex items-start gap-3 text-red-900 text-sm">
              <Lock className="w-5 h-5 shrink-0 mt-0.5" />
              <div><strong>Acesso bloqueado:</strong> {clinicalBlockedMsg}</div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-xs text-amber-950 flex gap-2">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <div>
                  <strong>Conectores externos desligados por padrão:</strong> Atesta CFM (pendente consolidação judicial/normativa) e portal CFO (prescricao.cfo.org.br) permanecem desligados. Este módulo gera apenas <strong>rascunho interno claramente identificado</strong> ou registro de documento emitido externamente. <strong>CID oculto por padrão.</strong>
                </div>
              </div>

              <form onSubmit={submitAttestation} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select value={attKind} onChange={(e) => setAttKind(e.target.value as typeof attKind)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="ATESTADO_ODONTOLOGICO">Atestado Odontológico</option>
                    <option value="ATESTADO_MEDICO">Atestado Médico</option>
                    <option value="DECLARACAO_COMPARECIMENTO">Declaração de Comparecimento</option>
                  </select>
                  <input value={attPeriod} onChange={(e) => setAttPeriod(e.target.value)} placeholder="Período" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="number" min={0} value={attLeaveDays} onChange={(e) => setAttLeaveDays(e.target.value)} placeholder="Dias de afastamento" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <input type="checkbox" checked={includeCid} onChange={(e) => setIncludeCid(e.target.checked)} />
                  Incluir CID (oculto por padrão — exige hipótese autorizadora expressa)
                </label>

                {includeCid && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input required placeholder="Código CID" value={cidCode} onChange={(e) => setCidCode(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    <input required minLength={10} placeholder="Hipótese autorizadora (ex.: autorização expressa do paciente)" value={cidBasis} onChange={(e) => setCidBasis(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                )}

                <button type="submit" className="bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-semibold">
                  Salvar rascunho interno de atestado
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
                {attestations.map((a) => (
                  <div key={String(a.id)} className="p-4 text-sm flex flex-wrap justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">
                        {String(a.doc_kind)} — {String(a.patient_name)}
                      </div>
                      <div className="text-xs text-slate-600">
                        Status: <strong>{String(a.status)}</strong> • Conector: {String(a.connector_status)} • CID: {a.include_cid ? String(a.cid_code) : 'Oculto por padrão'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 h-fit">
                      <a
                        href={`/api/health/documents/attestation/${String(a.id)}/pdf`}
                        className="text-xs bg-slate-800 text-white px-2.5 py-1 rounded font-semibold hover:bg-slate-900"
                      >
                        Baixar Rascunho PDF
                      </a>
                      <span className="text-[11px] bg-slate-200 text-slate-800 px-2 py-0.5 rounded font-semibold">
                        RASCUNHO INTERNO — NÃO OFICIAL
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        )}

        {/* AGENDA CLÍNICA E PROFISSIONAIS */}
        {tab === 'agenda' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-teal-700" /> Profissionais cadastrados
              </h2>
              {overview.professionals.map((p) => (
                <div key={String(p.id)} className="border border-slate-200 rounded-xl p-3 text-sm">
                  <strong>{String(p.full_name)}</strong> — {String(p.council)}-{String(p.council_uf)} {String(p.council_number)} ({String(p.practice_mode)})
                  <div className="text-xs text-amber-800 mt-0.5">
                    Verificação: {String(p.verification_status)} (um número digitado não comprova habilitação no conselho)
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
              <h2 className="font-bold text-sm text-slate-900">Agenda Clínica (separada do funil comercial)</h2>
              {overview.appointments.map((a) => (
                <div key={String(a.id)} className="border border-slate-200 rounded-xl p-3 text-sm flex flex-wrap justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">Paciente: {String(a.patient_name)}</div>
                    <div className="text-xs text-slate-600">
                      Pagador: {String(a.payer_name || a.patient_name)} • Fluxo: {String(a.billing_mode)} • Parcelas: {String(a.installments_count)} • Total: R$ {Number(a.total_amount).toFixed(2)}
                    </div>
                  </div>
                  <span className="text-xs bg-teal-50 text-teal-900 px-2.5 py-1 rounded font-semibold h-fit">{String(a.status)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
