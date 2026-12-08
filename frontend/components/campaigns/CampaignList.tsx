'use client';

import React, { useState } from 'react';
import { Campaign } from '@/lib/types';
import { formatDateInAppTz, formatDateTimeInAppTz } from '@/lib/dateFormat';
import {
  Megaphone,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Play,
  AlertCircle,
  FileText,
  BarChart2,
  Send,
  Trash2,
  ArrowRight,
  Users,
  Table,
  LayoutGrid,
} from 'lucide-react';
import Link from 'next/link';

interface Metrics {
  total_campaigns: number;
  total_recipients: number;
  total_sent: number;
  total_delivered: number;
  total_read: number;
  total_failed: number;
}

interface Props {
  campaigns: Campaign[];
  metrics: Metrics;
  loading: boolean;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  statusFilter: string;
  setStatusFilter: (s: string) => void;
  teamFilter?: string;
  setTeamFilter?: (v: string) => void;
  filterOptions?: Array<{ value: string; label: string }>;
  onDeleteCampaign: (c: Campaign) => void;
  onSendNow: (c: Campaign) => void;
}

export default function CampaignList({
  campaigns,
  metrics,
  loading,
  searchTerm,
  setSearchTerm,
  statusFilter,
  setStatusFilter,
  teamFilter = 'all',
  setTeamFilter,
  filterOptions = [],
  onDeleteCampaign,
  onSendNow,
}: Props) {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const deliveryPct =
    metrics.total_recipients > 0
      ? Math.round((metrics.total_delivered / metrics.total_recipients) * 100)
      : 0;

  const readPct =
    metrics.total_delivered > 0
      ? Math.round((metrics.total_read / metrics.total_delivered) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {/* KPI Metrics Cards Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900">{metrics.total_campaigns}</div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Total Campaigns
            </div>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <Send className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900">{metrics.total_sent}</div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Dispatched Msgs
            </div>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-emerald-700">{deliveryPct}%</div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Delivery Rate ({metrics.total_delivered})
            </div>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <BarChart2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xl font-bold text-amber-700">{readPct}%</div>
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Read Rate ({metrics.total_read})
            </div>
          </div>
        </div>
      </div>

      {/* Controls Bar: Search, Filters, View Switcher & Create Button */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search campaigns..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {['all', 'completed', 'scheduled', 'draft', 'failed'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {setTeamFilter && filterOptions.length > 0 && (
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none max-w-[210px]"
            >
              <option value="all">All Visible Campaigns</option>
              {filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {/* View Switcher Toggle: Table vs Cards */}
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Table className="w-3.5 h-3.5 text-emerald-600" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg transition ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-purple-600" />
              <span>Cards</span>
            </button>
          </div>
        </div>

        <Link
          href="/campaigns/new"
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New WhatsApp Campaign</span>
        </Link>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-xs">
          Loading campaigns...
        </div>
      ) : campaigns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto mb-2">
            <Megaphone className="w-6 h-6" />
          </div>
          <div className="font-bold text-slate-800 text-sm">No campaigns found</div>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-3">
            Reach hundreds of customers at once with approved Meta WhatsApp templates.
          </p>
          <Link
            href="/campaigns/new"
            className="px-4 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create First Campaign</span>
          </Link>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW (Default) */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Campaign Name</th>
                  <th className="py-3 px-4">Template</th>
                  <th className="py-3 px-4">Target Audience</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Delivery & Read</th>
                  <th className="py-3 px-4">Timing</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {campaigns.map((c) => {
                  const delRate =
                    c.total_recipients > 0
                      ? Math.round((c.delivered_count / c.total_recipients) * 100)
                      : 0;

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition">
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="hover:text-emerald-700 transition flex items-center gap-2 group"
                        >
                          <span className="truncate max-w-[180px]">{c.name}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-emerald-600 transition shrink-0" />
                        </Link>
                        {c.description && (
                          <div className="text-[10px] text-slate-400 font-normal truncate max-w-[200px]">
                            {c.description}
                          </div>
                        )}
                        {c.creator?.name && (
                          <div className="text-[10px] text-slate-500 font-medium mt-0.5">
                            By: <span className="text-slate-700 font-semibold">{c.creator.name}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-mono text-[11px] truncate">{c.template_name}</span>
                        </div>
                        <span className="text-[9px] uppercase font-bold text-slate-400 bg-slate-100 px-1.5 py-0.2 rounded mt-0.5 inline-block">
                          {c.template_category}
                        </span>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          <span>{c.total_recipients} recipients</span>
                        </div>
                        <div className="text-[10px] text-slate-400 capitalize">
                          Target: {c.target_type}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {c.status === 'completed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Completed</span>
                          </span>
                        ) : c.status === 'scheduled' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                            <Clock className="w-3 h-3" />
                            <span>Scheduled</span>
                          </span>
                        ) : c.status === 'processing' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                            <Send className="w-3 h-3" />
                            <span>Sending...</span>
                          </span>
                        ) : c.status === 'cancelled' || c.status === 'failed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                            <AlertCircle className="w-3 h-3" />
                            <span className="capitalize">{c.status}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                            <span>Draft</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {c.status === 'completed' || c.sent_count > 0 ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                              <span>Delivered: {delRate}%</span>
                              <span className="text-slate-400">Read: {c.read_count}</span>
                            </div>
                            <div className="w-28 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-emerald-500 h-1.5 rounded-full"
                                style={{ width: `${delRate}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">-</span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-[11px] text-slate-500">
                        {c.completed_at ? (
                          <div>Sent on {formatDateInAppTz(c.completed_at)}</div>
                        ) : c.scheduled_at ? (
                          <div className="text-purple-700 font-semibold">
                            Scheduled: {formatDateTimeInAppTz(c.scheduled_at)}
                          </div>
                        ) : (
                          <div>Created {c.created_at ? formatDateInAppTz(c.created_at) : '-'}</div>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {(c.status === 'draft' || c.status === 'scheduled') && (
                            <button
                              onClick={() => onSendNow(c)}
                              title="Dispatch Campaign Now"
                              className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg font-bold text-[11px] transition flex items-center gap-1"
                            >
                              <Play className="w-3 h-3" />
                              <span>Send</span>
                            </button>
                          )}

                          <Link
                            href={`/campaigns/${c.id}`}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-[11px] transition flex items-center gap-1"
                          >
                            <BarChart2 className="w-3 h-3" />
                            <span>Stats</span>
                          </Link>

                          <button
                            onClick={() => onDeleteCampaign(c)}
                            title="Delete Campaign"
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* CARD GRID VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {campaigns.map((c) => {
            const delRate =
              c.total_recipients > 0
                ? Math.round((c.delivered_count / c.total_recipients) * 100)
                : 0;

            return (
              <div
                key={c.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <Link
                        href={`/campaigns/${c.id}`}
                        className="font-bold text-sm text-slate-900 hover:text-emerald-700 transition"
                      >
                        {c.name}
                      </Link>
                      {c.description && (
                        <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{c.description}</p>
                      )}
                    </div>

                    {c.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Completed</span>
                      </span>
                    ) : c.status === 'scheduled' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 shrink-0">
                        <Clock className="w-3 h-3" />
                        <span>Scheduled</span>
                      </span>
                    ) : c.status === 'processing' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 shrink-0">
                        <Send className="w-3 h-3" />
                        <span>Sending...</span>
                      </span>
                    ) : c.status === 'cancelled' || c.status === 'failed' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 shrink-0">
                        <AlertCircle className="w-3 h-3" />
                        <span className="capitalize">{c.status}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 shrink-0">
                        <span>Draft</span>
                      </span>
                    )}
                  </div>

                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 space-y-1.5 my-3 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-mono text-[11px] font-bold">{c.template_name}</span>
                      </span>
                      <span className="text-[10px] font-bold text-slate-400 uppercase">
                        {c.template_category}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-600">
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-slate-400" />
                        <span>Audience</span>
                      </span>
                      <span className="font-bold text-slate-900">{c.total_recipients} contacts</span>
                    </div>

                    {c.creator?.name && (
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Created By</span>
                        <span className="font-semibold text-slate-800">{c.creator.name}</span>
                      </div>
                    )}
                  </div>

                  {c.status === 'completed' || c.sent_count > 0 ? (
                    <div className="space-y-1 mb-4">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                        <span>Delivery Rate: {delRate}%</span>
                        <span>Read: {c.read_count}</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${delRate}%` }} />
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {(c.status === 'draft' || c.status === 'scheduled') && (
                      <button
                        onClick={() => onSendNow(c)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold text-xs transition flex items-center gap-1 shadow-xs"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Send Now</span>
                      </button>
                    )}

                    <Link
                      href={`/campaigns/${c.id}`}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition flex items-center gap-1"
                    >
                      <BarChart2 className="w-3.5 h-3.5" />
                      <span>Analytics</span>
                    </Link>
                  </div>

                  <button
                    onClick={() => onDeleteCampaign(c)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                    title="Delete Campaign"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
