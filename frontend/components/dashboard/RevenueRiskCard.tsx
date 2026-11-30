'use client';

import React, { useState } from 'react';
import { RevenueRiskData } from '@/lib/types';
import {
  AlertTriangle,
  TrendingDown,
  ArrowUpRight,
  CheckCircle2,
  UserPlus,
  Clock,
  Table,
  LayoutList,
  Phone,
  User,
  MessageSquare,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  data: RevenueRiskData | null;
}

export default function RevenueRiskCard({ data }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [modalViewMode, setModalViewMode] = useState<'table' | 'cards'>('table');

  if (!data) return null;

  return (
    <>
      <div className="bg-gradient-to-br from-rose-950 via-slate-900 to-slate-950 rounded-2xl p-6 text-white border border-rose-500/30 shadow-xl shadow-rose-950/20 relative overflow-hidden">
        {/* Glow ambient background */}
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-rose-600/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="flex items-center gap-2 text-rose-400 font-semibold text-xs tracking-wider uppercase">
              <AlertTriangle className="w-4 h-4 animate-bounce" />
              <span>Revenue Intelligence Alert</span>
            </div>

            <div className="mt-2 flex items-baseline gap-3">
              <span className="text-3xl md:text-4xl font-extrabold text-white tracking-tight">
                ₹{data.total_revenue_at_risk.toLocaleString('en-IN')}
              </span>
              <span className="text-xs font-medium text-rose-300/80 bg-rose-500/20 px-2.5 py-1 rounded-full border border-rose-500/30">
                Potential Revenue at Risk
              </span>
            </div>

            <div className="mt-4 grid sm:grid-cols-3 gap-3 text-xs text-slate-300">
              <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/60 flex items-center gap-2.5">
                <div className="w-2 h-2 rounded-full bg-rose-400"></div>
                <span><strong>{data.unassigned_deals_count}</strong> high-value leads unassigned</span>
              </div>
              <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/60 flex items-center gap-2.5">
                <div className="w-2 h-2 rounded-full bg-amber-400"></div>
                <span><strong>{data.stalled_quotations_count}</strong> quotations stalled without follow-up</span>
              </div>
              <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/60 flex items-center gap-2.5">
                <div className="w-2 h-2 rounded-full bg-yellow-400"></div>
                <span><strong>{data.overdue_followups_count}</strong> follow-ups overdue</span>
              </div>
            </div>
          </div>

          <div className="shrink-0 flex sm:flex-col justify-end gap-2.5">
            <button
              onClick={() => setShowModal(true)}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2"
            >
              <span>View Opportunities</span>
              <ArrowUpRight className="w-4 h-4" />
            </button>
            <a
              href="/inbox"
              className="px-5 py-2.5 bg-slate-800/80 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition border border-slate-700 flex items-center justify-center gap-2"
            >
              <span>Jump to Inbox</span>
            </a>
          </div>
        </div>
      </div>

      {/* Opportunities Drilldown Modal with Table View (Default) */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-slate-200 max-h-[85vh] flex flex-col">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
              <div className="flex items-center gap-2 text-slate-900">
                <AlertTriangle className="w-5 h-5 text-rose-500" />
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    High-Priority Revenue at Risk Opportunities
                  </h3>
                  <p className="text-xs text-slate-500">
                    {data.opportunities.length} urgent opportunities requiring attention
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {/* View Switcher Toggle */}
                <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setModalViewMode('table')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                      modalViewMode === 'table'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Table className="w-3.5 h-3.5 text-rose-600" />
                    <span>Table View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalViewMode('cards')}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                      modalViewMode === 'cards'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <LayoutList className="w-3.5 h-3.5 text-blue-600" />
                    <span>Cards</span>
                  </button>
                </div>

                <button
                  onClick={() => setShowModal(false)}
                  className="text-slate-400 hover:text-slate-600 text-sm font-semibold p-1"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="py-4 overflow-y-auto flex-1">
              {modalViewMode === 'table' ? (
                /* TABLE VIEW (Default) */
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-3 px-4">Opportunity</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Deal Value</th>
                        <th className="py-3 px-4">Risk Reason</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {data.opportunities.map((opp) => (
                        <tr key={opp.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-bold text-slate-900">
                            <div>{opp.title}</div>
                            <span className="text-[10px] font-mono text-slate-400 font-normal">
                              ID #{opp.id}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800">{opp.contact_name}</div>
                            <div className="text-[10px] font-mono text-slate-400">{opp.contact_phone}</div>
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/60">
                              ₹{opp.value.toLocaleString('en-IN')}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <span className="text-rose-600 text-[11px] font-medium flex items-center gap-1">
                              <span>⚠️</span>
                              <span>{opp.reason}</span>
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <a
                              href="/inbox"
                              className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition"
                            >
                              <span>{opp.action_label}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                /* CARDS VIEW */
                <div className="space-y-3">
                  {data.opportunities.map((opp) => (
                    <div
                      key={opp.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{opp.title}</span>
                          <span className="text-xs font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            ₹{opp.value.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          Customer: <strong>{opp.contact_name}</strong> ({opp.contact_phone})
                        </div>
                        <div className="text-xs text-rose-600 font-medium">
                          ⚠️ {opp.reason}
                        </div>
                      </div>

                      <a
                        href="/inbox"
                        className="shrink-0 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5"
                      >
                        <span>{opp.action_label}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setShowModal(false)}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
