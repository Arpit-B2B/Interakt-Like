'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import ContactList from '@/components/contacts/ContactList';
import CreateContactModal from '@/components/contacts/CreateContactModal';
import ImportContactsModal from '@/components/contacts/ImportContactsModal';
import { api } from '@/lib/apiClient';
import { Contact, User } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import {
  isScopedDepartmentUser,
  isManagerUser,
  canUserManageGroups,
  canUserDeleteContacts,
  canUserBulkImportContacts,
  buildManagerViewFilterOptions,
} from '@/lib/department';

export default function ContactsPage() {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const isManager = isManagerUser(user);
  const canManageTeamContacts = !isScoped || isManager;
  const canUseCampaigns = canUserManageGroups(user);
  const canDeleteContacts = canUserDeleteContacts(user);
  const canBulkImportContacts = canUserBulkImportContacts(user);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<User[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [optInFilter, setOptInFilter] = useState<'all' | 'opted_in' | 'opted_out' | 'pending'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const fetchContacts = async () => {
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set('search', searchTerm);
      if (optInFilter !== 'all') params.set('opt_in_status', optInFilter);
      if (ownerFilter.startsWith('manager:')) {
        params.set('manager_id', ownerFilter.split(':')[1]);
      } else if (ownerFilter.startsWith('member:')) {
        params.set('owner_id', ownerFilter.split(':')[1]);
      }
      const qs = params.toString();
      const endpoint = qs ? `/contacts?${qs}` : '/contacts';
      const res = await api.get(endpoint);
      setContacts(res.data || []);
    } catch (err) {
      console.error('Failed to load contacts:', err);
    }
  };

  useEffect(() => {
    fetchContacts();
  }, [searchTerm, optInFilter, ownerFilter]);

  useEffect(() => {
    if (!user || !canManageTeamContacts) {
      setAssignableUsers([]);
      return;
    }
    api
      .get('/team')
      .then((res) => {
        const users: User[] = Array.isArray(res?.users) ? res.users : Array.isArray(res) ? res : [];
        setAssignableUsers(users.filter((u) => u.status === 'active'));
      })
      .catch(() => {});
  }, [user, canManageTeamContacts]);

  const filterOptions = canManageTeamContacts ? buildManagerViewFilterOptions(assignableUsers) : [];

  const handleAllotContact = async (contactId: number, ownerId: number | null) => {
    try {
      await api.put(`/contacts/${contactId}`, { owner_id: ownerId });
      await fetchContacts();
    } catch (err: any) {
      alert(err.message || 'Failed to allot contact.');
    }
  };

  const handleDeleteContact = async (contactId: number) => {
    await api.delete(`/contacts/${contactId}`);
    await fetchContacts();
  };

  return (
    <AppLayout
      title="Customer CRM Directory"
      subtitle={
        !canManageTeamContacts
          ? 'View and manage contacts you created/added or that have been allotted to you'
          : isManager
          ? 'Manager View: Manage and allot contacts across yourself and your team members'
          : 'Manage all WhatsApp contacts, allot leads to team members, tags, and lead scores'
      }
    >
      <ContactList
        contacts={contacts}
        onOpenCreateModal={() => setIsModalOpen(true)}
        onOpenImportModal={canBulkImportContacts ? () => setIsImportModalOpen(true) : undefined}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        optInFilter={optInFilter}
        setOptInFilter={setOptInFilter}
        ownerFilter={ownerFilter}
        setOwnerFilter={setOwnerFilter}
        filterOptions={filterOptions}
        isScoped={isScoped}
        isManager={isManager}
        canUseCampaigns={canUseCampaigns}
        canDeleteContacts={canDeleteContacts}
        assignableUsers={assignableUsers}
        onAllotContact={handleAllotContact}
        onDeleteContact={canDeleteContacts ? handleDeleteContact : undefined}
      />

      <CreateContactModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchContacts}
        assignableUsers={assignableUsers}
      />

      {canBulkImportContacts && (
        <ImportContactsModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onSuccess={fetchContacts}
          canUseCampaigns={canUseCampaigns}
        />
      )}
    </AppLayout>
  );
}
