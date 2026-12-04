'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/apiClient';
import { Search, X, Lock, UserCheck, Building2, ArrowUpRight, Loader2, Shield } from 'lucide-react';

export interface GlobalSearchResult {
  id: number;
  name: string;
  company: string | null;
  status: string;
  masked_phone: string;
  assigned_user_id: number | null;
  assigned_user_name: string;
  assigned_user_role: string | null;
  conversation_id: number | null;
  can_access: boolean;
}

export default function GlobalSearch() {
  const router = useRouter();
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut: Ctrl+K or Cmd+K focuses global search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const trimmed = queryText.trim();
  const cleanDigits = trimmed.replace(/\D/g, '');
  const isPhoneOnlyQuery = cleanDigits.length > 0 && /^[+\d\s\-().]+$/.test(trimmed);
  const meetsMinLength =
    trimmed.length >= 6 && (!isPhoneOnlyQuery || cleanDigits.length >= 6);

  // Debounced global search API call
  useEffect(() => {
    if (!meetsMinLength) {
      setResults([]);
      setIsLoading(false);
      setHasSearched(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    const timer = setTimeout(async () => {
      try {
        const res = await api.get<{ results: GlobalSearchResult[] }>(
          `/contacts/global-search?q=${encodeURIComponent(trimmed)}`
        );
        if (!cancelled) {
          setResults(res?.results || []);
          setHasSearched(true);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setHasSearched(true);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [meetsMinLength, trimmed]);

  const handleSelectResult = (item: GlobalSearchResult) => {
    if (!item.can_access) return;
    setIsOpen(false);
    if (item.conversation_id) {
      if (typeof window !== 'undefined' && window.location.pathname === '/inbox') {
        window.dispatchEvent(
          new CustomEvent('inbox-open-conversation', { detail: { conversationId: item.conversation_id } })
        );
      } else {
        router.push(`/inbox?conversation_id=${item.conversation_id}`);
      }
    } else {
      router.push('/contacts');
    }
  };

  const showDropdown = isOpen && trimmed.length > 0;

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0 md:max-w-xl lg:max-w-2xl mx-1 sm:mx-2 md:mx-4">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={queryText}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQueryText(e.target.value);
            setIsOpen(true);
          }}
          placeholder="Search contacts (min 6 chars)..."
          aria-label="Global contact search"
          className="w-full pl-9 pr-9 lg:pr-16 py-2 bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-full md:rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
        />
        <div className="absolute right-2.5 flex items-center gap-1">
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin" />
          ) : queryText ? (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                setResults([]);
                setHasSearched(false);
                inputRef.current?.focus();
              }}
              aria-label="Clear global search"
              className="p-0.5 text-slate-400 hover:text-slate-600 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 bg-white border border-slate-200 rounded">
              Ctrl K
            </kbd>
          )}
        </div>
      </div>

      {showDropdown && (
        <div className="fixed left-3 right-3 top-[calc(3.5rem+env(safe-area-inset-top))] mt-1 md:absolute md:left-1/2 md:-translate-x-1/2 md:right-auto md:top-full md:mt-2 md:w-[540px] lg:w-[600px] max-w-[calc(100vw-1.5rem)] bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden z-50">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
            <span className="flex items-center gap-1.5 min-w-0">
              <Shield className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate">Workspace Contact Lookup (Masked Privacy)</span>
            </span>
            {hasSearched && !isLoading && (
              <span className="shrink-0">
                {results.length} match{results.length === 1 ? '' : 'es'}
              </span>
            )}
          </div>

          {!meetsMinLength ? (
            <div className="px-4 py-5 text-center text-xs sm:text-[13px] text-slate-500">
              Type at least 6 characters (or 6 phone digits) to search...
            </div>
          ) : isLoading && results.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs sm:text-[13px] text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              <span>Searching workspace contacts...</span>
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs sm:text-[13px] text-slate-500">
              No matching contacts found in this workspace for &ldquo;{trimmed}&rdquo;.
            </div>
          ) : (
            <div className="max-h-[70dvh] sm:max-h-[420px] overflow-y-auto divide-y divide-slate-100">
              {results.map((item) => {
                const isUnassigned = !item.assigned_user_id || item.assigned_user_name === 'Unassigned';
                return (
                  <div
                    key={item.id}
                    onClick={() => handleSelectResult(item)}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition ${
                      item.can_access
                        ? 'hover:bg-emerald-50/50 cursor-pointer'
                        : 'bg-white cursor-default'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {item.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-xs text-slate-900 truncate">
                            {item.name}
                          </span>
                          {item.company && (
                            <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] text-slate-400 truncate max-w-[120px]">
                              <Building2 className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{item.company}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded">
                            <Lock className="w-2.5 h-2.5 text-slate-400" />
                            <span>{item.masked_phone}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            isUnassigned
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          <UserCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span className="truncate max-w-[145px]">{item.assigned_user_name}</span>
                        </span>
                      </div>

                      {item.can_access ? (
                        <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <span
                          title="Contact belongs to another team member"
                          className="p-1 text-slate-300 shrink-0"
                        >
                          <Lock className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
