'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import ConversationList from '@/components/inbox/ConversationList';
import ChatWindow from '@/components/inbox/ChatWindow';
import Customer360Panel from '@/components/inbox/Customer360Panel';
import CreateDealModal from '@/components/inbox/CreateDealModal';
import CreateTaskModal from '@/components/inbox/CreateTaskModal';
import { api } from '@/lib/apiClient';
import { Conversation, Message } from '@/lib/types';

export default function InboxPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [customerData, setCustomerData] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [isDealModalOpen, setIsDealModalOpen] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  const fetchConversations = async () => {
    try {
      let endpoint = '/conversations?';
      if (filter === 'unread') endpoint += 'unread=1&';
      if (filter === 'mine') endpoint += 'assigned_to_me=1&';
      if (filter === 'open') endpoint += 'status=open&';
      if (searchTerm) endpoint += `search=${encodeURIComponent(searchTerm)}&`;

      const res = await api.get(endpoint);
      const list = res.data || [];
      setConversations(list);

      // Select first if none selected
      if (!selectedConv && list.length > 0) {
        handleSelectConversation(list[0]);
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  };

  const handleSelectConversation = async (conv: Conversation) => {
    setSelectedConv(conv);
    try {
      const [showRes, msgRes] = await Promise.all([
        api.get(`/conversations/${conv.id}`),
        api.get(`/conversations/${conv.id}/messages`),
      ]);
      setCustomerData(showRes.customer_360);
      setMessages(msgRes || []);
    } catch (err) {
      console.error('Failed to load conversation details:', err);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, [filter, searchTerm]);

  const handleSendMessage = async (text: string, type: string) => {
    if (!selectedConv) return;
    const res = await api.post(`/conversations/${selectedConv.id}/messages`, {
      message: text,
      message_type: type,
    });
    setMessages((prev) => [...prev, res.data]);
    fetchConversations();
  };

  const handleSendNote = async (text: string) => {
    if (!selectedConv) return;
    const res = await api.post(`/conversations/${selectedConv.id}/notes`, {
      message: text,
    });
    setMessages((prev) => [...prev, res.data]);
  };

  const handleStatusChange = async (status: string) => {
    if (!selectedConv) return;
    await api.put(`/conversations/${selectedConv.id}/status`, { status });
    setSelectedConv({ ...selectedConv, status: status as any });
    fetchConversations();
  };

  const handleCompleteTask = async (taskId: number) => {
    await api.put(`/tasks/${taskId}/status`, { status: 'completed' });
    if (selectedConv) handleSelectConversation(selectedConv);
  };

  return (
    <AppLayout
      title="Shared WhatsApp Inbox"
      subtitle="3-Pane Workspace: Customer List, Active Chat Window, and Customer 360 CRM Panel"
    >
      <div className="h-[calc(100vh-8.5rem)] bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden flex">
        {/* Left Pane: Conversation List */}
        <ConversationList
          conversations={conversations}
          selectedId={selectedConv?.id || null}
          onSelect={handleSelectConversation}
          filter={filter}
          setFilter={setFilter}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
        />

        {/* Center Pane: Chat Stream & WhatsApp 24h Window intelligence */}
        <ChatWindow
          conversation={selectedConv}
          messages={messages}
          onSendMessage={handleSendMessage}
          onSendNote={handleSendNote}
          onStatusChange={handleStatusChange}
          onOpenDealModal={() => setIsDealModalOpen(true)}
          onOpenTaskModal={() => setIsTaskModalOpen(true)}
        />

        {/* Right Pane: Customer 360 CRM Panel */}
        <Customer360Panel
          conversation={selectedConv}
          customerData={customerData}
          onOpenDealModal={() => setIsDealModalOpen(true)}
          onOpenTaskModal={() => setIsTaskModalOpen(true)}
          onCompleteTask={handleCompleteTask}
        />
      </div>

      {/* Direct CRM Action Modals */}
      {selectedConv && (
        <>
          <CreateDealModal
            isOpen={isDealModalOpen}
            onClose={() => setIsDealModalOpen(false)}
            contactId={selectedConv.contact.id}
            contactName={selectedConv.contact.name}
            onSuccess={() => {
              handleSelectConversation(selectedConv);
              fetchConversations();
            }}
          />

          <CreateTaskModal
            isOpen={isTaskModalOpen}
            onClose={() => setIsTaskModalOpen(false)}
            contactId={selectedConv.contact.id}
            contactName={selectedConv.contact.name}
            onSuccess={() => {
              handleSelectConversation(selectedConv);
            }}
          />
        </>
      )}
    </AppLayout>
  );
}