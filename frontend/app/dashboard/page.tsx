'use client';

import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import StatCards from '@/components/dashboard/StatCards';
import QuotaOverviewCard from '@/components/dashboard/QuotaOverviewCard';
import CommunicationActivitySection from '@/components/dashboard/CommunicationActivitySection';
import { StatCardSkeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/apiClient';
import { DashboardStats } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { canUserManageCampaignAccess, canUserSendCampaigns } from '@/lib/department';
import {
  MessageSquare,
  ArrowRight,
  Flame,
  Users,
  Megaphone,
  Table,
  List,
} from 'lucide-react';
import Link from 'next/link';

export default function DashboardPage() {
  const { user } = useAuth();
  const isAdminUser = canUserManageCampaignAccess(user);
  const canUseCampaigns = canUserSendCampaigns(user);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [oppViewMode, setOppViewMode] = useState<'table' | 'list'>('table');

  useEffect(() => {
    api
      .get<DashboardStats>('/dashboard/stats')
      .then((statsRes) => {
        if (statsRes) setStats(statsRes);
      })
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  const opportunitiesList = [
    {
      name: 'Rajesh Mehra',
      company: 'TechCorp Enterprises',
      score: 85,
      snippet: 'Can you make it ₹17,800 if we confirm the purchase order today?',
      status: '🟢 23h 45m left',
    },
    {
      name: 'Priya Sharma',
      company: 'Apex Logistics Ltd',
      score: 70,
      snippet: 'Please provide quotation for barcode scanners (50 sets).',
      status: '🟡 25m left',
    },
    {
      name: 'Amit Patel',
      company: 'Patel Industries',
      score: 60,
      snippet: 'Hi Amit, following up on our quotation for server rack setup.',
      status: '🔴 Window Closed',
    },
  ];

  return (
    <AppLayout
      title="WhatsApp Communication Dashboard"
      subtitle="Real-time WhatsApp messaging metrics, queue distribution, and active customer conversations"
    >
      <div className="space-y-6">
        {/* Real WhatsApp Communication KPI Cards */}
        {loading && !stats ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
        ) : (
          <StatCards stats={stats} />
        )}

        {/* Daily WhatsApp Quota (all users) & Admin Usage Leaderboard */}
        <QuotaOverviewCard
          quota={stats?.quota}
          leaderboard={stats?.quota_leaderboard}
          isAdmin={isAdminUser}
          loading={loading}
        />

        {/* Real Message Volume Activity Table/Chart & Team Queue Distribution */}
        <CommunicationActivitySection
          trends={stats?.activity_trends}
          teamDistribution={stats?.team_distribution}
          resolvedToday={stats?.communication?.resolved_today}
        />

        {/* Secondary Grid: Active Conversations & Quick Shortcuts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Quick Actions & High Intent Leads */}
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-500" />
                <h3 className="font-bold text-sm text-slate-900">Recent High-Intent WhatsApp Conversations</h3>
              </div>

              <div className="flex items-center gap-2">
                {/* View switcher: Table vs List */}
                <div className="inline-flex p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setOppViewMode('table')}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition ${
                      oppViewMode === 'table'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Table className="w-3 h-3 text-emerald-600" />
                    <span>Table</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOppViewMode('list')}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md transition ${
                      oppViewMode === 'list'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <List className="w-3 h-3 text-blue-600" />
                    <span>List</span>
                  </button>
                </div>

                <Link href="/inbox" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
                  <span>Inbox</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {oppViewMode === 'table' ? (
              /* TABLE VIEW (Default) */
              <div className="border border-slate-100 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Lead / Company</th>
                      <th className="py-2.5 px-3">Intent Score</th>
                      <th className="py-2.5 px-3">Recent Message Snippet</th>
                      <th className="py-2.5 px-3">24h Window</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {opportunitiesList.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70 transition">
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          <div>{item.name}</div>
                          <div className="text-[10px] text-slate-400 font-normal">{item.company}</div>
                        </td>

                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-amber-50 text-amber-800 border border-amber-200">
                            <Flame className="w-3 h-3 text-amber-500" />
                            <span>Score {item.score}</span>
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-slate-600 max-w-[240px] truncate">
                          &ldquo;{item.snippet}&rdquo;
                        </td>

                        <td className="py-2.5 px-3 font-semibold text-[11px]">
                          {item.status}
                        </td>

                        <td className="py-2.5 px-3 text-right">
                          <Link
                            href="/inbox"
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-semibold transition border border-emerald-200"
                          >
                            <span>Chat</span>
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              /* LIST VIEW */
              <div className="divide-y divide-slate-100">
                {opportunitiesList.map((item, idx) => (
                  <div key={idx} className="py-3.5 flex items-center justify-between hover:bg-slate-50 transition px-2 rounded-xl">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">{item.name}</span>
                        <span className="text-[11px] text-slate-500">({item.company})</span>
                        <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200">
                          Score {item.score}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate max-w-md">{item.snippet}</p>
                    </div>

                    <div className="text-right space-y-1 shrink-0">
                      <div className="text-[10px] font-bold text-slate-500">{item.status}</div>
                      <Link
                        href="/inbox"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 hover:text-emerald-700"
                      >
                        <span>Open Chat</span>
                        <ArrowRight className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Shortcuts & Health Card */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4 flex flex-col justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900 pb-3 border-b border-slate-100">
                Workflow Jump-starts
              </h3>

              <div className="mt-4 space-y-2.5">
                <Link
                  href="/inbox"
                  className="p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 hover:text-emerald-900 transition border border-slate-200/70 flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-500/10 text-emerald-600 rounded-lg group-hover:bg-emerald-500 group-hover:text-white transition">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">Manage Chats</div>
                      <div className="text-[10px] text-slate-500">Respond within 24h window</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600" />
                </Link>

                <Link
                  href="/contacts"
                  className="p-3 rounded-xl bg-slate-50 hover:bg-blue-50 hover:text-blue-900 transition border border-slate-200/70 flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-blue-500/10 text-blue-600 rounded-lg group-hover:bg-blue-500 group-hover:text-white transition">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">Contacts Directory</div>
                      <div className="text-[10px] text-slate-500">Created & allotted contacts</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
                </Link>

                {canUseCampaigns && (
                  <Link
                    href="/campaigns"
                    className="p-3 rounded-xl bg-slate-50 hover:bg-purple-50 hover:text-purple-900 transition border border-slate-200/70 flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-purple-500/10 text-purple-600 rounded-lg group-hover:bg-purple-500 group-hover:text-white transition">
                        <Megaphone className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900">WhatsApp Campaigns</div>
                        <div className="text-[10px] text-slate-500">Broadcast approved templates</div>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-600" />
                  </Link>
                )}
              </div>
            </div>

            <div className="p-3 bg-slate-900 text-white rounded-xl text-center text-xs">
              <span className="text-slate-400">Meta API:</span>{' '}
              <strong className="text-emerald-400">Cloud Webhook Online</strong>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
