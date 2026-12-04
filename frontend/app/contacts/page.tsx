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
  canUserManageGroups,
  canUserDeleteContacts,
  canUserBulkImportContacts,
} from '@/lib/department';

export default function ContactsPage() {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const canUseCampaigns = canUserManageGroups(user);
  const canDeleteContacts = canUserDeleteContacts(user);
  const canBulkImportContacts = canUserBulkImportContacts(user);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<User[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [optInFilter, setOptInFilter] = useState<'all' | 'opted_in' | 'opted_out' | 'pending'>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const fetchContacts = async () => {
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set('search', searchTerm);
      if (optInFilter !== 'all') params.set('opt_in_status', optInFilter);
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
  }, [searchTerm, optInFilter]);

  useEffect(() => {
    if (!user || isScoped) {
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
  }, [user, isScoped]);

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
        isScoped
          ? 'View and manage contacts you created/added or that have been allotted to you'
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
        isScoped={isScoped}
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
