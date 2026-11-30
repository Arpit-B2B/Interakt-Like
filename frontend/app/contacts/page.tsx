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
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const fetchContacts = async () => {
    try {
      const endpoint = searchTerm ? `/contacts?search=${encodeURIComponent(searchTerm)}` : '/contacts';
      const res = await api.get(endpoint);
      setContacts(res.data || []);
    } catch (err) {
      console.error('Failed to load contacts:', err);
    }
  };

  useEffect(() => {
    fetchContacts();
  }, [searchTerm]);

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