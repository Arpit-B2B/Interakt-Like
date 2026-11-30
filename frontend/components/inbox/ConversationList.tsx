'use client';

import React, { useState, useEffect } from 'react';
import { Conversation, Contact, StarredMessage } from '@/lib/types';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import {
  Search,
  MessageSquare,
  Users,
  User,
  Inbox,
  Clock,
  AlertCircle,
  Phone,
  Building,
  Plus,
  ChevronRight,
  Sparkles,
  UserCheck,
  ShieldAlert,
  Star,
} from 'lucide-react';

interface Props {
  conversations: Conversation[];
  selectedId: number | null;
  onSelect: (conv: Conversation) => void;
  onSelectStarredMessage?: (starred: StarredMessage) => void;
  filter: string;
  setFilter: (f: string) => void;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  chatScope?: 'personal' | 'team';
  setChatScope?: (scope: 'personal' | 'team') => void;
  selectedSubordinate?: number | null;
  setSelectedSubordinate?: (id: number | null) => void;
  stats?: { personal_count?: number; team_count?: number };
  refreshTick?: number;
}

export default function ConversationList({
  conversations,
  selectedId,
  onSelect,
  onSelectStarredMessage,
  filter,
  setFilter,
  searchTerm,
  setSearchTerm,
  chatScope = 'personal',
  setChatScope,
  selectedSubordinate = null,
  setSelectedSubordinate,
  stats,
  refreshTick = 0,
}: Props) {
  const { user, tenant } = useAuth();
  const [activePaneTab, setActivePaneTab] = useState<'chats' | 'contacts' | 'starred'>('chats');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactSearch, setContactSearch] = useState('');
  const [contactFilter, setContactFilter] = useState<'all' | 'lead' | 'customer'>('all');
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  const [isInitiating, setIsInitiating] = useState<number | null>(null);
  const [starredMessages, setStarredMessages] = useState<StarredMessage[]>([]);
  const [starredSearch, setStarredSearch] = useState('');
  const [isLoadingStarred, setIsLoadingStarred] = useState(false);

  // Admin detection (System Admin is the highest authority in our in-house organization)
  const isAdmin =
    Boolean(user?.is_admin) ||
    user?.role === 'System Admin' ||
    // user?.role === 'super_admin' || /* commented out: in-house organization deployment */
    false;

  // The new chat tabs (Team and Personal) are visible to Line Managers only (Sales LM and Purchase LM)
  const isLineManager =
    !isAdmin &&
    (Boolean(user?.is_line_manager) ||
      user?.role === 'Sales LM' ||
      user?.role === 'Purchase LM' ||
      user?.role === 'Operations Head' ||
      (user?.subordinates && user.subordinates.length > 0) ||
      (user?.led_teams && user.led_teams.length > 0) ||
      false);

  const subordinates = user?.subordinates || [];

  // Role & Permission checks
  const isTeamLeader = (user?.led_teams && user.led_teams.length > 0) || isLineManager;
  const hasViewAll = isAdmin || user?.permissions?.includes('view_all_chats') || false;
  const canViewUnassigned = hasViewAll || isTeamLeader;

  // Phone search permission check: if allow_phone_search is false in tenant settings, users without manage_contacts or view_all cannot search by phone
  const allowPhoneSearch = hasViewAll || user?.permissions?.includes('manage_contacts') || tenant?.settings?.allow_phone_search !== false;

  // Load CRM contacts or Starred messages when tab is chosen
  useEffect(() => {
    if (activePaneTab === 'contacts' && contacts.length === 0) {
      loadContacts();
    }
    if (activePaneTab === 'starred') {
      loadStarredMessages();
    }
  }, [activePaneTab, refreshTick]);

  const loadStarredMessages = async () => {
    setIsLoadingStarred(true);
    try {
      const res = await api.get('/messages/starred');
      setStarredMessages(res.data || []);
    } catch (err) {
      console.error('Failed to load starred messages:', err);
    } finally {
      setIsLoadingStarred(false);
    }
  };

  const handleUnstarFromList = async (e: React.MouseEvent, sm: StarredMessage) => {
    e.stopPropagation();
    try {
      await api.post(`/conversations/${sm.conversation_id}/messages/${sm.id}/star`, {
        starred: false,
      });
      setStarredMessages((prev) => prev.filter((item) => item.id !== sm.id));
    } catch (err) {
      console.error('Failed to unstar message:', err);
    }
  };

  const loadContacts = async () => {
    setIsLoadingContacts(true);
    try {
      const res = await api.get('/contacts');
      setContacts(res.data || res || []);
    } catch (err) {
      console.error('Failed to load contacts:', err);
    } finally {
      setIsLoadingContacts(false);
    }
  };

  const handleInitiateChat = async (contact: Contact) => {
    setIsInitiating(contact.id);
    try {
      const res = await api.post('/conversations/initiate', {
        contact_id: contact.id,
      });

      // Construct conversation object from response
      const convData = res.conversation;
      const fullConv: Conversation = {
        id: convData.id,
        contact: {
          id: res.customer_360.id,
          name: res.customer_360.name,
          phone: res.customer_360.phone,
          company: res.customer_360.company,
          lead_score: res.customer_360.lead_score,
          lead_category: res.customer_360.lead_category,
          tags: res.customer_360.tags,
        },
        assigned_user: convData.assigned_user,
        shared_users: convData.shared_users,
        status: convData.status,
        unread_count: 0,
        whatsapp_window: convData.whatsapp_window,
      };

      onSelect(fullConv);
      setActivePaneTab('chats');
    } catch (err: any) {
      alert(err.message || 'Failed to initiate conversation');
    } finally {
      setIsInitiating(null);
    }
  };

  const filteredContacts = contacts.filter((c) => {
    const term = contactSearch.toLowerCase();
    const matchesSearch =
      c.name.toLowerCase().includes(term) ||
      (allowPhoneSearch && c.phone.includes(contactSearch)) ||
      (c.company && c.company.toLowerCase().includes(term));

    const matchesFilter = contactFilter === 'all' || c.status === contactFilter;
    return matchesSearch && matchesFilter;
  });

  // Filter Tabs definition
  const filterTabs = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread' },
    { id: 'mine', label: 'Mine' },
    ...(canViewUnassigned ? [{ id: 'unassigned', label: 'Unassigned' }] : []),
    { id: 'open', label: 'Open' },
  ];

  return (
    <div className="w-72 lg:w-84 bg-white border-r border-slate-200 flex flex-col h-full shrink-0 overflow-hidden">
      {/* 1. Top Mode Selector: Chats vs Contacts vs Starred */}
      <div className="p-3 pb-0 border-b border-slate-100">
        <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-xl gap-1 text-xs font-bold">
          <button
            onClick={() => setActivePaneTab('chats')}
            className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              activePaneTab === 'chats'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Chats</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                activePaneTab === 'chats'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {conversations.length}
            </span>
          </button>

          <button
            onClick={() => setActivePaneTab('contacts')}
            className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              activePaneTab === 'contacts'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>Contacts</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                activePaneTab === 'contacts'
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {contacts.length > 0 ? contacts.length : 'CRM'}
            </span>
          </button>

          <button
            onClick={() => setActivePaneTab('starred')}
            className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1 transition ${
              activePaneTab === 'starred'
                ? 'bg-white text-amber-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
            <span>Starred</span>
          </button>
        </div>

        {/* 2. Sub-Search & Filters */}
        {activePaneTab === 'chats' ? (
          <div className="py-2.5 space-y-2">
            {/* Line Manager Switcher: Personal vs Team Chats Tab Switcher (Visible to Line Managers ONLY) */}
            {isLineManager && (
              <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl gap-1 text-xs font-bold shadow-inner">
                <button
                  type="button"
                  onClick={() => {
                    setChatScope?.('personal');
                    setSelectedSubordinate?.(null);
                  }}
                  className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition ${
                    chatScope === 'personal'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <User className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Personal Chats</span>
                  {stats?.personal_count !== undefined && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        chatScope === 'personal'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {stats.personal_count}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setChatScope?.('team')}
                  className={`py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition ${
                    chatScope === 'team'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 text-blue-600" />
                  <span>Team Chats</span>
                  {stats?.team_count !== undefined ? (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        chatScope === 'team'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {stats.team_count}
                    </span>
                  ) : subordinates.length > 0 ? (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-blue-100 text-blue-800">
                      {subordinates.length}
                    </span>
                  ) : null}
                </button>
              </div>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder={
                  allowPhoneSearch
                    ? 'Search name, phone or company...'
                    : 'Search name or company...'
                }
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
              />
            </div>

            {/* Subordinate Filter Row (when in Team Chats) */}
            {chatScope === 'team' && subordinates.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedSubordinate?.(null)}
                  className={`px-2 py-0.5 rounded-full font-medium whitespace-nowrap transition text-[11px] ${
                    selectedSubordinate === null
                      ? 'bg-blue-600 text-white font-semibold shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  All Team ({subordinates.length})
                </button>
                {subordinates.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedSubordinate?.(sub.id)}
                    className={`px-2 py-0.5 rounded-full font-medium whitespace-nowrap transition text-[11px] flex items-center gap-1 ${
                      selectedSubordinate === sub.id
                        ? 'bg-blue-600 text-white font-semibold shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <span>{sub.name.split(' ')[0]}</span>
                    <span className="text-[9px] opacity-75 font-normal">({sub.role})</span>
                  </button>
                ))}
              </div>
            )}

            {/* Filter Pills */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-full font-medium whitespace-nowrap transition text-[11px] ${
                    filter === tab.id
                      ? chatScope === 'team'
                        ? 'bg-blue-600 text-white font-semibold shadow-sm'
                        : 'bg-emerald-600 text-white font-semibold shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : activePaneTab === 'contacts' ? (
          <div className="py-3 space-y-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder={
                  allowPhoneSearch
                    ? 'Search CRM contacts by name or phone...'
                    : 'Search CRM contacts by name or company...'
                }
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              {[
                { id: 'all', label: 'All Contacts' },
                { id: 'lead', label: 'Leads' },
                { id: 'customer', label: 'Customers' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setContactFilter(tab.id as any)}
                  className={`px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap transition text-[11px] ${
                    contactFilter === tab.id
                      ? 'bg-blue-600 text-white font-semibold shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-3 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search starred messages..."
                value={starredSearch}
                onChange={(e) => setStarredSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition"
              />
            </div>
          </div>
        )}
      </div>

      {/* 3. Pane Body */}
      {activePaneTab === 'chats' ? (
        /* Conversation Stream */
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {conversations.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              {isLineManager && chatScope === 'team'
                ? 'No team conversations found for this filter.'
                : filter === 'unassigned'
                ? 'No unassigned conversations in queue.'
                : filter === 'mine'
                ? 'No conversations currently assigned to you.'
                : 'No WhatsApp conversations found.'}
            </div>
          ) : (
            conversations.map((conv) => {
              const isSelected = selectedId === conv.id;
              const window = conv.whatsapp_window;

              return (
                <div
                  key={conv.id}
                  onClick={() => onSelect(conv)}
                  className={`p-3.5 cursor-pointer transition-all flex items-start gap-3 relative ${
                    isSelected
                      ? 'bg-emerald-50/70 border-l-4 border-emerald-500'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  {/* Contact Avatar with Lead Score Badge */}
                  <div className="relative shrink-0">
                    <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white font-bold flex items-center justify-center text-sm shadow-sm">
                      {conv.contact.name.charAt(0)}
                    </div>
                    {/* Lead Score Indicator */}
                    <span
                      title={`Lead Score: ${conv.contact.lead_score}`}
                      className={`absolute -bottom-1 -right-1 text-[9px] font-extrabold px-1.5 py-0.2 rounded-full border border-white text-white ${
                        conv.contact.lead_category === 'hot'
                          ? 'bg-rose-500'
                          : conv.contact.lead_category === 'warm'
                          ? 'bg-amber-500'
                          : 'bg-slate-500'
                      }`}
                    >
                      {conv.contact.lead_score}
                    </span>
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 text-xs truncate">
                        {conv.contact.name}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {conv.last_message_at
                          ? new Date(conv.last_message_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                      {conv.contact.company || (allowPhoneSearch ? conv.contact.phone : 'Protected')}
                    </div>

                    {/* Assigned Agent / Team or Unassigned Pill */}
                    <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                      {chatScope === 'team' && conv.assigned_user ? (
                        <span className="inline-flex items-center gap-1 text-blue-800 font-semibold bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-full truncate max-w-full">
                          <UserCheck className="w-2.5 h-2.5 text-blue-600 shrink-0" />
                          <span className="font-bold text-blue-900 truncate">
                            {conv.assigned_user.name}
                          </span>
                          {conv.assigned_user.role && (
                            <span className="text-blue-700 bg-blue-100/90 px-1 rounded text-[9px] shrink-0 font-medium">
                              {conv.assigned_user.role}
                            </span>
                          )}
                        </span>
                      ) : conv.assigned_user ? (
                        <span className="inline-flex items-center gap-1 text-slate-600 font-medium bg-slate-100 px-2 py-0.5 rounded-full truncate max-w-full">
                          <UserCheck className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                          <span className="font-semibold text-slate-800 truncate">
                            {conv.assigned_user.name}
                          </span>
                          {conv.assigned_user.team && (
                            <span className="text-emerald-700 font-bold bg-emerald-50 px-1 rounded text-[9px] shrink-0">
                              {conv.assigned_user.team.name}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-800 font-bold bg-amber-100/90 px-2 py-0.5 rounded-full text-[9px]">
                          <Users className="w-2.5 h-2.5 text-amber-700 shrink-0" />
                          <span>Unassigned</span>
                        </span>
                      )}
                    </div>

                    {/* Last Message Snippet */}
                    <p className="text-xs text-slate-600 truncate mt-1">
                      {conv.last_message ? conv.last_message.body : 'No messages yet'}
                    </p>

                    {/* Badges: Tags, Tagged Agents & 24h Window Indicator */}
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 flex-wrap">
                        {window.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>{window.time_remaining_formatted}</span>
                          </span>
                        ) : window.status === 'expiring_soon' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-full animate-pulse">
                            <Clock className="w-2.5 h-2.5 text-amber-600" />
                            <span>{window.time_remaining_formatted}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                            <AlertCircle className="w-2.5 h-2.5 text-rose-600" />
                            <span>Closed</span>
                          </span>
                        )}

                        {conv.contact.tags?.slice(0, 1).map((t) => (
                          <span
                            key={t.id}
                            className="text-[9px] font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded"
                          >
                            {t.name}
                          </span>
                        ))}
                      </div>

                      {conv.unread_count > 0 && (
                        <span className="bg-emerald-500 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full shadow-sm">
                          {conv.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : activePaneTab === 'contacts' ? (
        /* CRM Contacts Directory */
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {isLoadingContacts ? (
            <div className="p-8 text-center text-slate-400 text-xs">Loading CRM contacts...</div>
          ) : filteredContacts.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              No contacts matching search.
            </div>
          ) : (
            filteredContacts.map((contact) => (
              <div
                key={contact.id}
                onClick={() => handleInitiateChat(contact)}
                className="p-3.5 hover:bg-slate-50 cursor-pointer transition flex items-center justify-between group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white font-bold flex items-center justify-center text-xs shrink-0 shadow-sm">
                    {contact.name.charAt(0)}
                  </div>
                  <div className="truncate">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {contact.name}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-full text-white ${
                          contact.lead_category === 'hot'
                            ? 'bg-rose-500'
                            : contact.lead_category === 'warm'
                            ? 'bg-amber-500'
                            : 'bg-slate-500'
                        }`}
                      >
                        {contact.lead_score}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 truncate flex items-center gap-2 mt-0.5">
                      <span className="font-mono">
                        {allowPhoneSearch ? contact.phone : 'Phone protected'}
                      </span>
                      {contact.company && (
                        <>
                          <span>•</span>
                          <span className="truncate">{contact.company}</span>
                        </>
                      )}
                    </div>

                    {contact.tags && contact.tags.length > 0 && (
                      <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                        {contact.tags.slice(0, 2).map((t) => (
                          <span
                            key={t.id}
                            className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-medium"
                          >
                            {t.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  disabled={isInitiating === contact.id}
                  className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 shrink-0 ml-2 group-hover:shadow-sm"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>{isInitiating === contact.id ? 'Opening...' : 'Chat'}</span>
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        /* Starred Messages Directory */
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {isLoadingStarred ? (
            <div className="p-8 text-center text-slate-400 text-xs">Loading starred messages...</div>
          ) : (() => {
            const term = starredSearch.trim().toLowerCase();
            const list = term
              ? starredMessages.filter((sm) =>
                  `${sm.message || ''} ${sm.contact?.name || ''} ${sm.contact?.phone || ''}`
                    .toLowerCase()
                    .includes(term)
                )
              : starredMessages;
            if (list.length === 0) {
              return (
                <div className="p-8 text-center text-slate-400 text-xs space-y-2">
                  <Star className="w-7 h-7 text-amber-300 mx-auto" />
                  <div>No starred messages found.</div>
                  <div className="text-[11px] text-slate-400">
                    Hover over any message in a chat and click the ★ Star icon to save it here.
                  </div>
                </div>
              );
            }
            return list.map((sm) => (
              <div
                key={sm.id}
                onClick={() => onSelectStarredMessage?.(sm)}
                className="p-3.5 hover:bg-amber-50/40 cursor-pointer transition space-y-1.5 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                    <span className="font-bold text-xs text-slate-900 truncate">
                      {sm.contact.name}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {sm.direction === 'inbound' ? '← Customer' : '→ You'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleUnstarFromList(e, sm)}
                    title="Unstar message"
                    className="opacity-0 group-hover:opacity-100 text-[10px] font-semibold text-amber-700 hover:underline shrink-0 transition"
                  >
                    Unstar
                  </button>
                </div>

                <p className="text-xs text-slate-700 line-clamp-2 whitespace-pre-wrap break-words leading-relaxed">
                  {sm.message || (sm.attachments?.length ? `[${sm.attachments[0].file_name}]` : '[Media]')}
                </p>

                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="truncate">
                    {sm.starred_by ? `Starred by ${sm.starred_by}` : 'Starred'}
                  </span>
                  <span className="shrink-0">
                    {new Date(sm.created_at).toLocaleDateString([], {
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    {new Date(sm.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ));
          })()}
        </div>
      )}
    </div>
  );
}
