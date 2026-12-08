'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TeamList from '@/components/team/TeamList';
import { api } from '@/lib/apiClient';
import { User } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser, isManagerUser } from '@/lib/department';

export default function TeamPage() {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const isManager = isManagerUser(user);
  const isReadOnlyDirectory = isScoped && !isManager;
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
    fetchTeam();
  }, []);

  return (
    <AppLayout
      title={isReadOnlyDirectory ? 'My Team Directory' : 'Team Management'}
      subtitle={
        isReadOnlyDirectory
          ? 'View members in your department (read-only)'
          : isManager
          ? 'Manage members, reporting managers, and roles inside your team'
          : 'Manage Sales, Purchase, and Admin departments, members, roles, and access'
      }
    >
      <TeamList members={members} onRefresh={fetchTeam} />
    </AppLayout>
  );
}
