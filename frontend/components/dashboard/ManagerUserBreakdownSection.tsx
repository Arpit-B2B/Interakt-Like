'use client';

import React, { useState } from 'react';
import { DashboardManagerSummary, TeamMemberDistribution } from '@/lib/types';
import {
  UserCheck,
  Users,
  MessageSquare,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Contact,
  Filter,
} from 'lucide-react';

interface Props {
  managerWise?: DashboardManagerSummary[];
  userWise?: TeamMemberDistribution[];
  selectedManagerId: number | null;
  selectedUserId: number | null;
  canFilterByManager: boolean;
  canFilterByUser: boolean;
  onSelectManager: (managerId: number) => void;
  onSelectUser: (userId: number) => void;
  loading?: boolean;
}

export default function ManagerUserBreakdownSection({
  managerWise = [],
  userWise = [],
  selectedManagerId,
  selectedUserId,
  canFilterByManager,
  canFilterByUser,
  onSelectManager,
  onSelectUser,
  loading = false,
}: Props) {
  const [activeTab, setActiveTab] = useState<'both' | 'managers' | 'users'>('both');

  const showManagersPanel = managerWise.length > 0 && activeTab !== 'users';
  const showUsersPanel = activeTab !== 'managers';

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      {/* Header & Split View Toggle */}
      <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
            <UserCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Manager-Wise &amp; User-Wise Performance Breakdown
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Aggregated chats, messages today, and CRM contacts across reporting manager hierarchies and individual users
            </p>
          </div>
        </div>

        <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('both')}
            className={`px-2.5 py-1 rounded-lg transition ${
              activeTab === 'both'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            Both Views
          </button>
          {managerWise.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('managers')}
              className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 ${
                activeTab === 'managers'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Managers ({managerWise.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 ${
              activeTab === 'users'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Users ({userWise.length})</span>
          </button>
        </div>
      </div>

      <div className="p-5 space-y-6">
        {/* Part 1: Manager-Wise Rollup */}
        {showManagersPanel && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  1. Manager-Wise Team Summary
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {managerWise.length} Manager{managerWise.length === 1 ? '' : 's'}
                </span>
              </div>
              {canFilterByManager && (
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Click a manager row to filter the whole dashboard by that manager&apos;s team
                </span>
              )}
            </div>

            <div className="border border-slate-200/80 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[680px]">
                <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 px-3.5">Reporting Manager</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3 text-center">Team Size</th>
                    <th className="py-2.5 px-3 text-center">Open Chats</th>
                    <th className="py-2.5 px-3 text-center">Unread</th>
                    <th className="py-2.5 px-3 text-center">Inbound Today</th>
                    <th className="py-2.5 px-3 text-center">Outbound Today</th>
                    <th className="py-2.5 px-3 text-center">Resolved Today</th>
                    <th className="py-2.5 px-3 text-right">Leads / Customers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {managerWise.map((mgr) => {
                    const isSelected = selectedManagerId === mgr.manager_id && !selectedUserId;
                    return (
                      <tr
                        key={mgr.manager_id}
                        onClick={() => canFilterByManager && onSelectManager(mgr.manager_id)}
                        className={`transition ${
                          canFilterByManager ? 'cursor-pointer hover:bg-blue-50/50' : ''
                        } ${isSelected ? 'bg-blue-50/80' : ''}`}
                      >
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-bold text-[11px] flex items-center justify-center shrink-0">
                              {mgr.name.charAt(0)}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                <span>{mgr.name}</span>
                                {isSelected && (
                                  <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white">
                                    <Filter className="w-2.5 h-2.5" />
                                    Active
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500">{mgr.role}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-[11px] font-semibold text-slate-600">
                            {mgr.department || 'General'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                            {mgr.team_size}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-900">
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="w-3 h-3 text-emerald-600" />
                            {mgr.open_chats}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-amber-700">
                          {mgr.unread_chats}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-blue-700">
                          <span className="inline-flex items-center gap-0.5">
                            <ArrowDownLeft className="w-3 h-3" />
                            {mgr.inbound_today}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-emerald-700">
                          <span className="inline-flex items-center gap-0.5">
                            <ArrowUpRight className="w-3 h-3" />
                            {mgr.outbound_today}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-800">
                          <span className="inline-flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                            {mgr.resolved_today}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            <Contact className="w-3 h-3 text-slate-400" />
                            <span>{mgr.leads}</span>
                            <span className="text-slate-300">/</span>
                            <span className="text-emerald-700">{mgr.customers}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Part 2: User-Wise Breakdown */}
        {showUsersPanel && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  {managerWise.length > 0 ? '2. User-Wise Activity & Contacts' : 'User-Wise Activity & Contacts'}
                </span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {userWise.length} User{userWise.length === 1 ? '' : 's'}
                </span>
              </div>
              {canFilterByUser && (
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Click any user row to focus metrics on that individual user
                </span>
              )}
            </div>

            {loading && userWise.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">Loading user metrics...</div>
            ) : userWise.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                No active users match this filter.
              </div>
            ) : (
              <div className="border border-slate-200/80 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[720px]">
                  <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3.5">User</th>
                      <th className="py-2.5 px-3">Reporting Manager</th>
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3 text-center">Open Chats</th>
                      <th className="py-2.5 px-3 text-center">Unread</th>
                      <th className="py-2.5 px-3 text-center">Inbound Today</th>
                      <th className="py-2.5 px-3 text-center">Sent Today</th>
                      <th className="py-2.5 px-3 text-center">Resolved Today</th>
                      <th className="py-2.5 px-3 text-right">Leads / Customers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {userWise.map((u) => {
                      const isSelected = selectedUserId === u.id;
                      return (
                        <tr
                          key={u.id}
                          onClick={() => canFilterByUser && onSelectUser(u.id)}
                          className={`transition ${
                            canFilterByUser ? 'cursor-pointer hover:bg-emerald-50/50' : ''
                          } ${isSelected ? 'bg-emerald-50/80' : ''}`}
                        >
                          <td className="py-2.5 px-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px] flex items-center justify-center shrink-0">
                                {u.name.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{u.name}</span>
                                  {isSelected && (
                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                      <Filter className="w-2.5 h-2.5" />
                                      Active
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500">{u.role}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {u.manager_name ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                {u.manager_name}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">Top-Level</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {u.department || 'General'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-slate-900">
                            {u.open_chats}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-amber-700">
                            {u.unread_chats ?? 0}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-blue-700">
                            {u.inbound_today ?? 0}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-emerald-700">
                            {u.messages_sent_today}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-slate-800">
                            {u.resolved_today}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-700">
                            <span>{u.leads ?? 0}</span>
                            <span className="text-slate-300 mx-1">/</span>
                            <span className="text-emerald-700">{u.customers ?? 0}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
