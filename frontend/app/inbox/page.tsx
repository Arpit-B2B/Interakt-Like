'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import ConversationList from '@/components/inbox/ConversationList';
import ChatWindow from '@/components/inbox/ChatWindow';
import Customer360Panel from '@/components/inbox/Customer360Panel';
import { api } from '@/lib/apiClient';
import { Conversation, Message, StarredMessage } from '@/lib/types';

export default function InboxPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [customerData, setCustomerData] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [scrollToMessageId, setScrollToMessageId] = useState<number | null>(null);
  const [starredRefreshTick, setStarredRefreshTick] = useState(0);
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [chatScope, setChatScope] = useState<'personal' | 'team'>('personal');
  const [selectedSubordinate, setSelectedSubordinate] = useState<number | null>(null);
  const [stats, setStats] = useState<{ personal_count?: number; team_count?: number }>({});

  // Customer 360 panel closed by default to maximize chat space
  const [showCustomerPanel, setShowCustomerPanel] = useState(false);

  const fetchConversations = async () => {
    try {
      let endpoint = '/conversations?';
      if (chatScope) endpoint += `chat_scope=${chatScope}&`;
      if (chatScope === 'team' && selectedSubordinate) {
        endpoint += `subordinate_id=${selectedSubordinate}&`;
      }
      if (filter === 'unread') endpoint += 'unread=1&';
      if (filter === 'mine') endpoint += 'assigned_to_me=1&';
      if (filter === 'open') endpoint += 'status=open&';
      if (filter === 'unassigned') endpoint += 'unassigned=1&';
      if (searchTerm) endpoint += `search=${encodeURIComponent(searchTerm)}&`;

      const res = await api.get(endpoint);
      const list = res.data || [];
      setConversations(list);
      if (res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  };

  const handleSelectConversation = async (conv: Conversation) => {
    const isSwitchingConv = conv.id !== selectedConv?.id;
    setSelectedConv(conv);
    if (isSwitchingConv) {
      setMessages([]);
    }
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
    const timer = setTimeout(() => {
      fetchConversations();
    }, 250);
    return () => clearTimeout(timer);
  }, [filter, searchTerm, chatScope, selectedSubordinate]);

  // Periodic polling for conversations list (detect new incoming chats & update unread badges)
  useEffect(() => {
    const listInterval = setInterval(() => {
      fetchConversations();
    }, 5000);
    return () => clearInterval(listInterval);
  }, [filter, searchTerm, chatScope, selectedSubordinate]);

  // Real-time polling for active chat stream (new messages, WhatsApp delivery ticks)
  useEffect(() => {
    if (!selectedConv?.id) return;
    const interval = setInterval(async () => {
      try {
        const [msgRes, convRes] = await Promise.all([
          api.get(`/conversations/${selectedConv.id}/messages`),
          api.get(`/conversations/${selectedConv.id}`),
        ]);
        if (msgRes && Array.isArray(msgRes)) {
          setMessages((prev) => (JSON.stringify(prev) === JSON.stringify(msgRes) ? prev : msgRes));
        }
        const updatedConv = convRes?.conversation || convRes?.data;
        if (updatedConv) {
          setSelectedConv((prev) => {
            if (!prev) return prev;
            const next = { ...prev, ...updatedConv };
            return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
          });
        }
      } catch (err) {
        // silent poll
      }
    }, 3500);
    return () => clearInterval(interval);
  }, [selectedConv?.id]);

  const handleSendMessage = async (text: string, type: string, file?: File | null, metadata?: any) => {
    if (!selectedConv) return;
    let res;
    if (file) {
      const formData = new FormData();
      formData.append('file', file);
      if (text) formData.append('message', text);
      formData.append('message_type', type || 'document');
      if (metadata) formData.append('metadata', JSON.stringify(metadata));
      res = await api.postFormData(`/conversations/${selectedConv.id}/messages`, formData);
    } else {
      res = await api.post(`/conversations/${selectedConv.id}/messages`, {
        message: text,
        message_type: type,
        metadata,
      });
    }
    if (res?.data) {
      setMessages((prev) => [...prev, res.data]);
    }
    if (res?.conversation) {
      setSelectedConv((prev) => (prev ? { ...prev, ...res.conversation } : res.conversation));
    }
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

  const openConversationById = async (conversationId: number, focusMessageId?: number | null) => {
    const existing = conversations.find((c) => c.id === conversationId);
    if (existing) {
      await handleSelectConversation(existing);
      if (focusMessageId) setScrollToMessageId(focusMessageId);
      return;
    }

    try {
      const [showRes, msgRes] = await Promise.all([
        api.get(`/conversations/${conversationId}`),
        api.get(`/conversations/${conversationId}/messages`),
      ]);
      const convMeta = showRes.conversation;
      const c360 = showRes.customer_360;
      if (convMeta && c360) {
        setSelectedConv({
          id: convMeta.id,
          contact: {
            id: c360.id,
            name: c360.name,
            phone: c360.phone,
            company: c360.company,
            lead_score: c360.lead_score,
            lead_category: c360.lead_category,
            opt_in_status: c360.opt_in_status,
            opt_out_reason: c360.opt_out_reason,
            tags: c360.tags,
          },
          assigned_user: convMeta.assigned_user,
          shared_users: convMeta.shared_users,
          status: convMeta.status,
          unread_count: 0,
          whatsapp_window: convMeta.whatsapp_window,
        });
        setCustomerData(c360);
        setMessages(msgRes || []);
        if (focusMessageId) setScrollToMessageId(focusMessageId);
      }
    } catch (err) {
      console.error('Failed to open conversation:', err);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const convIdParam = Number(params.get('conversation_id'));
    if (convIdParam > 0) {
      openConversationById(convIdParam);
      window.history.replaceState({}, '', '/inbox');
    }

    const handleGlobalOpen = (e: Event) => {
      const cid = Number((e as CustomEvent)?.detail?.conversationId);
      if (cid > 0) {
        openConversationById(cid);
      }
    };
    window.addEventListener('inbox-open-conversation', handleGlobalOpen);
    return () => window.removeEventListener('inbox-open-conversation', handleGlobalOpen);
  }, []);

  const handleSelectStarredMessage = async (starred: StarredMessage) => {
    await openConversationById(starred.conversation_id, starred.id);
  };

  const [mobileActiveView, setMobileActiveView] = useState<'list' | 'chat'>('list');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('conversation_id')) {
      setMobileActiveView('chat');
    }
    const handleOpenConv = () => setMobileActiveView('chat');
    window.addEventListener('inbox-open-conversation', handleOpenConv);
    return () => window.removeEventListener('inbox-open-conversation', handleOpenConv);
  }, []);

  return (
    <AppLayout
      title="WhatsApp Inbox"
      subtitle="Real-time customer chats & 24-hour WhatsApp service window"
      compact
      hideMobileBottomNav={mobileActiveView === 'chat'}
    >
      <div className="h-[calc(100dvh-4.25rem)] md:h-[calc(100dvh-5.25rem)] bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex relative">
        <div className={`${mobileActiveView === 'chat' ? 'hidden md:flex' : 'flex w-full md:w-auto'} h-full shrink-0`}>
        {/* Left Pane: Conversation List */}
        <ConversationList
          conversations={conversations}
          selectedId={selectedConv?.id || null}
          onSelect={(conv) => {
          handleSelectConversation(conv);
          setMobileActiveView('chat');
        }}
          onSelectStarredMessage={handleSelectStarredMessage}
          filter={filter}
          setFilter={setFilter}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          chatScope={chatScope}
          setChatScope={setChatScope}
          selectedSubordinate={selectedSubordinate}
          setSelectedSubordinate={setSelectedSubordinate}
          stats={stats}
          refreshTick={starredRefreshTick}
        />

        </div>
        <div className={`${mobileActiveView === 'list' ? 'hidden md:flex' : 'flex'} flex-1 min-w-0 h-full`}>
        {/* Center Pane: Chat Stream & WhatsApp 24h Window intelligence */}
        <ChatWindow
          conversation={selectedConv}
          messages={messages}
          onSendMessage={handleSendMessage}
          onSendNote={handleSendNote}
          onStatusChange={handleStatusChange}
          showCustomerPanel={showCustomerPanel}
          onToggleCustomerPanel={() => setShowCustomerPanel(!showCustomerPanel)}
          onMobileBack={() => {
            setMobileActiveView('list');
            setShowCustomerPanel(false);
          }}
          scrollToMessageId={scrollToMessageId}
          onScrolledToMessage={() => setScrollToMessageId(null)}
          onRefreshConversation={() => {
            if (selectedConv) handleSelectConversation(selectedConv);
            fetchConversations();
            setStarredRefreshTick((t) => t + 1);
          }}
        />
        </div>

        {/* Right Pane: Customer 360 Panel (Compact & Toggleable; full drawer on mobile/tablet) */}
        {showCustomerPanel && (
          <div
            className="fixed inset-0 z-[60] lg:static lg:z-auto flex justify-end bg-slate-950/50 lg:bg-transparent"
            onClick={() => setShowCustomerPanel(false)}
          >
            <div className="w-full sm:w-80 lg:w-auto h-full bg-white shadow-2xl lg:shadow-none" onClick={(e) => e.stopPropagation()}>
              <Customer360Panel
                conversation={selectedConv}
                customerData={customerData}
                onClose={() => setShowCustomerPanel(false)}
                onOptStatusUpdated={() => {
                  if (selectedConv) handleSelectConversation(selectedConv);
                  fetchConversations();
                }}
              />
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
