'use client';

import React, { useState } from 'react';
import { ActivityTrendItem, TeamMemberDistribution } from '@/lib/types';
import {
  BarChart2,
  Users,
  CheckCircle2,
  TrendingUp,
  Table,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  trends?: ActivityTrendItem[];
  teamDistribution?: TeamMemberDistribution[];
  resolvedToday?: number;
}

export default function CommunicationActivitySection({
  trends = [],
  teamDistribution = [],
  resolvedToday = 0,
}: Props) {
  const [selectedRange, setSelectedRange] = useState<'7d' | 'today'>('7d');
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');

  const maxTotal = Math.max(...trends.map((t) => t.total), 5);

  const displayedTrends = selectedRange === 'today' ? trends.slice(-1) : trends;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* 1. WhatsApp Messaging Volume Activity (7-Day Trend) */}
      <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-sm text-slate-900">
              WhatsApp Message Volume & Activity
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* View Switcher Toggle: Table View vs Chart */}
            <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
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
                onClick={() => setViewMode('chart')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition ${
                  viewMode === 'chart'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <BarChart2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Chart</span>
              </button>
            </div>

            {/* Range Toggle */}
            <div className="p-1 bg-slate-100 rounded-xl flex text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSelectedRange('today')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  selectedRange === 'today' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setSelectedRange('7d')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  selectedRange === '7d' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                7 Days
              </button>
            </div>
          </div>
        </div>

        {/* Legend */}
        <div className="flex items-center justify-between text-xs font-semibold px-1">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1 text-blue-600">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span>
              Inbound Received
            </span>
            <span className="flex items-center gap-1 text-emerald-600">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
              Outbound Dispatched
            </span>
          </div>

          <div className="text-[11px] text-slate-400 font-normal">
            Total 7-Day: <strong>{trends.reduce((acc, t) => acc + t.total, 0)} msgs</strong>
          </div>
        </div>

        {/* Content: Table View (Default) or Bar Chart */}
        {displayedTrends.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No recent message activity recorded.
          </div>
        ) : viewMode === 'table' ? (
          /* TABLE VIEW */
          <div className="border border-slate-100 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-2.5 px-3">Date / Day</th>
                  <th className="py-2.5 px-3">Inbound</th>
                  <th className="py-2.5 px-3">Outbound</th>
                  <th className="py-2.5 px-3">Total Volume</th>
                  <th className="py-2.5 px-3">Traffic Ratio</th>
                  <th className="py-2.5 px-3 text-right">Outbound Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {displayedTrends.map((item, idx) => {
                  const isToday = item.date === trends[trends.length - 1]?.date;
                  const outboundRatio = item.total > 0 ? Math.round((item.outbound / item.total) * 100) : 0;
                  const inboundRatio = item.total > 0 ? Math.round((item.inbound / item.total) * 100) : 0;

                  return (
                    <tr
                      key={item.date}
                      className={`hover:bg-slate-50/70 transition ${
                        isToday ? 'bg-emerald-50/30 font-semibold' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span className={isToday ? 'text-emerald-700 font-bold' : 'text-slate-800'}>
                            {isToday ? 'Today' : item.label}
                          </span>
                          {isToday && (
                            <span className="text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded">
                              Active
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 text-blue-700 font-bold">
                          <ArrowDownLeft className="w-3 h-3 text-blue-500" />
                          <span>{item.inbound}</span>
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <ArrowUpRight className="w-3 h-3 text-emerald-500" />
                          <span>{item.outbound}</span>
                        </span>
                      </td>

                      <td className="py-2.5 px-3">
                        <span className="font-extrabold text-slate-900">{item.total}</span>
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="w-24 h-2 rounded-full bg-slate-100 flex overflow-hidden">
                          <div style={{ width: `${inboundRatio}%` }} className="bg-blue-500" title={`Inbound: ${inboundRatio}%`} />
                          <div style={{ width: `${outboundRatio}%` }} className="bg-emerald-500" title={`Outbound: ${outboundRatio}%`} />
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <span className="font-mono text-[11px] font-bold text-slate-700">{outboundRatio}%</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* BAR CHART VIEW */
          <div className="pt-2 space-y-3">
            <div className="h-44 flex items-end gap-3 sm:gap-6 pt-4 px-2">
              {displayedTrends.map((item, idx) => {
                const inboundHeight = Math.round((item.inbound / maxTotal) * 120);
                const outboundHeight = Math.round((item.outbound / maxTotal) * 120);
                const isToday = item.date === trends[trends.length - 1]?.date;

                return (
                  <div
                    key={item.date}
                    className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
                  >
                    <div className="text-[10px] font-bold text-slate-400 group-hover:text-slate-700 transition">
                      {item.total}
                    </div>

                    <div className="w-full max-w-[28px] flex flex-col items-center gap-0.5 justify-end">
                      {item.outbound > 0 && (
                        <div
                          style={{ height: `${Math.max(outboundHeight, 6)}px` }}
                          className="w-full rounded-t-sm bg-emerald-500 hover:bg-emerald-400 transition"
                          title={`Outbound: ${item.outbound}`}
                        />
                      )}
                      {item.inbound > 0 && (
                        <div
                          style={{ height: `${Math.max(inboundHeight, 6)}px` }}
                          className="w-full rounded-b-sm bg-blue-500 hover:bg-blue-400 transition"
                          title={`Inbound: ${item.inbound}`}
                        />
                      )}
                      {item.total === 0 && (
                        <div className="w-full h-1 rounded-sm bg-slate-200" />
                      )}
                    </div>

                    <span
                      className={`text-[10px] font-semibold truncate ${
                        isToday ? 'text-emerald-600 font-extrabold' : 'text-slate-500'
                      }`}
                    >
                      {isToday ? 'Today' : item.label.split(',')[0]}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100">
              <span>7-Day Inbound Volume: {trends.reduce((acc, t) => acc + t.inbound, 0)} msgs</span>
              <span>7-Day Outbound Volume: {trends.reduce((acc, t) => acc + t.outbound, 0)} msgs</span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Team Handling & Agent Workload */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              <h3 className="font-bold text-sm text-slate-900">Team Queue Distribution</h3>
            </div>
            <Link href="/team" className="text-xs font-bold text-emerald-600 hover:text-emerald-700">
              View Team
            </Link>
          </div>

          <div className="mt-4 space-y-3">
            {teamDistribution.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No active team agents found.
              </div>
            ) : (
              teamDistribution.map((agent) => (
                <div
                  key={agent.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0">
                      {agent.name.charAt(0)}
                    </div>
                    <div className="truncate">
                      <div className="text-xs font-bold text-slate-900 truncate">{agent.name}</div>
                      <div className="text-[10px] text-slate-500 capitalize truncate">
                        Role: {agent.role.replace('_', ' ')}
                        {agent.manager_name ? ` · Mgr: ${agent.manager_name}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-xs font-black text-slate-900">
                      {agent.open_chats} <span className="text-[10px] font-normal text-slate-500">active</span>
                    </div>
                    <div className="text-[10px] text-emerald-600 font-semibold">
                      {agent.messages_sent_today} sent today
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Resolved Today Badge */}
        <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-bold text-emerald-900">Resolved Today</span>
          </div>
          <span className="text-xs font-black text-emerald-700">{resolvedToday} Conversations</span>
        </div>
      </div>
    </div>
  );
}
