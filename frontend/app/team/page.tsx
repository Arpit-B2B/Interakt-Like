'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TeamList from '@/components/team/TeamList';
import { api } from '@/lib/apiClient';
import { User } from '@/lib/types';

export default function TeamPage() {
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
      title="Team Management"
      subtitle="Manage agents, sales managers, roles, and automated chat assignments"
    >
      <TeamList members={members} onRefresh={fetchTeam} />
    </AppLayout>
  );
}