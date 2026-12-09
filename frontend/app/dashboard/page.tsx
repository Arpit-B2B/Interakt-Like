'use client';

import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import StatCards from '@/components/dashboard/StatCards';
import QuotaOverviewCard from '@/components/dashboard/QuotaOverviewCard';
import ManagerUserBreakdownSection from '@/components/dashboard/ManagerUserBreakdownSection';
import CommunicationActivitySection from '@/components/dashboard/CommunicationActivitySection';
import { StatCardSkeleton } from '@/components/ui/Skeleton';
import { api } from '@/lib/apiClient';
import { DashboardStats } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import {
  canUserManageCampaignAccess,
  canUserSendCampaigns,
  isAdminUser as isWorkspaceAdmin,
  isManagerUser,
} from '@/lib/department';
import {
  MessageSquare,
  ArrowRight,
  Flame,
  Users,
  Megaphone,
  Table,
  List,
  UserCheck,
  User,
  RotateCcw,
} from 'lucide-react';
import Link from 'next/link';

export default function DashboardPage() {
  const { user } = useAuth();
  const isAdminUser = canUserManageCampaignAccess(user);
  const isWorkspaceAdminUser = isWorkspaceAdmin(user);
  const isManager = isManagerUser(user);
  const canUseCampaigns = canUserSendCampaigns(user);

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [oppViewMode, setOppViewMode] = useState<'table' | 'list'>('table');
  const [selectedManagerId, setSelectedManagerId] = useState<number | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedUserId) {
      params.set('user_id', String(selectedUserId));
    } else if (selectedManagerId) {
      params.set('manager_id', String(selectedManagerId));
    }
    const qs = params.toString();
    api
      .get<DashboardStats>(qs ? `/dashboard/stats?${qs}` : '/dashboard/stats')
      .then((statsRes) => {
        if (active && statsRes) setStats(statsRes);
      })
      .catch(() => null)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedManagerId, selectedUserId, user?.id]);

  const filterManagers = stats?.filter_options?.managers || [];
  const allSelectableUsers = stats?.filter_options?.users || [];
  const selectedManagerMeta = selectedManagerId
    ? filterManagers.find((m) => m.id === selectedManagerId) || null
    : null;
  const scopedDropdownUsers = selectedManagerMeta
    ? allSelectableUsers.filter((u) => selectedManagerMeta.member_ids.includes(u.id))
    : allSelectableUsers;

  const canFilterByManager =
    filterManagers.length > 1 || (isWorkspaceAdminUser && filterManagers.length > 0);
  const canFilterByUser = isWorkspaceAdminUser || isManager || allSelectableUsers.length > 1;
  const hasActiveFilter = selectedManagerId !== null || selectedUserId !== null;

  const handleSelectManager = (mgrId: number) => {
    if (selectedManagerId === mgrId && selectedUserId === null) {
      setSelectedManagerId(null);
      return;
    }
    setSelectedManagerId(mgrId);
    setSelectedUserId(null);
  };

  const handleSelectUser = (uid: number) => {
    if (selectedUserId === uid) {
      setSelectedUserId(null);
      return;
    }
    setSelectedUserId(uid);
  };

  const recentConversations = stats?.recent_conversations || [];

  return (
    <AppLayout
      title="WhatsApp Communication Dashboard"
      subtitle="Manager-wise and user-wise messaging metrics, queue distribution, and active customer conversations"
    >
      <div className="space-y-6">
        {/* Manager-Wise & User-Wise Scope Filter Bar */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>{stats?.scope?.active_label || (isWorkspaceAdminUser ? 'Workspace Overview' : user?.name || 'My Overview')}</span>
            </span>
            {stats?.scope && (
              <span className="text-xs text-slate-500 font-medium">
                {stats.scope.visible_user_count} active user{stats.scope.visible_user_count === 1 ? '' : 's'} in scope
              </span>
            )}
          </div>

          {(canFilterByManager || canFilterByUser) && (
            <div className="flex flex-wrap items-center gap-2">
              {canFilterByManager && (
                <div className="flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <select
                    aria-label="Filter dashboard by manager"
                    value={selectedManagerId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedManagerId(val ? Number(val) : null);
                      setSelectedUserId(null);
                    }}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">
                      {isWorkspaceAdminUser ? 'All Managers (Workspace)' : 'All My Team Hierarchy'}
                    </option>
                    {filterManagers.map((m) => (
                      <option key={m.id} value={m.id}>
                        Manager: {m.name} {m.department ? `(${m.department})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canFilterByUser && scopedDropdownUsers.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <select
                    aria-label="Filter dashboard by user"
                    value={selectedUserId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedUserId(val ? Number(val) : null);
                    }}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">
                      {selectedManagerMeta
                        ? `All Users under ${selectedManagerMeta.name}`
                        : 'All Users in Scope'}
                    </option>
                    {scopedDropdownUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        User: {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedManagerId(null);
                    setSelectedUserId(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Real WhatsApp Communication KPI Cards */}
        {loading && !stats ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
        ) : (
          <StatCards stats={stats} />
        )}

        {/* Manager-Wise & User-Wise Breakdown */}
        <ManagerUserBreakdownSection
          managerWise={stats?.manager_wise}
          userWise={stats?.team_distribution}
          selectedManagerId={selectedManagerId}
          selectedUserId={selectedUserId}
          canFilterByManager={canFilterByManager}
          canFilterByUser={canFilterByUser}
          onSelectManager={handleSelectManager}
          onSelectUser={handleSelectUser}
          loading={loading}
        />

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

            {recentConversations.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No conversations found in the selected manager/user scope.
              </div>
            ) : oppViewMode === 'table' ? (
              /* TABLE VIEW (Default) */
              <div className="border border-slate-100 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Customer / Company</th>
                      <th className="py-2.5 px-3">Assigned Owner</th>
                      <th className="py-2.5 px-3">Recent Message</th>
                      <th className="py-2.5 px-3">24h Window</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {recentConversations.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition">
                        <td className="py-2.5 px-3 font-bold text-slate-900">
                          <div>{item.contact_name}</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            {item.contact_company || item.contact_phone}
                          </div>
                        </td>

                        <td className="py-2.5 px-3">
                          <div className="text-xs font-semibold text-slate-800">
                            {item.assigned_user_name || 'Unassigned'}
                          </div>
                          {item.manager_name && (
                            <div className="text-[10px] text-slate-400">
                              Mgr: {item.manager_name}
                            </div>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-slate-600 max-w-[240px] truncate">
                          {item.last_message_snippet ? (
                            <>&ldquo;{item.last_message_snippet}&rdquo;</>
                          ) : (
                            <span className="text-slate-400 italic">No messages yet</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-semibold text-[11px]">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              item.window_status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : item.window_status === 'expiring_soon'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {item.window_label}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right">
                          <Link
                            href={`/inbox?conversation_id=${item.id}`}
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
                {recentConversations.map((item) => (
                  <div key={item.id} className="py-3.5 flex items-center justify-between hover:bg-slate-50 transition px-2 rounded-xl gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-xs text-slate-900">{item.contact_name}</span>
                        <span className="text-[11px] text-slate-500">
                          ({item.contact_company || item.contact_phone})
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                          {item.assigned_user_name || 'Unassigned'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate max-w-md">
                        {item.last_message_snippet || 'No messages yet'}
                      </p>
                    </div>

                    <div className="text-right space-y-1 shrink-0">
                      <div className="text-[10px] font-bold text-slate-500">{item.window_label}</div>
                      <Link
                        href={`/inbox?conversation_id=${item.id}`}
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
