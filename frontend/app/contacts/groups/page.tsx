'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import GroupList from '@/components/contacts/GroupList';
import CreateGroupModal from '@/components/contacts/CreateGroupModal';
import ManageGroupMembersModal from '@/components/contacts/ManageGroupMembersModal';
import CampaignAccessRestricted from '@/components/campaigns/CampaignAccessRestricted';
import { api } from '@/lib/apiClient';
import { ContactGroup } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { canUserManageGroups } from '@/lib/department';

export default function ContactGroupsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const canUseCampaigns = canUserManageGroups(user);

  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [groupToEdit, setGroupToEdit] = useState<ContactGroup | null>(null);
  const [groupForMembers, setGroupForMembers] = useState<ContactGroup | null>(null);

  const fetchGroups = async () => {
    setLoading(true);
    try {
      const endpoint = searchTerm ? `/contacts/groups?search=${encodeURIComponent(searchTerm)}` : '/contacts/groups';
      const res = await api.get(endpoint);
      setGroups(res.groups || []);
    } catch (err) {
      console.error('Failed to load contact groups:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading || !user) return;
    if (!canUseCampaigns) {
      setLoading(false);
      return;
    }
    fetchGroups();
  }, [searchTerm, authLoading, canUseCampaigns]);

  const handleDeleteGroup = async (group: ContactGroup) => {
    if (!confirm(`Are you sure you want to delete the group "${group.name}"? Contacts inside this group will not be deleted.`)) {
      return;
    }

    try {
      await api.delete(`/contacts/groups/${group.id}`);
      fetchGroups();
    } catch (err: any) {
      alert(err.message || 'Failed to delete contact group');
    }
  };

  return (
    <AppLayout
      title="Contact Groups & Segments"
      subtitle="Organize your WhatsApp contacts into audience groups for targeted broadcasts and campaigns"
    >
      {!canUseCampaigns ? (
        <CampaignAccessRestricted featureName="Contact Groups" />
      ) : (
        <>
          <GroupList
            groups={groups}
            loading={loading}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            onOpenCreateModal={() => {
              setGroupToEdit(null);
              setIsCreateOpen(true);
            }}
            onOpenEditModal={(group) => {
              setGroupToEdit(group);
              setIsCreateOpen(true);
            }}
            onOpenManageMembers={(group) => {
              setGroupForMembers(group);
            }}
            onDeleteGroup={handleDeleteGroup}
          />

          {/* Create / Edit Group Modal */}
          <CreateGroupModal
            isOpen={isCreateOpen}
            onClose={() => {
              setIsCreateOpen(false);
              setGroupToEdit(null);
            }}
            onSuccess={fetchGroups}
            groupToEdit={groupToEdit}
          />

          {/* Manage Members Modal */}
          <ManageGroupMembersModal
            isOpen={Boolean(groupForMembers)}
            onClose={() => setGroupForMembers(null)}
            group={groupForMembers}
            onSuccess={fetchGroups}
          />
        </>
      )}
    </AppLayout>
  );
}
