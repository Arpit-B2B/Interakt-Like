'use client';

import React, { useState } from 'react';
import { ContactGroup } from '@/lib/types';
import { formatDateInAppTz } from '@/lib/dateFormat';
import {
  Users,
  Plus,
  Search,
  UserPlus,
  Megaphone,
  Pencil,
  Trash2,
  Calendar,
  Layers,
  Table,
  LayoutGrid,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  groups: ContactGroup[];
  loading: boolean;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  onOpenCreateModal: () => void;
  onOpenEditModal: (group: ContactGroup) => void;
  onOpenManageMembers: (group: ContactGroup) => void;
  onDeleteGroup: (group: ContactGroup) => void;
}

export default function GroupList({
  groups,
  loading,
  searchTerm,
  setSearchTerm,
  onOpenCreateModal,
  onOpenEditModal,
  onOpenManageMembers,
  onDeleteGroup,
}: Props) {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const filteredGroups = groups.filter((g) => {
    const q = searchTerm.toLowerCase();
    return g.name.toLowerCase().includes(q) || (g.description && g.description.toLowerCase().includes(q));
  });

  return (
    <div className="space-y-4">
      {/* Top Search, View Switcher & Actions Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search contact groups by name or description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* View Switcher Toggle */}
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Table className="w-3.5 h-3.5 text-emerald-600" />
              <span>Table View</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
              <span>Card Grid</span>
            </button>
          </div>
        </div>

        <button
          onClick={onOpenCreateModal}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Contact Group</span>
        </button>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-400">
          Loading contact groups...
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Layers className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800 mb-1">No contact groups found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
            Group your contacts into targeted segments (e.g. VIP Customers, Hot Leads, Inactive Users) for broadcast campaigns.
          </p>
          <button
            onClick={onOpenCreateModal}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Create First Group</span>
          </button>
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW (Default) */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Group Name & Info</th>
                  <th className="py-3 px-4">Member Count</th>
                  <th className="py-3 px-4">Sample Contacts</th>
                  <th className="py-3 px-4">Created Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredGroups.map((group) => {
                  const color = group.color || '#10B981';
                  return (
                    <tr key={group.id} className="hover:bg-slate-50/70 transition">
                      {/* Group Name & Description */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold shrink-0 shadow-xs"
                            style={{ backgroundColor: color }}
                          >
                            <Users className="w-4 h-4" />
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => onOpenManageMembers(group)}
                              className="font-bold text-slate-900 text-xs hover:text-emerald-700 transition text-left"
                            >
                              {group.name}
                            </button>
                            <div className="text-[11px] text-slate-500 line-clamp-1 max-w-xs mt-0.5">
                              {group.description || 'No description provided.'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Member Count */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full">
                          <Users className="w-3 h-3 text-slate-400" />
                          <span>
                            {group.member_count || 0} {(group.member_count || 0) === 1 ? 'contact' : 'contacts'}
                          </span>
                        </span>
                      </td>

                      {/* Sample Contacts */}
                      <td className="py-3.5 px-4">
                        {group.sample_members && group.sample_members.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1 max-w-sm">
                            {group.sample_members.slice(0, 3).map((m: any) => (
                              <span
                                key={m.id}
                                className="inline-flex items-center gap-1 text-[10px] bg-slate-50 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-lg font-medium"
                              >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                                {m.name}
                              </span>
                            ))}
                            {(group.member_count || 0) > 3 && (
                              <span className="text-[10px] text-slate-400 font-semibold pl-1">
                                +{(group.member_count || 0) - 3} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">No contacts added yet</span>
                        )}
                      </td>

                      {/* Created Date */}
                      <td className="py-3.5 px-4 text-slate-500 font-medium text-[11px]">
                        {group.created_at ? (
                          <div className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            <span>{formatDateInAppTz(group.created_at)}</span>
                          </div>
                        ) : (
                          '-'
                        )}
                      </td>

                      {/* Action Buttons */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => onOpenManageMembers(group)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center gap-1"
                            title="Manage Members"
                          >
                            <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                            <span>Members</span>
                          </button>

                          <Link
                            href={`/campaigns/new?target_type=groups&target_ids=${group.id}`}
                            className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold transition flex items-center gap-1"
                            title="Send Campaign to this Group"
                          >
                            <Megaphone className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Campaign</span>
                          </Link>

                          <button
                            onClick={() => onOpenEditModal(group)}
                            title="Edit Group"
                            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => onDeleteGroup(group)}
                            title="Delete Group"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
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
          {filteredGroups.map((group) => {
            const color = group.color || '#10B981';
            return (
              <div
                key={group.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs hover:shadow-md transition-shadow p-5 flex flex-col justify-between"
              >
                <div>
                  {/* Top card header */}
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-bold shrink-0 shadow-xs"
                        style={{ backgroundColor: color }}
                      >
                        <Users className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-slate-900 text-sm truncate" title={group.name}>
                          {group.name}
                        </h4>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full mt-0.5">
                          <Users className="w-3 h-3 text-slate-400" />
                          <span>
                            {group.member_count || 0} {(group.member_count || 0) === 1 ? 'contact' : 'contacts'}
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Quick options */}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onOpenEditModal(group)}
                        title="Edit Group"
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteGroup(group)}
                        title="Delete Group"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-500 line-clamp-2 min-h-[2rem] mb-3">
                    {group.description || 'No description provided.'}
                  </p>

                  {/* Sample Members preview */}
                  {group.sample_members && group.sample_members.length > 0 ? (
                    <div className="pt-2 border-t border-slate-100 mb-4">
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                        Sample Contacts
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {group.sample_members.map((m: any) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 text-[11px] bg-slate-50 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-lg font-medium"
                          >
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                            {m.name}
                          </span>
                        ))}
                        {(group.member_count || 0) > group.sample_members.length && (
                          <span className="text-[10px] text-slate-400 self-center pl-1 font-semibold">
                            +{(group.member_count || 0) - group.sample_members.length} more
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100 mb-4">
                      <p className="text-[11px] text-slate-400 italic">No contacts added yet</p>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    onClick={() => onOpenManageMembers(group)}
                    className="flex-1 py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-slate-500" />
                    <span>Manage Members</span>
                  </button>

                  <Link
                    href={`/campaigns/new?target_type=groups&target_ids=${group.id}`}
                    className="py-1.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5"
                  >
                    <Megaphone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Send Campaign</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
