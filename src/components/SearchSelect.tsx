'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Search, ChevronDown, X } from 'lucide-react';
import type { ReferenceKind, ReferenceOption } from '@/modules/references/types';

interface SearchSelectProps {
  id?: string;
  label?: string;
  kind: ReferenceKind;
  value: string;
  onChange: (value: string, option?: ReferenceOption) => void;
  placeholder?: string;
  cityIbge?: string;
  helpText?: string;
  compact?: boolean;
}

export function SearchSelect({
  id,
  label,
  kind,
  value,
  onChange,
  placeholder = 'Pesquisar por código ou descrição...',
  cityIbge,
  helpText,
  compact = false,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<ReferenceOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedOption, setSelectedOption] = useState<ReferenceOption | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Busca inicial do rótulo quando já existe value pré-selecionado
  useEffect(() => {
    if (!value) {
      setSelectedOption(null);
      return;
    }
    if (selectedOption?.value === value) return;
    let active = true;
    const qs = new URLSearchParams({ kind, q: value, limit: '10' });
    if (cityIbge) qs.set('cityIbge', cityIbge);
    fetch(`/api/references?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (!active) return;
        const found = (d.items || []).find((it: ReferenceOption) => it.value === value);
        if (found) setSelectedOption(found);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [kind, value, cityIbge, selectedOption?.value]);

  // Busca com debounce quando dropdown está aberto
  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      const qs = new URLSearchParams({ kind, q: query, limit: '25' });
      if (cityIbge) qs.set('cityIbge', cityIbge);
      fetch(`/api/references?${qs.toString()}`)
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((d) => {
          if (active) setOptions(d.items || []);
        })
        .catch(() => {
          if (active) setOptions([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, kind, query, cityIbge]);

  return (
    <div ref={wrapperRef} className="relative min-w-0">
      {label && (
        <label htmlFor={id} className={`block font-medium text-slate-700 ${compact ? 'text-xs' : 'text-sm text-slate-800'}`}>
          {label}
        </label>
      )}

      <div className="mt-1 relative">
        <button
          id={id}
          type="button"
          aria-expanded={open}
          aria-haspopup="listbox"
          onClick={() => setOpen((v) => !v)}
          className={`w-full text-left flex items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white hover:border-teal-600 transition-colors ${
            compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
          }`}
        >
          <span className={`truncate ${value ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
            {selectedOption ? selectedOption.label : value || placeholder}
          </span>
          <span className="flex items-center gap-1 shrink-0 text-slate-400">
            {value && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Limpar seleção"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedOption(null);
                  onChange('', undefined);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation();
                    setSelectedOption(null);
                    onChange('', undefined);
                  }
                }}
                className="p-0.5 hover:text-red-600"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown className="w-4 h-4" />
          </span>
        </button>

        {open && (
          <div className="absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl overflow-hidden">
            <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                aria-label={`Pesquisar ${label || kind}`}
                className="w-full bg-transparent text-xs sm:text-sm text-slate-900 focus:outline-none"
              />
            </div>

            <div role="listbox" className="max-h-60 overflow-y-auto divide-y divide-slate-100">
              {loading ? (
                <div className="p-3 text-xs text-slate-500">Buscando no banco de dados...</div>
              ) : options.length === 0 ? (
                <div className="p-3 text-xs text-slate-500">
                  Nenhum código encontrado para &ldquo;{query}&rdquo;. Tente outro termo ou número.
                </div>
              ) : (
                options.map((opt) => (
                  <button
                    key={`${opt.value}-${opt.label}`}
                    type="button"
                    role="option"
                    aria-selected={opt.value === value}
                    onClick={() => {
                      setSelectedOption(opt);
                      onChange(opt.value, opt);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full text-left px-3 py-2 hover:bg-teal-50 transition-colors ${
                      opt.value === value ? 'bg-teal-50/80' : ''
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">{opt.label}</div>
                    {opt.sublabel && <div className="text-[11px] text-slate-500 mt-0.5">{opt.sublabel}</div>}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {helpText && <p className="text-[11px] text-slate-500 mt-1">{helpText}</p>}
    </div>
  );
}
