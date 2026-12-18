'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { SearchSelect } from '@/components/SearchSelect';
import { useSession } from '@/components/SessionProvider';

interface CatalogRow {
  id: string;
  item_type: 'SERVICE' | 'PRODUCT';
  name: string;
  public_description: string;
  internal_notes: string | null;
  sku: string | null;
  unit: string;
  unit_price: string;
  stock_qty: string;
  ncm: string | null;
  cfop_default: string | null;
  cst_csosn_default: string | null;
  lc116_code: string | null;
  municipal_service_code: string | null;
  iss_rate: string | null;
}

export default function CatalogoPage() {
  const { session } = useSession();
  const [items, setItems] = useState<CatalogRow[]>([]);
  const [itemType, setItemType] = useState<'SERVICE' | 'PRODUCT'>('SERVICE');
  const [name, setName] = useState('');
  const [publicDescription, setPublicDescription] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [lc116Code, setLc116Code] = useState('14.01');
  const [municipalCode, setMunicipalCode] = useState('07498');
  const [ncm, setNcm] = useState('84143011');
  const [cfopDefault, setCfopDefault] = useState('5102');
  const [cstCsosnDefault, setCstCsosnDefault] = useState('102');
  const [sku, setSku] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/catalog', { cache: 'no-store' });
    if (res.ok) setItems((await res.json()).items || []);
  }, []);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/catalog', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        itemType,
        name,
        publicDescription,
        internalNotes,
        unitPrice: Number(unitPrice || 0),
        sku,
        lc116Code: itemType === 'SERVICE' ? lc116Code : null,
        municipalServiceCode: itemType === 'SERVICE' ? municipalCode : null,
        ncm: itemType === 'PRODUCT' ? ncm : null,
        cfopDefault: itemType === 'PRODUCT' ? cfopDefault : null,
        cstCsosnDefault: itemType === 'PRODUCT' ? cstCsosnDefault : null,
      }),
    });
    if (res.ok) {
      setMsg('Item adicionado ao catálogo!');
      setName('');
      setPublicDescription('');
      setInternalNotes('');
      setUnitPrice('');
      load();
    }
  }

  async function quickSetMunicipal(id: string) {
    await fetch('/api/catalog', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, municipalServiceCode: '07498' }),
    });
    setMsg('Código municipal 07498 configurado no serviço.');
    load();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Produtos e Serviços</h1>
          <p className="text-sm text-slate-600">
            Separe sempre a <strong>descrição pública</strong> (transmitida na nota) das <strong>observações internas</strong> (nunca transmitidas).
          </p>
        </div>

        {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl p-3 text-sm">{msg}</div>}

        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
          <div className="flex gap-2">
            <button type="button" onClick={() => setItemType('SERVICE')} className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${itemType === 'SERVICE' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
              Novo Serviço (NFS-e)
            </button>
            <button type="button" onClick={() => setItemType('PRODUCT')} className={`px-4 py-1.5 rounded-lg text-xs font-semibold ${itemType === 'PRODUCT' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
              Novo Produto / Peça (NF-e / NFC-e)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input required placeholder="Nome interno do item" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input required type="number" step="0.01" placeholder="Preço padrão (R$)" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder="SKU / Código interno" value={sku} onChange={(e) => setSku(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder="Descrição pública (vai na nota fiscal)" value={publicDescription} onChange={(e) => setPublicDescription(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder="Observação interna (NUNCA transmitida)" value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>

          {itemType === 'SERVICE' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SearchSelect
                id="cat-lc116"
                label="Classificação Nacional (LC 116)"
                kind="lc116"
                value={lc116Code}
                onChange={(val) => setLc116Code(val)}
                placeholder="Pesquisar LC 116 por número ou nome do serviço..."
                compact
              />
              <SearchSelect
                id="cat-cmun"
                label="Código Municipal do Serviço"
                kind="municipal_service"
                value={municipalCode}
                onChange={(val, opt) => {
                  setMunicipalCode(val);
                  if (opt?.meta?.lc116Code) setLc116Code(String(opt.meta.lc116Code));
                }}
                placeholder="Pesquisar serviço municipal ou Padrão Nacional..."
                compact
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <SearchSelect
                id="cat-ncm"
                label="NCM (8 dígitos)"
                kind="ncm"
                value={ncm}
                onChange={(val, opt) => {
                  setNcm(val);
                  if (opt?.meta?.defaultCfop) setCfopDefault(String(opt.meta.defaultCfop));
                }}
                placeholder="Pesquisar NCM por código ou produto..."
                compact
              />
              <SearchSelect
                id="cat-cfop"
                label="CFOP padrão"
                kind="cfop"
                value={cfopDefault}
                onChange={(val) => setCfopDefault(val)}
                placeholder="Pesquisar CFOP (ex.: 5102, revenda)..."
                compact
              />
              <SearchSelect
                id="cat-cst"
                label="CSOSN / CST ICMS"
                kind="cst_csosn"
                value={cstCsosnDefault}
                onChange={(val) => setCstCsosnDefault(val)}
                placeholder="Pesquisar CSOSN / CST..."
                compact
              />
            </div>
          )}

          <button type="submit" className="bg-teal-700 text-white px-5 py-2 rounded-lg text-sm font-semibold">
            Salvar no catálogo
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200">
          {items.map((item) => (
            <div key={item.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <div className="font-bold text-slate-900">
                  <span className="text-[11px] bg-slate-100 px-2 py-0.5 rounded mr-2">
                    {item.item_type === 'SERVICE' ? 'SERVIÇO' : 'PRODUTO'}
                  </span>
                  {item.name}
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  Texto na nota: {item.public_description}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {item.item_type === 'SERVICE'
                    ? `LC116: ${item.lc116_code || '—'} • Cód. Municipal: ${item.municipal_service_code || 'PENDENTE'}`
                    : `NCM: ${item.ncm || '—'} • CFOP: ${item.cfop_default || '—'} • CSOSN: ${item.cst_csosn_default || '—'} • Estoque: ${item.stock_qty}`}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {item.item_type === 'SERVICE' && !item.municipal_service_code && (
                  <button type="button" onClick={() => quickSetMunicipal(item.id)} className="text-xs bg-amber-100 text-amber-900 px-2.5 py-1 rounded font-semibold">
                    Configurar Cód. Municipal
                  </button>
                )}
                <span className="font-bold text-teal-800">R$ {Number(item.unit_price).toFixed(2)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
