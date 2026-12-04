'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { formatDateInAppTz, formatDateTimeInAppTz } from '@/lib/dateFormat';
import {
  Search,
  ShieldCheck,
  ShieldOff,
  Clock,
  Users,
  Download,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Info,
} from 'lucide-react';

interface OptContactRow {
  id: number;
  name: string;
  phone: string;
  email?: string | null;
  company?: string | null;
  status: string;
  opt_in_status: 'opted_in' | 'opted_out' | 'pending';
  opt_in_source?: string | null;
  opt_in_updated_at?: string | null;
  opt_out_reason?: string | null;
  last_interaction_at?: string | null;
}

export default function OptInOutList() {
  const [contacts, setContacts] = useState<OptContactRow[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    opted_in: 0,
    opted_out: 0,
    pending: 0,
  });
  const [statusFilter, setStatusFilter] = useState<'all' | 'opted_in' | 'opted_out' | 'pending'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);

  const fetchOptList = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('opt_in_status', statusFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      params.set('per_page', '100');

      const res = await api.get(`/contacts/opt-status?${params.toString()}`);
      setContacts(res.data || []);
      if (res.summary) setSummary(res.summary);
      setSelectedIds([]);
    } catch (err) {
      console.error('Failed to load opt-in/opt-out list:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      fetchOptList();
    }, 200);
    return () => clearTimeout(t);
  }, [statusFilter, searchTerm]);

  const handleToggleSingle = async (
    contact: OptContactRow,
    nextStatus: 'opted_in' | 'opted_out' | 'pending'
  ) => {
    let reason: string | undefined;
    if (nextStatus === 'opted_out') {
      const input = window.prompt(
        `Reason for opting out ${contact.name} (optional):`,
        contact.opt_out_reason || 'Customer requested opt-out'
      );
      if (input === null) return;
      reason = input.trim() || 'Customer requested opt-out';
    }

    setUpdatingId(contact.id);
    try {
      await api.put(`/contacts/${contact.id}/opt-status`, {
        opt_in_status: nextStatus,
        opt_out_reason: reason,
      });
      await fetchOptList();
    } catch (err: any) {
      alert(err.message || 'Failed to update opt-in status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBulkUpdate = async (nextStatus: 'opted_in' | 'opted_out' | 'pending') => {
    if (selectedIds.length === 0) return;
    let reason: string | undefined;
    if (nextStatus === 'opted_out') {
      const input = window.prompt(
        `Reason for opting out ${selectedIds.length} selected contact(s):`,
        'Bulk opt-out by team'
      );
      if (input === null) return;
      reason = input.trim() || 'Bulk opt-out by team';
    }

    setBulkUpdating(true);
    try {
      await api.post('/contacts/opt-status', {
        contact_ids: selectedIds,
        opt_in_status: nextStatus,
        opt_out_reason: reason,
      });
      await fetchOptList();
    } catch (err: any) {
      alert(err.message || 'Bulk update failed');
    } finally {
      setBulkUpdating(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Name', 'Phone', 'Company', 'Opt Status', 'Source', 'Reason', 'Last Updated'];
    const rows = contacts.map((c) => [
      c.name,
      c.phone,
      c.company || '',
      c.opt_in_status,
      c.opt_in_source || '',
      c.opt_out_reason || '',
      c.opt_in_updated_at || c.last_interaction_at || '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whatsapp_opt_in_out_${statusFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const allSelected = contacts.length > 0 && selectedIds.length === contacts.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(contacts.map((c) => c.id));
    }
  };

  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`p-4 rounded-2xl border text-left transition ${
            statusFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
              : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${statusFilter === 'all' ? 'text-slate-300' : 'text-slate-500'}`}>
              All Contacts
            </span>
            <Users className={`w-4 h-4 ${statusFilter === 'all' ? 'text-slate-300' : 'text-slate-400'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{summary.total}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('opted_in')}
          className={`p-4 rounded-2xl border text-left transition ${
            statusFilter === 'opted_in'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
              : 'bg-white border-slate-200 hover:bg-emerald-50/40 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${statusFilter === 'opted_in' ? 'text-emerald-100' : 'text-emerald-700'}`}>
              Opted In
            </span>
            <ShieldCheck className={`w-4 h-4 ${statusFilter === 'opted_in' ? 'text-emerald-100' : 'text-emerald-600'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{summary.opted_in}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('opted_out')}
          className={`p-4 rounded-2xl border text-left transition ${
            statusFilter === 'opted_out'
              ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
              : 'bg-white border-slate-200 hover:bg-rose-50/40 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${statusFilter === 'opted_out' ? 'text-rose-100' : 'text-rose-700'}`}>
              Opted Out
            </span>
            <ShieldOff className={`w-4 h-4 ${statusFilter === 'opted_out' ? 'text-rose-100' : 'text-rose-600'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{summary.opted_out}</div>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter('pending')}
          className={`p-4 rounded-2xl border text-left transition ${
            statusFilter === 'pending'
              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
              : 'bg-white border-slate-200 hover:bg-amber-50/40 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${statusFilter === 'pending' ? 'text-amber-100' : 'text-amber-700'}`}>
              Pending Consent
            </span>
            <Clock className={`w-4 h-4 ${statusFilter === 'pending' ? 'text-amber-100' : 'text-amber-600'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{summary.pending}</div>
        </button>
      </div>

      {/* Automatic Keyword Info Banner */}
      <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl text-xs text-blue-900 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>Automatic WhatsApp Compliance:</strong> Customers who reply with{' '}
          <code className="px-1.5 py-0.5 bg-white rounded border border-blue-200 font-mono text-[11px]">STOP</code>,{' '}
          <code className="px-1.5 py-0.5 bg-white rounded border border-blue-200 font-mono text-[11px]">UNSUBSCRIBE</code>,{' '}
          <code className="px-1.5 py-0.5 bg-white rounded border border-blue-200 font-mono text-[11px]">OPT OUT</code>, or{' '}
          <code className="px-1.5 py-0.5 bg-white rounded border border-blue-200 font-mono text-[11px]">Stop Promotions</code>{' '}
          are automatically moved to <strong>Opted Out</strong> and excluded from broadcast campaigns. Replying{' '}
          <code className="px-1.5 py-0.5 bg-white rounded border border-blue-200 font-mono text-[11px]">START</code> or{' '}
          <code className="px-1.5 py-0.5 bg-white rounded border border-blue-200 font-mono text-[11px]">OPT IN</code>{' '}
          re-subscribes them automatically.
        </div>
      </div>

      {/* Main List Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by name, phone, company, or opt-out reason..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              {[
                { id: 'all', label: 'All' },
                { id: 'opted_in', label: 'Opted In' },
                { id: 'opted_out', label: 'Opted Out' },
                { id: 'pending', label: 'Pending' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id as any)}
                  className={`px-3 py-1 rounded-lg transition ${
                    statusFilter === t.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={bulkUpdating}
                  onClick={() => handleBulkUpdate('opted_in')}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
                >
                  Opt In ({selectedIds.length})
                </button>
                <button
                  type="button"
                  disabled={bulkUpdating}
                  onClick={() => handleBulkUpdate('opted_out')}
                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition disabled:opacity-50"
                >
                  Opt Out ({selectedIds.length})
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={contacts.length === 0}
              className="px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={fetchOptList}
              title="Refresh list"
              className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading opt-in / opt-out list...</div>
        ) : contacts.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No contacts match this opt-in / opt-out filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4 w-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                  </th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Consent Status</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Last Updated</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {contacts.map((c) => {
                  const isOptedOut = c.opt_in_status === 'opted_out';
                  const isPending = c.opt_in_status === 'pending';
                  const isChecked = selectedIds.includes(c.id);

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectOne(c.id)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        {c.company && (
                          <div className="text-[10px] text-slate-400">{c.company}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">{c.phone}</td>
                      <td className="py-3 px-4">
                        {isOptedOut ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <XCircle className="w-3 h-3" />
                            <span>Opted Out</span>
                          </span>
                        ) : isPending ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3" />
                            <span>Pending</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Opted In</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        {c.opt_in_source || 'Workspace Default'}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500 max-w-xs truncate" title={c.opt_out_reason || ''}>
                        {c.opt_out_reason || '-'}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                        {c.opt_in_updated_at
                          ? formatDateTimeInAppTz(c.opt_in_updated_at)
                          : c.last_interaction_at
                          ? formatDateInAppTz(c.last_interaction_at)
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isOptedOut ? (
                          <button
                            type="button"
                            disabled={updatingId === c.id}
                            onClick={() => handleToggleSingle(c, 'opted_in')}
                            className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                          >
                            {updatingId === c.id ? 'Updating...' : 'Opt In'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingId === c.id}
                            onClick={() => handleToggleSingle(c, 'opted_out')}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                          >
                            {updatingId === c.id ? 'Updating...' : 'Opt Out'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
