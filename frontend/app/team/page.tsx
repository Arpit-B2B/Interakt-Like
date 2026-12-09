'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TeamList from '@/components/team/TeamList';
import { api } from '@/lib/apiClient';
import { User } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser, isManagerUser, isAdminUser } from '@/lib/department';

export default function TeamPage() {
  const { user, isLoading } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const isManager = isManagerUser(user);
  const isAdmin = isAdminUser(user);
  const canViewTeam =
    isAdmin || isManager || (!isScoped && Boolean(user?.permissions?.includes('manage_team')));
  const [members, setMembers] = useState<User[]>([]);

  const fetchTeam = async () => {
    try {
      const res = await api.get('/team');
      const users = res.users || res || [];
      setMembers(Array.isArray(users) ? users : []);
    } catch (err) {
      console.error('Failed to load team:', err);
    }
  };

  useEffect(() => {
    if (!isLoading && user && canViewTeam) {
      fetchTeam();
    }
  }, [isLoading, user, canViewTeam]);

  return (
    <AppLayout
      title="Team Management"
      subtitle={
        isManager
          ? 'Manager View: Manage your team members and reporting hierarchy'
          : 'Admin & Manager View: Manage workspace leadership, managers, and teams'
      }
    >
      {!isLoading && user && !canViewTeam ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">Access Restricted</h3>
          <p className="text-xs text-slate-500">
            Team view is available only for Admins and Managers.
          </p>
        </div>
      ) : (
        <TeamList members={members} onRefresh={fetchTeam} />
      )}
    </AppLayout>
  );
}
