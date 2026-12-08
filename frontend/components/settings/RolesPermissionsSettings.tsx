'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import { Role, PermissionItem } from '@/lib/types';
import ModalPortal from '@/components/ui/ModalPortal';
import {
  ShieldCheck,
  Shield,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  CheckCircle2,
  Lock,
  Users,
  Info,
  Sparkles,
  Table,
  Columns,
  Search,
  ChevronDown,
  Pencil,
  Grid,
  Layers,
  X,
} from 'lucide-react';

export default function RolesPermissionsSettings() {
  const { refreshProfile } = useAuth();
  const [roles, setRoles] = useState<Role[]>([]);
  const [availablePermissions, setAvailablePermissions] = useState<PermissionItem[]>([]);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [roleDisplayName, setRoleDisplayName] = useState<string>('');
  const [roleDescription, setRoleDescription] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // View Mode: 'table' (preferred default) vs 'editor' (original split layout)
  const [viewMode, setViewMode] = useState<'table' | 'editor'>('table');
  // Sub-tab inside Table View: 'roles' (roles overview + selected role permissions table) vs 'matrix' (full RBAC matrix across all roles)
  const [tableSubTab, setTableSubTab] = useState<'roles' | 'matrix'>('roles');

  // Search & Filter state for Table View
  const [roleSearchTerm, setRoleSearchTerm] = useState('');
  const [permSearchTerm, setPermSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Create Role Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDisplayName, setNewRoleDisplayName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [newRolePermissions, setNewRolePermissions] = useState<string[]>(['manage_contacts']);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        api.get('/roles'),
        api.get('/permissions'),
      ]);

      const fetchedRoles: Role[] = Array.isArray(rolesRes) ? rolesRes : rolesRes.data || [];
      const fetchedPerms: PermissionItem[] = Array.isArray(permsRes) ? permsRes : permsRes.data || [];

      setRoles(fetchedRoles);
      setAvailablePermissions(fetchedPerms);

      if (fetchedRoles.length > 0) {
        // Default to first role or previous selection
        const target = selectedRole
          ? fetchedRoles.find((r) => r.id === selectedRole.id) || fetchedRoles[0]
          : fetchedRoles[0];
        selectRole(target);
      }
    } catch (err: any) {
      console.error('Failed to load roles and permissions:', err);
      setMessage({ type: 'error', text: err.message || 'Failed to load roles' });
    } finally {
      setIsLoading(false);
    }
  };

  const selectRole = (role: Role) => {
    setSelectedRole(role);
    setSelectedPermissions(role.permissions || []);
    setRoleDisplayName(role.display_name || role.name);
    setRoleDescription(role.description || '');
    setMessage(null);
  };

  const togglePermission = (permName: string) => {
    if (selectedRole?.name === 'System Admin' && permName === 'manage_roles') {
      setMessage({
        type: 'error',
        text: 'The System Admin role must retain the "manage_roles" permission to prevent system lockout.',
      });
      return;
    }

    if (selectedPermissions.includes(permName)) {
      setSelectedPermissions(selectedPermissions.filter((p) => p !== permName));
    } else {
      setSelectedPermissions([...selectedPermissions, permName]);
    }
  };

  const toggleNewRolePermission = (permName: string) => {
    if (newRolePermissions.includes(permName)) {
      setNewRolePermissions(newRolePermissions.filter((p) => p !== permName));
    } else {
      setNewRolePermissions([...newRolePermissions, permName]);
    }
  };

  const handleSaveRole = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedRole) return;

    if (selectedRole.name === 'System Admin' && !selectedPermissions.includes('manage_roles')) {
      setMessage({
        type: 'error',
        text: 'Action blocked: The "System Admin" role must retain the "manage_roles" permission.',
      });
      return;
    }

    setIsSaving(true);
    setMessage(null);

    try {
      await api.put(`/roles/${selectedRole.id}`, {
        display_name: roleDisplayName,
        description: roleDescription,
        permissions: selectedPermissions,
      });

      setMessage({
        type: 'success',
        text: `Role "${selectedRole.name}" updated successfully! Changes take effect immediately for all ${selectedRole.user_count || 0} assigned user(s).`,
      });

      // Update in local state
      setRoles((prev) =>
        prev.map((r) =>
          r.id === selectedRole.id
            ? {
                ...r,
                display_name: roleDisplayName,
                description: roleDescription,
                permissions: selectedPermissions,
              }
            : r
        )
      );

      setSelectedRole((prev) =>
        prev
          ? {
              ...prev,
              display_name: roleDisplayName,
              description: roleDescription,
              permissions: selectedPermissions,
            }
          : null
      );
      await refreshProfile();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update role permissions' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRole = async (roleId: number, roleName: string) => {
    if (
      !confirm(
        `Are you sure you want to delete role "${roleName}"? This action cannot be undone.`
      )
    ) {
      return;
    }

    try {
      await api.delete(`/roles/${roleId}`);
      setMessage({
        type: 'success',
        text: `Role "${roleName}" was deleted successfully.`,
      });
      loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to delete role' });
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;

    setIsCreating(true);
    try {
      await api.post('/roles', {
        name: newRoleName.trim(),
        display_name: newRoleDisplayName.trim() || newRoleName.trim(),
        description: newRoleDescription.trim() || null,
        permissions: newRolePermissions,
      });

      setShowCreateModal(false);
      setNewRoleName('');
      setNewRoleDisplayName('');
      setNewRoleDescription('');
      setNewRolePermissions(['manage_contacts']);
      setMessage({
        type: 'success',
        text: `New role "${newRoleName.trim()}" created successfully!`,
      });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to create new role' });
    } finally {
      setIsCreating(false);
    }
  };

  // Dynamically extract all distinct permission categories from the database
  const categories = Array.from(
    new Set(availablePermissions.map((p) => p.category || 'General Access'))
  );

  // Filter roles for Table View
  const filteredRoles = roles.filter((r) => {
    if (!roleSearchTerm.trim()) return true;
    const q = roleSearchTerm.toLowerCase();
    return (
      r.name.toLowerCase().includes(q) ||
      (r.display_name && r.display_name.toLowerCase().includes(q)) ||
      (r.description && r.description.toLowerCase().includes(q))
    );
  });

  // Filter permissions for Table View
  const filteredPermissions = availablePermissions.filter((p) => {
    if (selectedCategory !== 'all' && (p.category || 'General Access') !== selectedCategory) {
      return false;
    }
    if (permSearchTerm.trim()) {
      const q = permSearchTerm.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        (p.display_name && p.display_name.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
      );
    }
    return true;
  });

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-xs text-slate-400">
        Loading roles and permissions matrix...
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-6">
      {/* Overview Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-white/10 rounded-xl text-emerald-400 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-base">Role-Based Access Control (RBAC)</h3>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
              Permissions are assigned strictly through roles stored in the database. Editing a role
              updates operational access for all assigned users immediately without code changes or redeploys.
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Create New Role</span>
        </button>
      </div>

      {/* Primary View Switcher: Table View (Preferred Default) vs Original Split Editor */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
        <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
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
            onClick={() => setViewMode('editor')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              viewMode === 'editor'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Columns className="w-3.5 h-3.5 text-blue-600" />
            <span>Split Editor View</span>
          </button>
        </div>

        {viewMode === 'table' && (
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTableSubTab('roles')}
              className={`px-3 py-1 rounded-lg transition ${
                tableSubTab === 'roles'
                  ? 'bg-white text-emerald-800 font-bold shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Roles & Permissions Table
            </button>
            <button
              type="button"
              onClick={() => setTableSubTab('matrix')}
              className={`px-3 py-1 rounded-lg transition ${
                tableSubTab === 'matrix'
                  ? 'bg-white text-emerald-800 font-bold shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Full RBAC Matrix ({roles.length} Roles)
            </button>
          </div>
        )}
      </div>

      {/* Alert / Notice Message */}
      {message && (
        <div
          className={`p-4 rounded-xl text-xs flex items-center justify-between border ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* 1. TABLE VIEW (DEFAULT)                                  */}
      {/* ======================================================== */}
      {viewMode === 'table' ? (
        tableSubTab === 'roles' ? (
          <div className="space-y-6">
            {/* Roles Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-3">
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <h4 className="font-bold text-slate-900 text-sm">
                    Roles Overview ({roles.length} Total)
                  </h4>
                </div>

                <div className="relative max-w-xs w-full">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search roles by name or description..."
                    value={roleSearchTerm}
                    onChange={(e) => setRoleSearchTerm(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Role Title & Identifier</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Assigned Users</th>
                      <th className="py-3 px-4">Granted Permissions</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredRoles.map((r) => {
                      const isSelected = selectedRole?.id === r.id;
                      const permsCount = r.permissions?.length || 0;

                      return (
                        <tr
                          key={r.id}
                          onClick={() => selectRole(r)}
                          className={`cursor-pointer transition ${
                            isSelected
                              ? 'bg-emerald-50/70 font-semibold'
                              : 'hover:bg-slate-50/70'
                          }`}
                        >
                          {/* Role Title & Identifier */}
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <Shield className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="font-bold text-slate-900 text-xs">
                                  {r.display_name || r.name}
                                </div>
                                <code className="text-[10px] text-slate-400 font-mono">
                                  {r.name}
                                </code>
                              </div>
                            </div>
                          </td>

                          {/* Type */}
                          <td className="py-3.5 px-4">
                            {r.is_system ? (
                              <span className="text-[10px] font-bold uppercase bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full border border-blue-200">
                                System Role
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                                Custom Role
                              </span>
                            )}
                          </td>

                          {/* Assigned Users */}
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-full">
                              <Users className="w-3.5 h-3.5 text-slate-400" />
                              <span>{r.user_count || 0} user{r.user_count === 1 ? '' : 's'}</span>
                            </span>
                          </td>

                          {/* Granted Permissions Count & Chips */}
                          <td className="py-3.5 px-4">
                            <div className="space-y-1">
                              <div className="text-[11px] font-bold text-emerald-700">
                                {permsCount} of {availablePermissions.length} permissions
                              </div>
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {(r.permissions || []).slice(0, 3).map((p) => (
                                  <span
                                    key={p}
                                    className="text-[9px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded"
                                  >
                                    {p}
                                  </span>
                                ))}
                                {permsCount > 3 && (
                                  <span className="text-[9px] text-slate-400 font-semibold">
                                    +{permsCount - 3} more
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Description */}
                          <td className="py-3.5 px-4 text-slate-500 text-xs max-w-xs">
                            <div className="line-clamp-2">
                              {r.description || 'No description provided.'}
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => selectRole(r)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1 ${
                                  isSelected
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{isSelected ? 'Active' : 'Configure'}</span>
                              </button>

                              {!r.is_system && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRole(r.id, r.name)}
                                  disabled={(r.user_count || 0) > 0}
                                  title={
                                    (r.user_count || 0) > 0
                                      ? 'Cannot delete role with assigned users'
                                      : 'Delete Role'
                                  }
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-30 disabled:cursor-not-allowed"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Selected Role Detailed Permissions Table */}
            {selectedRole && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-4">
                {/* Header for Selected Role Permissions */}
                <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50/50">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-emerald-600" />
                      <h4 className="font-bold text-slate-900 text-base">
                        Permissions for &ldquo;{selectedRole.display_name || selectedRole.name}&rdquo;
                      </h4>
                      {selectedRole.is_system ? (
                        <span className="text-[10px] font-bold uppercase bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                          System Role
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                          Custom Role
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Toggle operational permissions below. All {selectedRole.user_count || 0} user(s) assigned
                      to this role will receive these privileges immediately upon saving.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPermissions(availablePermissions.map((p) => p.name))
                      }
                      className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg border border-emerald-200 transition"
                    >
                      Grant All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedRole.name === 'System Admin') {
                          setSelectedPermissions(['manage_roles']);
                        } else {
                          setSelectedPermissions([]);
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
                    >
                      Revoke All
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSaveRole()}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                    >
                      <Check className="w-4 h-4" />
                      <span>{isSaving ? 'Saving...' : 'Save Role Changes'}</span>
                    </button>
                  </div>
                </div>

                {/* Filters for Permissions Table */}
                <div className="px-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Filter permissions by keyword or capability..."
                      value={permSearchTerm}
                      onChange={(e) => setPermSearchTerm(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>

                  <div className="relative">
                    <select
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value)}
                      className="py-1.5 pl-3 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 appearance-none"
                    >
                      <option value="all">All Categories ({availablePermissions.length})</option>
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat} (
                          {
                            availablePermissions.filter(
                              (p) => (p.category || 'General Access') === cat
                            ).length
                          }
                          )
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
                  </div>
                </div>

                {/* Permissions High-Density Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-2.5 px-4 w-12 text-center">Status</th>
                        <th className="py-2.5 px-4">Permission Name & Code</th>
                        <th className="py-2.5 px-4">Category</th>
                        <th className="py-2.5 px-4">Description</th>
                        <th className="py-2.5 px-4 text-right">Access Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {filteredPermissions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                            No permissions match the selected filter.
                          </td>
                        </tr>
                      ) : (
                        filteredPermissions.map((perm) => {
                          const isGranted = selectedPermissions.includes(perm.name);
                          const isLocked =
                            selectedRole.name === 'System Admin' && perm.name === 'manage_roles';

                          return (
                            <tr
                              key={perm.name}
                              onClick={() => !isLocked && togglePermission(perm.name)}
                              className={`cursor-pointer transition ${
                                isGranted ? 'bg-emerald-50/40 hover:bg-emerald-50/70' : 'hover:bg-slate-50'
                              } ${isLocked ? 'cursor-not-allowed opacity-80' : ''}`}
                            >
                              {/* Status Checkbox */}
                              <td className="py-2.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isGranted}
                                  disabled={isLocked}
                                  onChange={() => togglePermission(perm.name)}
                                  className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                />
                              </td>

                              {/* Permission Name & Code */}
                              <td className="py-2.5 px-4">
                                <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                                  <span>{perm.display_name || perm.name}</span>
                                  {isLocked && <Lock className="w-3 h-3 text-amber-600 shrink-0" />}
                                </div>
                                <code className="text-[10px] text-slate-400 font-mono">
                                  {perm.name}
                                </code>
                              </td>

                              {/* Category */}
                              <td className="py-2.5 px-4">
                                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                  {perm.category || 'General Access'}
                                </span>
                              </td>

                              {/* Description */}
                              <td className="py-2.5 px-4 text-slate-600 text-xs max-w-md">
                                {perm.description || 'Controls access to this feature module.'}
                              </td>

                              {/* Access Action */}
                              <td className="py-2.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => togglePermission(perm.name)}
                                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition ${
                                    isGranted
                                      ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-800'
                                      : 'bg-slate-100 hover:bg-slate-200 text-slate-500'
                                  }`}
                                >
                                  {isGranted ? '✓ Granted' : 'Revoked'}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Footer Save Bar */}
                <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-500 font-medium">
                    {selectedPermissions.length} of {availablePermissions.length} permissions enabled for{' '}
                    <strong>{selectedRole.display_name || selectedRole.name}</strong>
                  </span>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveRole()}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSaving ? 'Saving Changes...' : 'Save Role Permissions'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ======================================================== */
          /* FULL RBAC MATRIX TABLE (Permissions x Roles)            */
          /* ======================================================== */
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-3">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Grid className="w-4 h-4 text-emerald-600" />
                <h4 className="font-bold text-slate-900 text-sm">
                  Full RBAC Permission Matrix Across All Roles
                </h4>
              </div>
              <span className="text-xs text-slate-400">
                Bird&apos;s-eye comparison of all {roles.length} roles and {availablePermissions.length} permissions
              </span>
            </div>

            <div className="overflow-x-auto max-h-[70vh]">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4 bg-slate-100 min-w-[240px]">Permission</th>
                    <th className="py-3 px-3 bg-slate-100 min-w-[120px]">Category</th>
                    {roles.map((r) => (
                      <th key={r.id} className="py-3 px-3 text-center min-w-[110px] bg-slate-50">
                        <div className="font-bold text-slate-900 text-xs truncate max-w-[100px] mx-auto">
                          {r.display_name || r.name}
                        </div>
                        <div className="text-[9px] text-slate-400 font-mono normal-case">
                          {r.is_system ? 'System' : 'Custom'}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {categories.map((category) => {
                    const permsInCat = availablePermissions.filter(
                      (p) => (p.category || 'General Access') === category
                    );
                    if (permsInCat.length === 0) return null;

                    return (
                      <React.Fragment key={category}>
                        <tr className="bg-slate-100/70 font-extrabold text-[11px] text-slate-700">
                          <td colSpan={2 + roles.length} className="py-2 px-4 uppercase tracking-wider">
                            {category} ({permsInCat.length})
                          </td>
                        </tr>
                        {permsInCat.map((p) => (
                          <tr key={p.name} className="hover:bg-slate-50/70 transition">
                            <td className="py-2.5 px-4 font-semibold text-slate-900">
                              <div>{p.display_name || p.name}</div>
                              <code className="text-[9px] text-slate-400 font-mono">{p.name}</code>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="text-[9px] font-bold uppercase bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded">
                                {category}
                              </span>
                            </td>
                            {roles.map((r) => {
                              const hasPerm = (r.permissions || []).includes(p.name);
                              return (
                                <td key={r.id} className="py-2.5 px-3 text-center">
                                  {hasPerm ? (
                                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 font-black text-xs">
                                      ✓
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-slate-300 font-bold text-xs">
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        /* ======================================================== */
        /* 2. ORIGINAL SPLIT EDITOR VIEW (PRESERVED)                */
        /* ======================================================== */
        <div className="grid md:grid-cols-12 gap-6">
          {/* Left Column: Roles List (4 cols) */}
          <div className="md:col-span-4 bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2">
            <div className="text-xs font-bold text-slate-900 px-2 py-1 uppercase tracking-wider text-[11px] text-slate-400 flex items-center justify-between">
              <span>Available Roles ({roles.length})</span>
            </div>

            <div className="space-y-1.5">
              {roles.map((r) => {
                const isSelected = selectedRole?.id === r.id;
                return (
                  <div
                    key={r.id}
                    onClick={() => selectRole(r)}
                    className={`p-3 rounded-xl cursor-pointer transition border ${
                      isSelected
                        ? 'bg-emerald-50/80 border-emerald-500 shadow-sm'
                        : 'border-slate-100 hover:bg-slate-50 hover:border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                        <Shield
                          className={`w-3.5 h-3.5 ${
                            isSelected ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        />
                        <span>{r.display_name || r.name}</span>
                      </div>
                      {r.is_system && (
                        <span className="text-[9px] font-semibold uppercase bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          System
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-2 text-[11px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <Users className="w-3 h-3 text-slate-400" />
                        <span>
                          {r.user_count || 0} user{r.user_count === 1 ? '' : 's'}
                        </span>
                      </span>
                      <span className="text-slate-400">
                        {r.permissions?.length || 0} perm{(r.permissions?.length || 0) === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Selected Role Editor (8 cols) */}
          <div className="md:col-span-8 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-6">
            {selectedRole ? (
              <form onSubmit={handleSaveRole} className="space-y-6">
                {/* Role Header */}
                <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">
                        {selectedRole.display_name || selectedRole.name}
                      </h3>
                      {selectedRole.is_system ? (
                        <span className="text-[10px] font-bold uppercase bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                          System Role
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                          Custom Role
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      System Identifier:{' '}
                      <code className="font-mono text-slate-700 bg-slate-100 px-1 py-0.5 rounded">
                        {selectedRole.name}
                      </code>{' '}
                      &bull; Assigned to <strong>{selectedRole.user_count || 0}</strong> user(s)
                    </p>
                  </div>

                  {!selectedRole.is_system && (
                    <button
                      type="button"
                      onClick={() => handleDeleteRole(selectedRole.id, selectedRole.name)}
                      disabled={(selectedRole.user_count || 0) > 0}
                      title={
                        (selectedRole.user_count || 0) > 0
                          ? 'Cannot delete role while users are assigned to it'
                          : 'Delete Role'
                      }
                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Warning Notice Banner */}
                <div className="p-3 bg-amber-50 border border-amber-200/90 rounded-xl flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong>Notice:</strong> Modifying permissions here takes effect{' '}
                    <strong>immediately for all {selectedRole.user_count || 0} user(s)</strong> assigned
                    to the &quot;{selectedRole.name}&quot; role without requiring them to log out or restart.
                  </div>
                </div>

                {/* Display Name & Description Inputs */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Display Title
                    </label>
                    <input
                      type="text"
                      value={roleDisplayName}
                      onChange={(e) => setRoleDisplayName(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Role Description
                    </label>
                    <input
                      type="text"
                      value={roleDescription}
                      onChange={(e) => setRoleDescription(e.target.value)}
                      placeholder="Brief description of this role's scope..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Permissions Checklist Grouped by Category */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 uppercase tracking-wider text-[11px] text-slate-400">
                      Role Permissions ({selectedPermissions.length} granted)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedPermissions(availablePermissions.map((p) => p.name))
                        }
                        className="text-[11px] text-emerald-600 hover:text-emerald-700 font-semibold"
                      >
                        Grant All
                      </button>
                      <span className="text-slate-300">&bull;</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedRole.name === 'System Admin') {
                            setSelectedPermissions(['manage_roles']);
                          } else {
                            setSelectedPermissions([]);
                          }
                        }}
                        className="text-[11px] text-slate-500 hover:text-slate-700 font-semibold"
                      >
                        Revoke All
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {categories.map((category) => {
                      const permsInCat = availablePermissions.filter(
                        (p) => (p.category || 'General Access') === category
                      );
                      if (permsInCat.length === 0) return null;

                      return (
                        <div
                          key={category}
                          className="border border-slate-200 rounded-xl p-3 bg-slate-50/50 space-y-2"
                        >
                          <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            {category}
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {permsInCat.map((p) => {
                              const isGranted = selectedPermissions.includes(p.name);
                              const isLocked =
                                selectedRole.name === 'System Admin' && p.name === 'manage_roles';

                              return (
                                <label
                                  key={p.name}
                                  className={`p-2.5 rounded-lg border flex items-start gap-2.5 cursor-pointer transition ${
                                    isGranted
                                      ? 'bg-emerald-50/70 border-emerald-300 text-slate-900'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                  } ${isLocked ? 'cursor-not-allowed opacity-80' : ''}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isGranted}
                                    disabled={isLocked}
                                    onChange={() => togglePermission(p.name)}
                                    className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                                  />
                                  <div className="truncate">
                                    <div className="text-xs font-semibold flex items-center gap-1.5">
                                      <span>{p.display_name || p.name}</span>
                                      {isLocked && (
                                        <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                                      )}
                                    </div>
                                    {p.description && (
                                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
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

                {/* Actions */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSaving ? 'Saving Changes...' : 'Save Role Permissions'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="text-center py-12 text-slate-400 text-xs">
                Select a role from the list to view and manage its permissions.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Create New Role */}
      {showCreateModal && (
        <ModalPortal onBackdropClick={() => { if (!isCreating) setShowCreateModal(false); }}>
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-base text-slate-900">Create New Custom Role</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Role Name (Internal Identifier) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Support Specialist"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Display Title
                </label>
                <input
                  type="text"
                  placeholder="e.g. Senior Support Specialist"
                  value={newRoleDisplayName}
                  onChange={(e) => setNewRoleDisplayName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  placeholder="Operational scope for this role..."
                  value={newRoleDescription}
                  onChange={(e) => setNewRoleDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Initial Permissions ({newRolePermissions.length} selected)
                </label>
                <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50 p-1">
                  {availablePermissions.map((p) => {
                    const isChecked = newRolePermissions.includes(p.name);
                    return (
                      <label
                        key={p.name}
                        className={`p-2 rounded-lg flex items-center justify-between text-xs cursor-pointer transition ${
                          isChecked ? 'bg-emerald-50 font-semibold text-emerald-900' : 'hover:bg-white text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleNewRolePermission(p.name)}
                            className="rounded text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>{p.display_name || p.name}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 capitalize">
                          {p.category || 'general'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
                >
                  {isCreating ? 'Creating...' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
