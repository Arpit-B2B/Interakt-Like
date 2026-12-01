'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TeamList from '@/components/team/TeamList';
import { api } from '@/lib/apiClient';
import { User } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser } from '@/lib/department';

export default function TeamPage() {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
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
      title={isScoped ? 'My Team Directory' : 'Team Management'}
      subtitle={
        isScoped
          ? 'View members in your department (read-only)'
          : 'Manage Sales, Purchase, and Admin departments, members, roles, and access'
      }
    >
      <TeamList members={members} onRefresh={fetchTeam} />
    </AppLayout>
  );
}
