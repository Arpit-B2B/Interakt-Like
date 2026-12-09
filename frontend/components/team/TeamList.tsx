'use client';

import React, { useState, useEffect } from 'react';
import { User, Team, Role, PermissionItem } from '@/lib/types';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import {
  isAdminUser,
  isScopedDepartmentUser,
  isManagerUser,
  canUserManageCampaignAccess,
  isManagerExemptRole,
  buildManagerViewFilterOptions,
} from '@/lib/department';
import ModalPortal from '@/components/ui/ModalPortal';
import ImportUsersModal from '@/components/team/ImportUsersModal';
import {
  UserPlus,
  Upload,
  Shield,
  UserCheck,
  Mail,
  Phone,
  Calendar,
  Users,
  Building2,
  Crown,
  Search,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  FolderTree,
  ChevronRight,
  ShieldCheck,
  Lock,
  Info,
  Megaphone,
} from 'lucide-react';

interface Props {
  members: User[];
  onRefresh: () => void;
}

export default function TeamList({ members, onRefresh }: Props) {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const isScoped = isScopedDepartmentUser(user);
  const isManager = isManagerUser(user);
  const canManageGlobal =
    isAdmin ||
    (!isScoped &&
      (user?.permissions?.includes('manage_team') ||
        user?.permissions?.includes('manage_roles')));
  const canManage = canManageGlobal || isManager;
  const canToggleCampaignAccess = canUserManageCampaignAccess(user);
  const canBulkImportUsers = user?.role === 'System Admin';

  const [activeTab, setActiveTab] = useState<'members' | 'departments'>('members');
  const [teams, setTeams] = useState<Team[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<PermissionItem[]>([]);
  const [isLoadingTeams, setIsLoadingTeams] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [managerViewFilter, setManagerViewFilter] = useState<string>('all');

  // Add Member Modal State
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberTeamId, setMemberTeamId] = useState<string>('');
  const [memberManagerId, setMemberManagerId] = useState<string>('');
  const [memberCanSendCampaigns, setMemberCanSendCampaigns] = useState(true);
  const [isSubmittingMember, setIsSubmittingMember] = useState(false);

  // Role selection & custom creation mode
  const [roleMode, setRoleMode] = useState<'existing' | 'new'>('existing');
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDisplayName, setNewRoleDisplayName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');

  // Edit Member Modal State
  const [showEditMemberModal, setShowEditMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState<User | null>(null);
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberEmail, setEditMemberEmail] = useState('');
  const [editMemberPhone, setEditMemberPhone] = useState('');
  const [editMemberRoleId, setEditMemberRoleId] = useState<number | null>(null);
  const [editMemberTeamId, setEditMemberTeamId] = useState<string>('');
  const [editMemberManagerId, setEditMemberManagerId] = useState<string>('');
  const [editMemberStatus, setEditMemberStatus] = useState<'active' | 'inactive'>('active');
  const [editMemberCanSendCampaigns, setEditMemberCanSendCampaigns] = useState(true);
  const [isSubmittingEditMember, setIsSubmittingEditMember] = useState(false);
  const [togglingCampaignId, setTogglingCampaignId] = useState<number | null>(null);

  // Create/Edit Team Modal State
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [teamName, setTeamName] = useState('');
  const [teamDescription, setTeamDescription] = useState('');
  const [teamLeaderId, setTeamLeaderId] = useState<string>('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [isSubmittingTeam, setIsSubmittingTeam] = useState(false);

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchTeams();
    if (canManage) {
      fetchRolesAndPerms();
    }
  }, [canManage]);

  const fetchTeams = async () => {
    setIsLoadingTeams(true);
    try {
      const res = await api.get('/teams');
      setTeams(res.data || res || []);
    } catch (err: any) {
      console.error('Failed to load teams:', err);
    } finally {
      setIsLoadingTeams(false);
    }
  };

  const fetchRolesAndPerms = async () => {
    try {
      const [rolesRes, permsRes] = await Promise.all([
        api.get('/roles'),
        api.get('/permissions'),
      ]);
      const fetchedRoles: Role[] = Array.isArray(rolesRes) ? rolesRes : rolesRes.data || [];
      const fetchedPerms: PermissionItem[] = Array.isArray(permsRes) ? permsRes : permsRes.data || [];
      setRoles(fetchedRoles);
      setAvailablePermissions(fetchedPerms);

      if (fetchedRoles.length > 0 && !selectedRoleId) {
        setSelectedRoleId(fetchedRoles[0].id);
        setSelectedPermissions(fetchedRoles[0].permissions || []);
      }
    } catch (err: any) {
      console.error('Failed to load roles and permissions in TeamList:', err);
    }
  };

  const getManagerSortRank = (roleName: string) => {
    const r = (roleName || '').trim().toLowerCase();
    if (r === 'operations head') return 0;
    if (r.includes('lm') || r.includes('line manager') || r.includes('manager') || r.includes('leader')) return 1;
    if (r === 'system admin') return 2;
    return 3;
  };

  const getEligibleManagers = (excludeUserId?: number) => {
    return members
      .filter((m) => m.status !== 'inactive' && m.id !== excludeUserId)
      .sort((a, b) => {
        const rankDiff = getManagerSortRank(a.role) - getManagerSortRank(b.role);
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      });
  };

  const renderManagerSelector = ({
    roleName,
    value,
    onChange,
    excludeUserId,
    label = 'Reporting Manager',
  }: {
    roleName: string;
    value: string;
    onChange: (nextVal: string) => void;
    excludeUserId?: number;
    label?: string;
  }) => {
    const isExempt = isManagerExemptRole(roleName);
    const eligibleManagers = getEligibleManagers(excludeUserId);
    const isRequired = !isExempt && eligibleManagers.length > 0;

    return (
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          {label} {isRequired && <span className="text-rose-500">*</span>}
        </label>
        {isExempt ? (
          <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-500 font-medium flex items-center justify-between gap-2">
            <span>No Manager Required (Top-Level Role)</span>
            <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </div>
        ) : (
          <select
            value={value}
            required={isRequired}
            onChange={(e) => onChange(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
          >
            <option value="">
              {eligibleManagers.length > 0
                ? 'Select Reporting Manager...'
                : 'No active managers available'}
            </option>
            {eligibleManagers.map((mgr) => (
              <option key={mgr.id} value={String(mgr.id)}>
                {mgr.name} ({mgr.role})
              </option>
            ))}
          </select>
        )}
        <p className="text-[10px] text-slate-400 mt-1">
          {isExempt
            ? 'System Admin and Operations Head operate without a reporting manager.'
            : 'Choose the manager this team member reports to.'}
        </p>
      </div>
    );
  };

  const handleSelectRole = (roleId: number) => {
    setSelectedRoleId(roleId);
    const r = roles.find((item) => item.id === roleId);
    if (r) {
      setSelectedPermissions(r.permissions || []);
      if (isManagerExemptRole(r.name)) {
        setMemberManagerId('');
      }
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingMember(true);
    setNotice(null);
    try {
      let payload: any = {
        name: memberName,
        email: memberEmail,
        password: memberPassword,
        phone: memberPhone || null,
        team_id: memberTeamId ? parseInt(memberTeamId) : null,
      };
      if (canToggleCampaignAccess) {
        payload.can_send_campaigns = memberCanSendCampaigns;
      }

      let resolvedRoleName = '';
      if (roleMode === 'new') {
        if (!newRoleName.trim()) {
          setNotice({ type: 'error', text: 'Please enter a name for the new role.' });
          setIsSubmittingMember(false);
          return;
        }
        resolvedRoleName = newRoleName.trim();
        payload.new_role = {
          name: resolvedRoleName,
          display_name: newRoleDisplayName.trim() || resolvedRoleName,
          description: newRoleDescription.trim() || null,
          permissions: selectedPermissions,
        };
      } else {
        const targetRole = roles.find((r) => r.id === selectedRoleId);
        if (!targetRole) {
          setNotice({ type: 'error', text: 'Please select a valid role.' });
          setIsSubmittingMember(false);
          return;
        }
        resolvedRoleName = targetRole.name;
        payload.role_id = targetRole.id;
        payload.role = targetRole.name;
        payload.permissions = selectedPermissions;
      }

      const requiresManager = !isManagerExemptRole(resolvedRoleName);
      if (requiresManager && getEligibleManagers().length > 0 && !memberManagerId) {
        setNotice({ type: 'error', text: 'Please select a reporting manager for this role.' });
        setIsSubmittingMember(false);
        return;
      }
      payload.manager_id = requiresManager && memberManagerId ? parseInt(memberManagerId, 10) : null;

      const res = await api.post('/team', payload);

      setMemberName('');
      setMemberEmail('');
      setMemberPassword('');
      setMemberPhone('');
      setMemberTeamId('');
      setMemberManagerId('');
      setMemberCanSendCampaigns(true);
      setNewRoleName('');
      setNewRoleDisplayName('');
      setNewRoleDescription('');
      setShowMemberModal(false);
      setNotice({
        type: 'success',
        text: `Team member ${memberName} created successfully with role ${res.user?.role || payload.role || newRoleName}.`,
      });
      onRefresh();
      fetchTeams();
      fetchRolesAndPerms();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to add team member.' });
    } finally {
      setIsSubmittingMember(false);
    }
  };

  const openEditMemberModal = (m: User) => {
    setEditingMember(m);
    setEditMemberName(m.name);
    setEditMemberEmail(m.email);
    setEditMemberPhone(m.phone || '');
    setEditMemberStatus(m.status || 'active');
    setEditMemberTeamId(m.team_id ? String(m.team_id) : '');
    setEditMemberManagerId(!isManagerExemptRole(m.role) && m.manager_id ? String(m.manager_id) : '');
    setEditMemberCanSendCampaigns(m.role === 'System Admin' ? true : m.can_send_campaigns !== false);

    let rId: number | null = m.role_id || null;
    if (!rId && m.role) {
      const match = roles.find((r) => r.name.toLowerCase() === m.role.toLowerCase());
      if (match) rId = match.id;
    }
    if (!rId && roles.length > 0) {
      rId = roles[0].id;
    }
    setEditMemberRoleId(rId);
    setShowEditMemberModal(true);
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setIsSubmittingEditMember(true);
    setNotice(null);
    try {
      const targetRole = roles.find((r) => r.id === editMemberRoleId);
      const effectiveRoleName = targetRole?.name || editingMember.role;
      const requiresManager = !isManagerExemptRole(effectiveRoleName);
      if (requiresManager && getEligibleManagers(editingMember.id).length > 0 && !editMemberManagerId) {
        setNotice({ type: 'error', text: 'Please select a reporting manager for this role.' });
        setIsSubmittingEditMember(false);
        return;
      }
      const payload: any = {
        name: editMemberName,
        phone: editMemberPhone || null,
        role_id: editMemberRoleId,
        role: targetRole?.name,
        team_id: editMemberTeamId ? parseInt(editMemberTeamId) : null,
        manager_id: requiresManager && editMemberManagerId ? parseInt(editMemberManagerId, 10) : null,
        status: editMemberStatus,
      };
      if (canToggleCampaignAccess) {
        payload.can_send_campaigns =
          targetRole?.name === 'System Admin' ? true : editMemberCanSendCampaigns;
      }

      await api.put(`/team/${editingMember.id}`, payload);

      setShowEditMemberModal(false);
      setNotice({
        type: 'success',
        text: `Team member "${editMemberName}" updated successfully.`,
      });
      onRefresh();
      fetchTeams();
      fetchRolesAndPerms();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to update team member.' });
    } finally {
      setIsSubmittingEditMember(false);
    }
  };

  const handleToggleCampaignAccess = async (member: User) => {
    if (!canToggleCampaignAccess || member.role === 'System Admin') return;
    const nextEnabled = member.can_send_campaigns === false;
    setTogglingCampaignId(member.id);
    setNotice(null);
    try {
      await api.put(`/team/${member.id}`, { can_send_campaigns: nextEnabled });
      setNotice({
        type: 'success',
        text: `Campaign & Contact Group access ${nextEnabled ? 'enabled' : 'disabled'} for "${member.name}".`,
      });
      onRefresh();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to update campaign access.' });
    } finally {
      setTogglingCampaignId(null);
    }
  };

  const handleDeleteMember = async (memberId: number, name: string) => {
    if (!confirm(`Are you sure you want to remove team member "${name}"? This action cannot be undone.`)) {
      return;
    }
    try {
      await api.delete(`/team/${memberId}`);
      setNotice({ type: 'success', text: `Team member "${name}" has been removed.` });
      onRefresh();
      fetchTeams();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to remove team member.' });
    }
  };

  const openCreateTeamModal = () => {
    setEditingTeam(null);
    setTeamName('');
    setTeamDescription('');
    setTeamLeaderId('');
    setSelectedMemberIds([]);
    setShowTeamModal(true);
  };

  const openEditTeamModal = (team: Team) => {
    setEditingTeam(team);
    setTeamName(team.name);
    setTeamDescription(team.description || '');
    setTeamLeaderId(team.leader_id ? String(team.leader_id) : '');
    setSelectedMemberIds(team.members ? team.members.map((m) => m.id) : []);
    setShowTeamModal(true);
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingTeam(true);
    setNotice(null);
    try {
      const payload = {
        name: teamName,
        description: teamDescription || null,
        leader_id: teamLeaderId ? parseInt(teamLeaderId) : null,
        member_ids: selectedMemberIds,
      };

      if (editingTeam) {
        await api.put(`/teams/${editingTeam.id}`, payload);
        setNotice({ type: 'success', text: `Team ${teamName} updated successfully.` });
      } else {
        await api.post('/teams', payload);
        setNotice({ type: 'success', text: `Team ${teamName} created successfully.` });
      }

      setShowTeamModal(false);
      fetchTeams();
      onRefresh();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to save team.' });
    } finally {
      setIsSubmittingTeam(false);
    }
  };

  const handleDeleteTeam = async (teamId: number, name: string) => {
    if (!confirm(`Are you sure you want to delete team "${name}"? Members will be unassigned.`)) {
      return;
    }
    try {
      await api.delete(`/teams/${teamId}`);
      setNotice({ type: 'success', text: `Team "${name}" deleted.` });
      fetchTeams();
      onRefresh();
    } catch (err: any) {
      setNotice({ type: 'error', text: err.message || 'Failed to delete team.' });
    }
  };

  const handleRemoveMemberFromTeam = async (teamId: number, memberId: number) => {
    try {
      await api.delete(`/teams/${teamId}/members/${memberId}`);
      fetchTeams();
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to remove member from team');
    }
  };

  const toggleMemberSelection = (id: number) => {
    if (selectedMemberIds.includes(id)) {
      setSelectedMemberIds(selectedMemberIds.filter((mId) => mId !== id));
    } else {
      setSelectedMemberIds([...selectedMemberIds, id]);
    }
  };

  // Filter members by Manager View + Search term
  const managerFilterOptions = buildManagerViewFilterOptions(members).filter((o) =>
    o.value.startsWith('manager:')
  );

  const getManagerSubtreeIds = (rootMgrId: number): Set<number> => {
    const result = new Set<number>([rootMgrId]);
    const queue = [rootMgrId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const member of members) {
        if (member.manager_id === current && !result.has(member.id)) {
          result.add(member.id);
          queue.push(member.id);
        }
      }
    }
    return result;
  };

  const selectedManagerSubtree = managerViewFilter.startsWith('manager:')
    ? getManagerSubtreeIds(Number(managerViewFilter.split(':')[1]))
    : null;

  const filteredMembers = members.filter((m) => {
    if (selectedManagerSubtree && !selectedManagerSubtree.has(m.id)) {
      return false;
    }
    const q = searchTerm.toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      (m.team?.name && m.team.name.toLowerCase().includes(q)) ||
      (m.manager?.name && m.manager.name.toLowerCase().includes(q))
    );
  });

  // Group visible members strictly Admin-wise and Manager-wise
  const adminLeadershipMembers = canManageGlobal
    ? filteredMembers.filter((m) => isManagerExemptRole(m.role))
    : [];

  const managedMemberPool = canManageGlobal
    ? filteredMembers.filter((m) => !isManagerExemptRole(m.role))
    : filteredMembers;

  const managerGroupsMap = new Map<
    number,
    { manager: { id: number; name: string; role?: string; teamName?: string | null }; list: User[] }
  >();
  const unassignedManagerMembers: User[] = [];

  for (const m of managedMemberPool) {
    // Non-global manager shouldn't show their own manager row as "another manager's report"; show self in header
    if (!canManageGlobal && m.id === user?.id) {
      continue;
    }
    if (m.manager_id) {
      const existingGroup = managerGroupsMap.get(m.manager_id);
      if (existingGroup) {
        existingGroup.list.push(m);
      } else {
        const mgrFull = members.find((u) => u.id === m.manager_id);
        managerGroupsMap.set(m.manager_id, {
          manager: {
            id: m.manager_id,
            name: mgrFull?.name || m.manager?.name || `Manager #${m.manager_id}`,
            role: mgrFull?.role || m.manager?.role,
            teamName: mgrFull?.team?.name || null,
          },
          list: [m],
        });
      }
    } else {
      unassignedManagerMembers.push(m);
    }
  }

  if (!canManageGlobal && isManager && user?.id && !managerGroupsMap.has(user.id)) {
    managerGroupsMap.set(user.id, {
      manager: {
        id: user.id,
        name: user.name,
        role: user.role,
        teamName: user.team?.name || null,
      },
      list: [],
    });
  }

  const managerGroups = Array.from(managerGroupsMap.values()).sort((a, b) =>
    a.manager.name.localeCompare(b.manager.name)
  );

  const renderMemberRow = (m: User) => {
    const isLeader = m.led_teams && m.led_teams.length > 0;

    return (
      <div
        key={m.id}
        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-slate-800 text-white font-bold flex items-center justify-center text-xs border border-slate-700 shrink-0">
            {m.name.charAt(0)}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 text-xs truncate">{m.name}</div>

            <div className="text-[11px] text-slate-500 flex items-center gap-3 mt-1 flex-wrap">
              <span className="flex items-center gap-1">
                <Mail className="w-3 h-3 text-slate-400" />
                <span>{m.email}</span>
              </span>
              {m.phone && (
                <span className="flex items-center gap-1 font-mono">
                  <Phone className="w-3 h-3 text-slate-400" />
                  <span>{m.phone}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize ${
                  m.role.toLowerCase().includes('admin')
                    ? 'bg-purple-100 text-purple-800 border-purple-200'
                    : m.role.toLowerCase().includes('operations')
                    ? 'bg-indigo-100 text-indigo-800 border-indigo-200'
                    : m.role.toLowerCase().includes('lm') || m.role.toLowerCase().includes('manager')
                    ? 'bg-blue-100 text-blue-800 border-blue-200'
                    : m.role.toLowerCase().includes('sales')
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : m.role.toLowerCase().includes('purchase')
                    ? 'bg-teal-100 text-teal-800 border-teal-200'
                    : 'bg-slate-100 text-slate-800 border-slate-200'
                }`}
              >
                Role: {m.role.replace('_', ' ')}
              </span>

              {isLeader && (
                <span
                  title={`Leads: ${m.led_teams!.map((t) => t.name).join(', ')}`}
                  className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200"
                >
                  <Crown className="w-3 h-3 text-amber-600" />
                  <span>Team Leader</span>
                </span>
              )}

              {m.team ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  <Building2 className="w-3 h-3 text-slate-500" />
                  <span>Dept: {m.team.name}</span>
                </span>
              ) : (
                <span className="text-[10px] text-slate-400 font-medium italic">
                  No Department
                </span>
              )}

              {!isManagerExemptRole(m.role) &&
                (m.manager ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                    <UserCheck className="w-3 h-3 text-sky-600" />
                    <span>Manager: {m.manager.name}</span>
                  </span>
                ) : (
                  <span className="text-[10px] text-amber-600 font-medium italic">
                    No Manager Assigned
                  </span>
                ))}
            </div>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 self-end sm:self-center">
          {(() => {
            const roleAllowsCampaigns =
              m.role === 'System Admin' || Boolean(m.permissions?.includes('manage_campaigns'));
            const userToggleOn =
              m.can_send_campaigns !== false && (m.can_send_campaigns as any) !== 0;

            if (canToggleCampaignAccess) {
              if (m.role === 'System Admin') {
                return (
                  <span
                    className="px-2.5 py-1 rounded-full text-[10px] font-bold border bg-purple-50 text-purple-700 border-purple-200 inline-flex items-center gap-1"
                    title="System Admin always has Campaigns and Contact Groups enabled"
                  >
                    <Megaphone className="w-3 h-3" />
                    <span>Campaigns: Always On</span>
                  </span>
                );
              }

              const pillClass = !userToggleOn
                ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                : !roleAllowsCampaigns
                  ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100';

              const pillLabel =
                togglingCampaignId === m.id
                  ? 'Updating...'
                  : !userToggleOn
                    ? 'Campaigns: Off'
                    : !roleAllowsCampaigns
                      ? 'Campaigns: Off (Role)'
                      : 'Campaigns: On';

              const pillTitle = !userToggleOn
                ? 'Click to enable user campaign override'
                : !roleAllowsCampaigns
                  ? `Role "${m.role}" does not have Create & Manage Campaigns permission in Settings -> Roles & Permissions. Click to toggle user override.`
                  : 'Click to disable Campaigns and Contact Groups for this user';

              return (
                <button
                  type="button"
                  onClick={() => handleToggleCampaignAccess(m)}
                  disabled={togglingCampaignId === m.id}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60 ${pillClass}`}
                  title={pillTitle}
                >
                  <Megaphone className="w-3 h-3" />
                  <span>{pillLabel}</span>
                </button>
              );
            }

            if (!userToggleOn || !roleAllowsCampaigns) {
              return (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold border bg-rose-50 text-rose-700 border-rose-200 inline-flex items-center gap-1">
                  <Megaphone className="w-3 h-3" />
                  <span>Campaigns: Off</span>
                </span>
              );
            }

            return null;
          })()}

          <span
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
              m.status === 'active'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
          >
            {m.status === 'active' ? 'Active' : 'Inactive'}
          </span>

          {canManage && (canManageGlobal || m.id !== user?.id) && (
            <div className="flex items-center gap-1.5 ml-1">
              <button
                type="button"
                onClick={() => openEditMemberModal(m)}
                className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition border border-slate-200 shadow-sm"
                title="Edit Member Details & Role"
              >
                <Edit2 className="w-3 h-3 text-slate-500" />
                <span>Edit</span>
              </button>

              {m.id !== user?.id && (
                <button
                  type="button"
                  onClick={() => handleDeleteMember(m.id, m.name)}
                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                  title="Remove Member"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {notice && (
        <div
          className={`p-3.5 text-xs font-semibold flex items-center justify-between border-b ${
            notice.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-slate-600">
            &times;
          </button>
        </div>
      )}

      {/* Header with Navigation Tabs */}
      <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h3 className="font-bold text-slate-900 text-sm">
              {canManage ? 'Team & Department Management' : 'Team Directory'}
            </h3>
            {!canManage && (
              <span className="text-[10px] bg-slate-100 text-slate-600 font-semibold px-2 py-0.5 rounded-full">
                Read-Only
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {canManageGlobal
              ? 'Organize Sales, Purchase, and Admin users into structured departments with hierarchical team leaders.'
              : isManager
              ? 'Add and manage team members reporting in your hierarchy.'
              : 'View members in your department. Team structure and roles are managed by Admin.'}
          </p>
        </div>

        {/* Tab Buttons */}
        <div className="flex items-center gap-2">
          {canManageGlobal && (
            <div className="flex items-center p-1 bg-slate-100 rounded-xl text-xs font-bold">
              <button
                onClick={() => setActiveTab('members')}
                className={`py-1.5 px-3 rounded-lg flex items-center gap-1.5 transition ${
                  activeTab === 'members'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-emerald-600" />
                <span>Members</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-slate-200 text-slate-700">
                  {members.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('departments')}
                className={`py-1.5 px-3 rounded-lg flex items-center gap-1.5 transition ${
                  activeTab === 'departments'
                    ? 'bg-white text-emerald-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Teams &amp; Departments</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-slate-200 text-slate-700">
                  {teams.length}
                </span>
              </button>
            </div>
          )}

          {canBulkImportUsers && activeTab === 'members' && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Bulk Import</span>
            </button>
          )}

          {canManage && activeTab === 'members' && (
            <button
              onClick={() => {
                setRoleMode('existing');
                if (!canManageGlobal && user?.id) {
                  setMemberManagerId(String(user.id));
                }
                setShowMemberModal(true);
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Member</span>
            </button>
          )}

          {canManageGlobal && activeTab === 'departments' && (
            <button
              onClick={openCreateTeamModal}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Team</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: Team Members Roster */}
      {activeTab === 'members' && (
        <div>
          {/* Search & Manager View Filter bar */}
          <div className="p-3 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative max-w-sm w-full flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search member by name, email, manager, or team..."
                  className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              {managerFilterOptions.length > 1 && (
                <select
                  value={managerViewFilter}
                  onChange={(e) => setManagerViewFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">All Teams (Admin &amp; Manager View)</option>
                  {managerFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <span className="text-xs text-slate-500 font-medium hidden sm:inline">
              Showing {filteredMembers.length} member{filteredMembers.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="p-4 space-y-4">
            {filteredMembers.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No team members matching your search.
              </div>
            ) : (
              <>
                {/* Admin & Top-Level Leadership Group (Admin View only) */}
                {adminLeadershipMembers.length > 0 && (
                  <div className="rounded-xl border border-purple-200/80 overflow-hidden bg-white">
                    <div className="px-4 py-2.5 bg-purple-50/80 border-b border-purple-200/70 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-purple-700 shrink-0" />
                        <span className="font-bold text-xs text-purple-950">
                          Admin &amp; Top-Level Leadership
                        </span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-purple-800 border border-purple-200">
                        {adminLeadershipMembers.length} member
                        {adminLeadershipMembers.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {adminLeadershipMembers.map((m) => renderMemberRow(m))}
                    </div>
                  </div>
                )}

                {/* Manager-Wise Team Sections */}
                {managerGroups.map(({ manager: mgr, list }) => (
                  <div
                    key={mgr.id}
                    className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                  >
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="font-bold text-xs text-slate-900">
                          {mgr.id === user?.id ? `My Team (${mgr.name})` : `${mgr.name}'s Team`}
                        </span>
                        {mgr.role && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                            {mgr.role}
                          </span>
                        )}
                        {mgr.teamName && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                            {mgr.teamName}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200">
                          {list.length} member{list.length === 1 ? '' : 's'}
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => {
                              setRoleMode('existing');
                              setMemberManagerId(String(mgr.id));
                              setShowMemberModal(true);
                            }}
                            className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Member</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {list.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-slate-400">
                        No team members reporting to {mgr.name} yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {list.map((m) => renderMemberRow(m))}
                      </div>
                    )}
                  </div>
                ))}

                {unassignedManagerMembers.length > 0 && (
                  <div className="rounded-xl border border-amber-200 overflow-hidden bg-white">
                    <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span className="font-bold text-xs text-amber-900">
                          Unassigned Manager
                        </span>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-amber-800 border border-amber-200">
                        {unassignedManagerMembers.length} member
                        {unassignedManagerMembers.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {unassignedManagerMembers.map((m) => renderMemberRow(m))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Teams & Departments */}
      {activeTab === 'departments' && (
        <div className="p-5 space-y-4">
          {/* Explanation Banner */}
          <div className="p-4 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-start gap-3">
            <FolderTree className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Team Mapping & Down-the-Line Hierarchy</div>
              <p className="mt-0.5 text-[11px] text-blue-800">
                Team leaders can view and manage all WhatsApp conversations assigned to their subordinate team members. Agents only have access to their own assigned and shared chats.
              </p>
            </div>
          </div>

          {isLoadingTeams ? (
            <div className="p-8 text-center text-slate-400 text-xs">Loading teams...</div>
          ) : teams.length === 0 ? (
            <div className="p-12 text-center border-2 border-dashed border-slate-200 rounded-2xl">
              <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <h4 className="font-bold text-slate-800 text-sm">No Teams or Departments Created Yet</h4>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Group your workspace members into departments like Sales, VIP Support, or Operations.
              </p>
              {canManage && (
                <button
                  onClick={openCreateTeamModal}
                  className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create First Team</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {teams.map((t) => (
                <div
                  key={t.id}
                  className="p-5 rounded-2xl border border-slate-200 bg-white hover:border-slate-300 transition shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                          <Building2 className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="font-bold text-slate-900 text-sm">{t.name}</h4>
                          <span className="text-[11px] text-slate-500">
                            {t.members_count ?? t.members?.length ?? 0} member
                            {(t.members_count ?? t.members?.length) === 1 ? '' : 's'}
                          </span>
                        </div>
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEditTeamModal(t)}
                            title="Edit Team"
                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteTeam(t.id, t.name)}
                            title="Delete Team"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    {t.description && (
                      <p className="text-xs text-slate-600 mt-3">{t.description}</p>
                    )}

                    {/* Team Leader Banner */}
                    <div className="mt-4 p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1">
                          <Crown className="w-3 h-3 text-amber-600" />
                          <span>Team Leader</span>
                        </span>
                        {t.leader && (
                          <span className="text-[10px] text-amber-700 font-semibold">
                            Full Department Chat Access
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        {t.leader ? (
                          <>
                            <div className="w-6 h-6 rounded-full bg-amber-600 text-white font-bold text-[10px] flex items-center justify-center">
                              {t.leader.name.charAt(0)}
                            </div>
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {t.leader.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              ({t.leader.email})
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400 italic">No leader designated</span>
                        )}
                      </div>
                    </div>

                    {/* Team Members Chips */}
                    <div className="mt-4">
                      <div className="text-[11px] font-bold text-slate-700 mb-2">
                        Subordinate Agents & Members ({t.members?.length || 0}):
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {t.members && t.members.length > 0 ? (
                          t.members.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center gap-1.5 text-xs bg-slate-100 text-slate-800 px-2.5 py-1 rounded-lg"
                            >
                              <span className="w-4 h-4 rounded-full bg-slate-700 text-white font-bold text-[9px] flex items-center justify-center">
                                {m.name.charAt(0)}
                              </span>
                              <span className="font-medium text-[11px]">{m.name}</span>
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMemberFromTeam(t.id, m.id)}
                                  className="text-slate-400 hover:text-rose-600 ml-0.5"
                                  title="Remove from team"
                                >
                                  &times;
                                </button>
                              )}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400 italic">No members assigned.</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {canBulkImportUsers && (
        <ImportUsersModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onSuccess={() => {
            onRefresh();
            fetchTeams();
            fetchRolesAndPerms();
          }}
        />
      )}

      {/* MODAL 1: Add Team Member & Configure Role */}
      {canManage && showMemberModal && (
        <ModalPortal onBackdropClick={() => setShowMemberModal(false)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">Add Team Member & Assign Role</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create a new user account, select or create a role, and review permissions in a single transaction.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMemberModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleAddMember} className="space-y-4">
              {/* Section 1: User Account Details */}
              <div className="space-y-3">
                <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  1. User Account Details
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Suman Gupta"
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Company Email *</label>
                    <input
                      type="email"
                      required
                      placeholder="suman@company.com"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className={`grid grid-cols-1 ${canManageGlobal ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3`}>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      placeholder="+91..."
                      value={memberPhone}
                      onChange={(e) => setMemberPhone(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Temporary Password *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      placeholder="Minimum 8 characters"
                      value={memberPassword}
                      onChange={(e) => setMemberPassword(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none font-mono"
                    />
                  </div>

                  {canManageGlobal && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Department / Team</label>
                      <select
                        value={memberTeamId}
                        onChange={(e) => setMemberTeamId(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
                      >
                        <option value="">No Department</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {canToggleCampaignAccess && (() => {
                  const selectedAddRole = roles.find((r) => r.id === selectedRoleId);
                  const isAddSystemAdmin = roleMode === 'existing' && selectedAddRole?.name === 'System Admin';
                  return (
                    <label className="mt-3 flex items-start gap-2.5 p-3 bg-purple-50/70 border border-purple-200 rounded-xl cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAddSystemAdmin ? true : memberCanSendCampaigns}
                        disabled={isAddSystemAdmin}
                        onChange={(e) => setMemberCanSendCampaigns(e.target.checked)}
                        className="mt-0.5 rounded text-purple-600 focus:ring-purple-500 border-slate-300"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <Megaphone className="w-3.5 h-3.5 text-purple-600" />
                          <span>Allow Campaigns &amp; Contact Groups</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {isAddSystemAdmin
                            ? 'System Admin accounts always retain full Campaigns and Contact Groups access.'
                            : 'When unchecked, Campaigns and Contact Groups tabs and actions are hidden from this user.'}
                        </p>
                      </div>
                    </label>
                  );
                })()}
              </div>

              {/* Section 2: Role Selection or Inline Role Creation */}
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    2. Role Assignment
                  </span>
                  {canManageGlobal && (
                    <div className="flex items-center p-0.5 bg-slate-100 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setRoleMode('existing');
                          if (selectedRoleId) {
                            const r = roles.find((item) => item.id === selectedRoleId);
                            if (r) setSelectedPermissions(r.permissions || []);
                          }
                        }}
                        className={`px-3 py-1 rounded-md font-bold transition ${
                          roleMode === 'existing'
                            ? 'bg-white text-emerald-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Select Existing Role
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRoleMode('new');
                          setSelectedPermissions(['manage_contacts', 'send_templates']);
                        }}
                        className={`px-3 py-1 rounded-md font-bold transition flex items-center gap-1 ${
                          roleMode === 'new'
                            ? 'bg-white text-emerald-700 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Plus className="w-3 h-3 text-emerald-600" />
                        <span>Create New Role</span>
                      </button>
                    </div>
                  )}
                </div>

                {roleMode === 'existing' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Select Role *
                      </label>
                      <select
                        value={selectedRoleId || ''}
                        onChange={(e) => handleSelectRole(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                      >
                        {roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.display_name || r.name} {r.is_system ? '(System Role)' : '(Custom Role)'} - {r.user_count || 0} user(s)
                          </option>
                        ))}
                      </select>
                    </div>

                    {renderManagerSelector({
                      roleName: roles.find((r) => r.id === selectedRoleId)?.name || '',
                      value: memberManagerId,
                      onChange: setMemberManagerId,
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                    <div className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-3">
                      <div className="text-xs font-bold text-emerald-900">Define New Role</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Role Name *
                          </label>
                          <input
                            type="text"
                            required={roleMode === 'new'}
                            placeholder="e.g. Field Executive"
                            value={newRoleName}
                            onChange={(e) => {
                              const nextName = e.target.value;
                              setNewRoleName(nextName);
                              if (isManagerExemptRole(nextName)) {
                                setMemberManagerId('');
                              }
                            }}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Display Title
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Senior Field Executive"
                            value={newRoleDisplayName}
                            onChange={(e) => setNewRoleDisplayName(e.target.value)}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Role Description
                        </label>
                        <input
                          type="text"
                          placeholder="Operational scope for this new role..."
                          value={newRoleDescription}
                          onChange={(e) => setNewRoleDescription(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
                      {renderManagerSelector({
                        roleName: newRoleName,
                        value: memberManagerId,
                        onChange: setMemberManagerId,
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Section 3: Review & Configure Role Permissions (Global Admins only; Managers see role summary) */}
              {canManageGlobal ? (
                <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    3. Review Role Permissions ({selectedPermissions.length} granted)
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPermissions(availablePermissions.map((p) => p.name))
                      }
                      className="text-emerald-600 hover:text-emerald-700 font-semibold"
                    >
                      Grant All
                    </button>
                    <span className="text-slate-300">&bull;</span>
                    <button
                      type="button"
                      onClick={() => {
                        const currentRole = roles.find((r) => r.id === selectedRoleId);
                        if (roleMode === 'existing' && currentRole?.name === 'System Admin') {
                          setSelectedPermissions(['manage_roles']);
                        } else {
                          setSelectedPermissions([]);
                        }
                      }}
                      className="text-slate-500 hover:text-slate-700 font-semibold"
                    >
                      Revoke All
                    </button>
                  </div>
                </div>

                {/* Warning notice when editing permissions for an existing role */}
                {roleMode === 'existing' && selectedRoleId && (
                  <div className="p-3 bg-amber-50 border border-amber-200/90 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      <strong>Notice:</strong> Modifying permissions here applies to{' '}
                      <strong>
                        everyone currently assigned to the &quot;
                        {roles.find((r) => r.id === selectedRoleId)?.name}&quot; role
                      </strong>{' '}
                      (
                      {roles.find((r) => r.id === selectedRoleId)?.user_count || 0} user
                      {(roles.find((r) => r.id === selectedRoleId)?.user_count || 0) === 1
                        ? ''
                        : 's'}
                      ).
                    </div>
                  </div>
                )}

                {/* Permissions Category Checklist */}
                <div className="max-h-52 overflow-y-auto space-y-3 p-1">
                  {Array.from(
                    new Set(availablePermissions.map((p) => p.category || 'General Access'))
                  ).map((category) => {
                    const catPerms = availablePermissions.filter(
                      (p) => (p.category || 'General Access') === category
                    );
                    if (catPerms.length === 0) return null;

                    const currentRole = roles.find((r) => r.id === selectedRoleId);

                    return (
                      <div
                        key={category}
                        className="border border-slate-200 rounded-xl p-2.5 bg-slate-50/60"
                      >
                        <div className="text-[10px] font-bold text-slate-600 uppercase tracking-wider mb-2">
                          {category}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {catPerms.map((p) => {
                            const isChecked = selectedPermissions.includes(p.name);
                            const isLocked =
                              roleMode === 'existing' &&
                              currentRole?.name === 'System Admin' &&
                              p.name === 'manage_roles';

                            return (
                              <label
                                key={p.name}
                                className={`p-2 rounded-lg border flex items-start gap-2 text-xs cursor-pointer transition ${
                                  isChecked
                                    ? 'bg-emerald-50/80 border-emerald-300 text-slate-900 font-medium'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                } ${isLocked ? 'cursor-not-allowed opacity-80' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={isLocked}
                                  onChange={() => {
                                    if (isLocked) return;
                                    if (isChecked) {
                                      setSelectedPermissions(
                                        selectedPermissions.filter((item) => item !== p.name)
                                      );
                                    } else {
                                      setSelectedPermissions([...selectedPermissions, p.name]);
                                    }
                                  }}
                                  className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                                />
                                <div className="truncate">
                                  <div className="text-xs font-semibold flex items-center gap-1">
                                    <span>{p.display_name || p.name}</span>
                                    {isLocked && (
                                      <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                                    )}
                                  </div>
                                  {p.description && (
                                    <div className="text-[10px] text-slate-400 mt-0.5 leading-snug line-clamp-1">
                                      {p.description}
                                    </div>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Selected role includes{' '}
                    <strong>{selectedPermissions.length} permissions</strong> configured by System Admin.
                  </span>
                </div>
              )}

              {/* Form Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingMember}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    {isSubmittingMember ? 'Saving...' : 'Save User & Role Permissions'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODAL 3: Edit Team Member */}
      {canManage && showEditMemberModal && editingMember && (
        <ModalPortal onBackdropClick={() => setShowEditMemberModal(false)}>
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">Edit Team Member</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update role assignment, department, and contact information.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditMemberModal(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveEditMember} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editMemberName}
                  onChange={(e) => setEditMemberName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Company Email</label>
                <input
                  type="email"
                  disabled
                  value={editMemberEmail}
                  className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-500 font-mono cursor-not-allowed"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Email identifier is locked for workspace integrity.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    placeholder="+91..."
                    value={editMemberPhone}
                    onChange={(e) => setEditMemberPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editMemberStatus}
                    onChange={(e: any) => setEditMemberStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assigned Role *
                    </label>
                    <select
                      value={editMemberRoleId || ''}
                      onChange={(e) => {
                        const nextId = Number(e.target.value);
                        setEditMemberRoleId(nextId);
                        const nextRole = roles.find((item) => item.id === nextId);
                        if (isManagerExemptRole(nextRole?.name)) {
                          setEditMemberManagerId('');
                        }
                      }}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                    >
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.display_name || r.name} {r.is_system ? '(System Role)' : '(Custom Role)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {renderManagerSelector({
                    roleName: roles.find((r) => r.id === editMemberRoleId)?.name || editingMember.role,
                    value: editMemberManagerId,
                    onChange: setEditMemberManagerId,
                    excludeUserId: editingMember.id,
                  })}
                </div>

                {editMemberRoleId && (
                  <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">
                      {roles.find((r) => r.id === editMemberRoleId)?.name}:
                    </span>{' '}
                    <span>
                      {roles.find((r) => r.id === editMemberRoleId)?.description || 'No description available'}
                    </span>
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                      <Shield className="w-3 h-3 text-emerald-600" />
                      <span>
                        {roles.find((r) => r.id === editMemberRoleId)?.permissions?.length || 0} permissions included in this role
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {canManageGlobal && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assign to Department / Team
                  </label>
                  <select
                    value={editMemberTeamId}
                    onChange={(e) => setEditMemberTeamId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
                  >
                    <option value="">No Department (Unassigned)</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canToggleCampaignAccess && (() => {
                const selectedEditRole = roles.find((r) => r.id === editMemberRoleId);
                const isEditSystemAdmin = selectedEditRole
                  ? selectedEditRole.name === 'System Admin'
                  : editingMember?.role === 'System Admin';
                return (
                  <label className="flex items-start gap-2.5 p-3 bg-purple-50/70 border border-purple-200 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isEditSystemAdmin ? true : editMemberCanSendCampaigns}
                      disabled={isEditSystemAdmin}
                      onChange={(e) => setEditMemberCanSendCampaigns(e.target.checked)}
                      className="mt-0.5 rounded text-purple-600 focus:ring-purple-500 border-slate-300"
                    />
                    <div>
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Megaphone className="w-3.5 h-3.5 text-purple-600" />
                        <span>Allow Campaigns &amp; Contact Groups</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {isEditSystemAdmin
                          ? 'System Admin accounts always retain full Campaigns and Contact Groups access.'
                          : 'Disable this to hide the Campaigns and Contact Groups tabs and block access for this user.'}
                      </p>
                    </div>
                  </label>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditMemberModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEditMember}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSubmittingEditMember ? 'Saving...' : 'Save Member Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODAL 2: Create / Edit Team */}
      {canManage && showTeamModal && (
        <ModalPortal onBackdropClick={() => setShowTeamModal(false)}>
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto">
            <h3 className="font-bold text-base text-slate-900 mb-1">
              {editingTeam ? 'Edit Department / Team' : 'Create New Department'}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Map subordinates to this department. The team leader will have full visibility over chats down the line.
            </p>

            <form onSubmit={handleSaveTeam} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Team Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Inbound Sales, VIP Escalations"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Responsibilities and chat routing objectives for this team..."
                  value={teamDescription}
                  onChange={(e) => setTeamDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Designate Team Leader
                </label>
                <select
                  value={teamLeaderId}
                  onChange={(e) => setTeamLeaderId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
                >
                  <option value="">No Team Leader (Unassigned)</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} - {m.email}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  The designated leader can monitor and reassign chats handled by any member of this team.
                </p>
              </div>

              {/* Members Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Team Members ({selectedMemberIds.length} selected)
                </label>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50 p-1">
                  {members.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">No members available</div>
                  ) : (
                    members.map((m) => {
                      const isSelected = selectedMemberIds.includes(m.id);
                      return (
                        <label
                          key={m.id}
                          className={`p-2 rounded-lg flex items-center justify-between text-xs cursor-pointer transition ${
                            isSelected ? 'bg-blue-50/70 font-semibold text-blue-900' : 'hover:bg-white text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleMemberSelection(m.id)}
                              className="rounded text-blue-600 focus:ring-blue-500"
                            />
                            <span className="truncate">{m.name}</span>
                            <span className="text-[10px] text-slate-400 truncate">({m.email})</span>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowTeamModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingTeam}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
                >
                  {isSubmittingTeam ? 'Saving...' : editingTeam ? 'Update Team' : 'Create Team'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
