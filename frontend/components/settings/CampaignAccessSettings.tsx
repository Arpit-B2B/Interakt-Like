'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/apiClient';
import { User } from '@/lib/types';
import { canUserSendCampaigns, canUserManageGroups, canUserManageCampaignAccess } from '@/lib/department';
import { useAuth } from '@/context/AuthContext';
import {
  Megaphone,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Lock,
  Users,
} from 'lucide-react';

interface Props {
  onOpenRolesTab?: () => void;
}

export default function CampaignAccessSettings({ onOpenRolesTab }: Props) {
  const { user: currentUser, refreshProfile } = useAuth();
  const isAdmin = canUserManageCampaignAccess(currentUser);

  const [members, setMembers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadMembers = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/team');
      const users = Array.isArray(res) ? res : res?.users || [];
      setMembers(users);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to load workspace users.' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadMembers();
    } else {
      setIsLoading(false);
    }
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-rose-200 text-xs text-rose-700">
        Only System Admin can manage Campaign &amp; Contact Groups access for users.
      </div>
    );
  }

  const handleToggleUserCampaigns = async (member: User) => {
    if (member.role === 'System Admin') return;

    const currentlyEnabledPerUser =
      member.can_send_campaigns !== false && (member.can_send_campaigns as any) !== 0;
    const nextEnabled = !currentlyEnabledPerUser;
    const roleHasCampaignPerm = Boolean(member.permissions?.includes('manage_campaigns'));

    setUpdatingUserId(member.id);
    setNotice(null);
    try {
      await api.put(`/team/${member.id}`, { can_send_campaigns: nextEnabled });
      await loadMembers();
      await refreshProfile();

      if (nextEnabled && !roleHasCampaignPerm) {
        setNotice({
          type: 'success',
          text: `Per-user campaign override enabled for "${member.name}", but their role "${member.role}" still lacks "Create & Manage Campaigns" in Roles & Permissions — Campaigns & Contact Groups remain hidden until granted on the role.`,
        });
      } else {
        setNotice({
          type: 'success',
          text: nextEnabled
            ? `Campaigns & Contact Groups enabled for "${member.name}".`
            : `Campaigns & Contact Groups disabled for "${member.name}". Both tabs are now hidden from their profile.`,
        });
      }
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to update campaign access.' });
    } finally {
      setUpdatingUserId(null);
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-purple-50 text-purple-600 rounded-xl shrink-0">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              User Campaign &amp; Contact Groups Access
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Enable or disable Campaign &amp; Contact Groups access per user. A non-admin user sees
              Campaigns &amp; Contact Groups only when <strong>both</strong> their individual switch
              is enabled <strong>and</strong> their Role allows Campaigns in{' '}
              <em>Roles &amp; Permissions</em>.
            </p>
          </div>
        </div>

        {onOpenRolesTab && (
          <button
            type="button"
            onClick={onOpenRolesTab}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Open Roles &amp; Permissions</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading workspace users...</div>
        ) : members.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No users found.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {members.map((m) => {
              const isAdminRow = m.role === 'System Admin';
              const userRightOn =
                m.can_send_campaigns !== false && (m.can_send_campaigns as any) !== 0;
              const roleHasCampaigns =
                isAdminRow || Boolean(m.permissions?.includes('manage_campaigns'));
              const roleHasGroups =
                isAdminRow || Boolean(m.permissions?.includes('manage_groups'));
              const effectiveCampaigns = canUserSendCampaigns(m);
              const effectiveGroups = canUserManageGroups(m);

              return (
                <div
                  key={m.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 truncate">{m.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">{m.email}</div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                        Role: {m.role}
                      </span>
                      {m.team?.name && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200 inline-flex items-center gap-1">
                          <Users className="w-2.5 h-2.5" />
                          <span>Dept: {m.team.name}</span>
                        </span>
                      )}
                    </div>
                    {!isAdminRow && !roleHasCampaigns && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-amber-700 font-medium">
                        <ShieldAlert className="w-3 h-3 shrink-0" />
                        <span>
                          Blocked by role &quot;{m.role}&quot; (&quot;Create &amp; Manage Campaigns&quot; permission is off)
                        </span>
                      </div>
                    )}
                    {!isAdminRow && roleHasCampaigns && !roleHasGroups && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-amber-700 font-medium">
                        <ShieldAlert className="w-3 h-3 shrink-0" />
                        <span>
                          Contact Groups blocked by role &quot;{m.role}&quot; (&quot;Manage Contact Groups&quot; is off)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center flex-wrap gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                        effectiveCampaigns
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {effectiveCampaigns
                        ? effectiveGroups
                          ? 'Visible: Campaigns & Groups'
                          : 'Visible: Campaigns Only'
                        : 'Hidden: Campaigns & Groups'}
                    </span>

                    {isAdminRow ? (
                      <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>Always Enabled</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleUserCampaigns(m)}
                        disabled={updatingUserId === m.id}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-60 ${
                          userRightOn
                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-600'
                        }`}
                      >
                        {updatingUserId === m.id
                          ? 'Updating...'
                          : userRightOn
                            ? 'Disable User Access'
                            : 'Enable User Access'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
