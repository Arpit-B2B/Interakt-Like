'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { User, Team } from '@/lib/types';
import { X, UserCheck, Users, Shield, Check, Search, ArrowRight, UserX } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  conversationId: number;
  currentAssignedId?: number | null;
  currentAssignedName?: string | null;
  onAssigned: (assignedUser: any) => void;
}

export default function AssignAgentModal({
  isOpen,
  onClose,
  conversationId,
  currentAssignedId,
  currentAssignedName,
  onAssigned,
}: Props) {
  const [users, setUsers] = useState<User[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<number | null | 'unassign'>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadTeamData();
    }
  }, [isOpen]);

  const loadTeamData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/team');
      setUsers(res.users || []);
      setTeams(res.teams || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load team members');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleAssign = async (userId: number | null) => {
    setSavingId(userId ?? 'unassign');
    setError(null);
    try {
      const res = await api.post(`/conversations/${conversationId}/assign`, {
        assigned_user_id: userId,
      });
      onAssigned(res.assigned_user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to assign conversation');
    } finally {
      setSavingId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = search.toLowerCase();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.team?.name && u.team.name.toLowerCase().includes(q)) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Assign Conversation</h3>
              <p className="text-[11px] text-slate-500">Route to an Agent or Line Manager</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Current Assignment Banner */}
        <div className="px-4 py-2.5 bg-slate-100/70 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-500">Currently Assigned:</span>
          <span className="font-bold text-slate-800">
            {currentAssignedName || 'Unassigned (Admin Queue)'}
          </span>
        </div>

        {/* Search Input */}
        <div className="p-3 border-b border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by agent name, team, or role..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* User / Team List */}
        <div className="p-3 overflow-y-auto space-y-1.5 flex-1">
          {error && (
            <div className="p-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-medium">
              {error}
            </div>
          )}

          {/* Option: Unassign back to Admin Queue */}
          <button
            type="button"
            disabled={savingId !== null}
            onClick={() => handleAssign(null)}
            className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between group ${
              !currentAssignedId
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <UserX className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">Unassigned (Admin / Lead Queue)</div>
                <div className="text-[10px] text-slate-500">Visible to Admins and Line Managers only</div>
              </div>
            </div>
            {!currentAssignedId ? (
              <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                Current
              </span>
            ) : (
              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600" />
            )}
          </button>

          <div className="pt-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1">
            Agents & Line Managers
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">Loading team members...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">No members match your search</div>
          ) : (
            filteredUsers.map((u) => {
              const isAssigned = u.id === currentAssignedId;
              const isManager = u.role === 'manager' || u.role === 'tenant_admin';

              return (
                <button
                  key={u.id}
                  type="button"
                  disabled={savingId !== null}
                  onClick={() => handleAssign(u.id)}
                  className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between group ${
                    isAssigned
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                        isManager
                          ? 'bg-purple-100 text-purple-700 border border-purple-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {u.name.charAt(0)}
                    </div>
                    <div className="truncate">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 truncate">{u.name}</span>
                        {isManager && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 bg-purple-100 text-purple-700 rounded-sm">
                            {u.role === 'tenant_admin' ? 'Admin' : 'Line Manager'}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate flex items-center gap-1">
                        <span>{u.email}</span>
                        {u.team?.name && (
                          <span className="font-semibold text-emerald-600">• {u.team.name}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 ml-2">
                    {isAssigned ? (
                      <span className="p-1 bg-emerald-600 text-white rounded-full inline-flex">
                        <Check className="w-3 h-3" />
                      </span>
                    ) : savingId === u.id ? (
                      <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-slate-600" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
