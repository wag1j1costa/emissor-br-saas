'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { useSession } from '@/components/SessionProvider';
import { MEI_OCCUPATION_RULES } from '@/modules/validators/br';
import { CheckCircle2, AlertTriangle, HelpCircle } from 'lucide-react';

export default function OnboardingPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const [step, setStep] = useState(1);
  const [personKind, setPersonKind] = useState<'PF' | 'PJ'>('PJ');
  const [cnpjOwnership, setCnpjOwnership] = useState<'emissor_e_cliente' | 'somente_cliente' | 'somente_emissor'>('emissor_e_cliente');
  const [whatYouSell, setWhatYouSell] = useState('servicos');
  const [cnaePrimary, setCnaePrimary] = useState('4322-3/02');
  const [taxRegime, setTaxRegime] = useState('MEI');
  const [cityName, setCityName] = useState('São Paulo');
  const [cityIbge, setCityIbge] = useState('3550308');
  const [stateUf, setStateUf] = useState('SP');
  const [whoPays, setWhoPays] = useState('empresas_cnpj');
  const [issuerDocument, setIssuerDocument] = useState('11.222.333/0001-81');
  const [issuerLegalName, setIssuerLegalName] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const isHealthActivity = whatYouSell === 'saude_medicina' || whatYouSell === 'saude_odontologia';

  async function save(complete: boolean) {
    setError('');
    setSuccessMsg('');
    setSaving(true);
    try {
      const res = await fetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          personKind,
          cnpjOwnership,
          whatYouSell,
          cnaePrimary,
          taxRegime: isHealthActivity && taxRegime === 'MEI' ? (personKind === 'PF' ? 'AUTONOMO_PF' : 'SIMPLES_NACIONAL') : taxRegime,
          cityName,
          cityIbge,
          stateUf,
          whoPays,
          issuerDocument: complete ? issuerDocument : undefined,
          issuerLegalName: complete ? issuerLegalName : undefined,
          complete,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao salvar configuração inicial.');
        return;
      }
      await refresh();
      setSuccessMsg(data.guidance || 'Progresso salvo com sucesso!');
      if (complete) {
        setTimeout(() => router.push('/emitir'), 900);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assistente Inicial — Configuração sem siglas</h1>
          <p className="text-sm text-slate-600 mt-1">
            Responda apenas o necessário para preparar seu emissor. Você pode salvar e retomar a qualquer momento.
          </p>
        </div>

        {/* Progresso 4 etapas */}
        <div className="grid grid-cols-4 gap-2">
          {[
            '1. Pessoa física ou empresa',
            '2. O que você vende',
            '3. Cidade e estado',
            '4. Quem costuma pagar',
          ].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx + 1)}
              className={`text-left p-2.5 rounded-xl border text-xs font-semibold ${
                step === idx + 1
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm flex gap-2">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-4 text-sm flex gap-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 shadow-sm">
          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">1. Você trabalha como pessoa física ou empresa?</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPersonKind('PJ');
                    setTaxRegime(isHealthActivity ? 'SIMPLES_NACIONAL' : 'MEI');
                  }}
                  className={`p-4 rounded-xl border text-left ${personKind === 'PJ' ? 'border-teal-700 bg-teal-50' : 'border-slate-200'}`}
                >
                  <div className="font-bold text-slate-900">Empresa (tenho CNPJ — MEI, ME, EPP ou Clínica PJ)</div>
                  <p className="text-xs text-slate-600 mt-1">Emite notas eletrônicas pelo CNPJ da sua empresa.</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPersonKind('PF');
                    setTaxRegime('AUTONOMO_PF');
                  }}
                  className={`p-4 rounded-xl border text-left ${personKind === 'PF' ? 'border-teal-700 bg-teal-50' : 'border-slate-200'}`}
                >
                  <div className="font-bold text-slate-900">Pessoa Física (CPF — autônomo, médico ou dentista PF)</div>
                  <p className="text-xs text-slate-600 mt-1">Atua no próprio CPF (ex.: Receita Saúde PF ou NFS-e avulsa).</p>
                </button>
              </div>

              <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-sky-900">
                  <HelpCircle className="w-4 h-4" />
                  <span>Quando você diz &ldquo;nota para CNPJ&rdquo; ou &ldquo;CNPJ técnico&rdquo;, o CNPJ pertence a quem?</span>
                </div>
                <select
                  aria-label="A quem pertence o CNPJ"
                  value={cnpjOwnership}
                  onChange={(e) => setCnpjOwnership(e.target.value as typeof cnpjOwnership)}
                  className="w-full rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="emissor_e_cliente">Eu tenho meu próprio CNPJ e também presto serviço para empresas com CNPJ</option>
                  <option value="somente_cliente">O CNPJ é do meu cliente (eu sou pessoa física/técnico e quero faturar para uma empresa)</option>
                  <option value="somente_emissor">Eu tenho CNPJ e atendo principalmente pessoas físicas / consumidores</option>
                </select>
                <p className="text-xs text-sky-900">
                  Nota: &ldquo;CNPJ técnico&rdquo; não é um regime tributário oficial. Separamos atividade, enquadramento (MEI/ME/PF), regime e natureza da operação.
                </p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">2. O que você vende ou presta?</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  { id: 'servicos', label: 'Serviços técnicos / gerais', desc: 'Instalação, manutenção, eletricista, TI, consultoria.' },
                  { id: 'misto', label: 'Serviços + Peças (operação mista)', desc: 'Manutenção com troca de peças e mão de obra.' },
                  { id: 'comercio', label: 'Comércio de mercadorias', desc: 'Loja física, balcão ou venda B2B (NF-e / NFC-e).' },
                  { id: 'saude_medicina', label: 'Medicina (Médico PF ou Clínica)', desc: 'Habilita módulo Saúde (vedado ao MEI).' },
                  { id: 'saude_odontologia', label: 'Odontologia (Dentista PF ou Clínica)', desc: 'Habilita módulo Saúde (vedado ao MEI).' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setWhatYouSell(opt.id);
                      if (opt.id.startsWith('saude') && taxRegime === 'MEI') {
                        setTaxRegime(personKind === 'PF' ? 'AUTONOMO_PF' : 'SIMPLES_NACIONAL');
                      }
                    }}
                    className={`p-3.5 rounded-xl border text-left ${whatYouSell === opt.id ? 'border-teal-700 bg-teal-50' : 'border-slate-200'}`}
                  >
                    <div className="font-bold text-sm text-slate-900">{opt.label}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>

              {isHealthActivity && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900">
                  <strong>Regra oficial:</strong> Medicina e Odontologia não podem ser MEI por serem profissões regulamentadas por conselho (CRM/CRO). Escolha Autônomo PF (Receita Saúde) ou PJ (Simples Nacional / Lucro Presumido).
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onb-regime" className="block text-sm font-medium text-slate-800">
                    Enquadramento / Regime tributário
                  </label>
                  <select
                    id="onb-regime"
                    value={taxRegime}
                    onChange={(e) => setTaxRegime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {personKind === 'PF' && <option value="AUTONOMO_PF">Pessoa Física / Autônomo (Carnê-Leão / Receita Saúde)</option>}
                    {!isHealthActivity && personKind === 'PJ' && <option value="MEI">MEI (conferir ocupação permitida)</option>}
                    {personKind === 'PJ' && <option value="SIMPLES_NACIONAL">Simples Nacional (ME / EPP)</option>}
                    {personKind === 'PJ' && <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>}
                    {personKind === 'PJ' && <option value="LUCRO_REAL">Lucro Real</option>}
                  </select>
                </div>
                <div>
                  <label htmlFor="onb-cnae" className="block text-sm font-medium text-slate-800">
                    Atividade principal (CNAE de referência)
                  </label>
                  <select
                    id="onb-cnae"
                    value={cnaePrimary}
                    onChange={(e) => setCnaePrimary(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {MEI_OCCUPATION_RULES.map((r) => (
                      <option key={r.cnae} value={r.cnae}>
                        {r.cnae} — {r.occupationName} ({r.meiAllowed ? 'MEI OK' : 'Vedado ao MEI'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">3. Em qual cidade e estado você atua?</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="onb-city" className="block text-sm font-medium text-slate-800">Cidade</label>
                  <input
                    id="onb-city"
                    value={cityName}
                    onChange={(e) => setCityName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="onb-uf" className="block text-sm font-medium text-slate-800">Estado (UF)</label>
                  <input
                    id="onb-uf"
                    maxLength={2}
                    value={stateUf}
                    onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="onb-ibge" className="block text-sm font-medium text-slate-800">Código IBGE do município (ex.: 3550308 para São Paulo)</label>
                <input
                  id="onb-ibge"
                  value={cityIbge}
                  onChange={(e) => setCityIbge(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-slate-900">4. Quem costuma pagar pelos seus serviços ou vendas?</h2>
              <select
                aria-label="Quem costuma pagar"
                value={whoPays}
                onChange={(e) => setWhoPays(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="empresas_cnpj">Empresas com CNPJ (clientes PJ)</option>
                <option value="pessoas_fisicas">Pessoas físicas / consumidores finais</option>
                <option value="responsaveis_pacientes">Pacientes ou responsáveis financeiros (pagador diferente do paciente)</option>
                <option value="ambos">Tanto empresas (CNPJ) quanto pessoas físicas (CPF)</option>
              </select>

              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h3 className="font-semibold text-sm text-slate-900">Dados do emissor para começar (opcional salvar depois)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="onb-doc" className="block text-xs font-medium text-slate-700">
                      Seu CPF ou CNPJ (aceita alfanumérico 2026)
                    </label>
                    <input
                      id="onb-doc"
                      value={issuerDocument}
                      onChange={(e) => setIssuerDocument(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-legal" className="block text-xs font-medium text-slate-700">
                      Razão Social ou Nome Completo
                    </label>
                    <input
                      id="onb-legal"
                      value={issuerLegalName}
                      onChange={(e) => setIssuerLegalName(e.target.value)}
                      placeholder="Ex.: Minha Empresa Serviços MEI"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-200">
            <div className="flex gap-2">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => s - 1)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Voltar
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => save(false)}
                className="px-4 py-2 rounded-lg border border-teal-700 text-teal-800 text-sm font-semibold hover:bg-teal-50"
              >
                Salvar e retomar depois
              </button>
            </div>
            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
              >
                Próxima etapa
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => save(true)}
                className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800"
              >
                {saving ? 'Salvando...' : 'Concluir e emitir primeira nota'}
              </button>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
