'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import ContactList from '@/components/contacts/ContactList';
import CreateContactModal from '@/components/contacts/CreateContactModal';
import ImportContactsModal from '@/components/contacts/ImportContactsModal';
import { api } from '@/lib/apiClient';
import { Contact } from '@/lib/types';

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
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

  return (
    <AppLayout
      title="Customer CRM Directory"
      subtitle="Manage all WhatsApp contacts, company profiles, tags, and lead scores"
    >
      <ContactList
        contacts={contacts}
        onOpenCreateModal={() => setIsModalOpen(true)}
        onOpenImportModal={() => setIsImportModalOpen(true)}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        optInFilter={optInFilter}
        setOptInFilter={setOptInFilter}
      />

      <CreateContactModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchContacts}
      />

      <ImportContactsModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={fetchContacts}
      />
    </AppLayout>
  );
}