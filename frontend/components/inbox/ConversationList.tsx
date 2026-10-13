'use client';

import React from 'react';
import { Conversation } from '@/lib/types';
import { Search, Filter, Clock, AlertCircle, CheckCheck } from 'lucide-react';

interface Props {
  conversations: Conversation[];
  selectedId: number | null;
  onSelect: (conv: Conversation) => void;
  filter: string;
  setFilter: (f: string) => void;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
}

export default function ConversationList({
  conversations,
  selectedId,
  onSelect,
  filter,
  setFilter,
  searchTerm,
  setSearchTerm,
}: Props) {
  return (
    <div className="w-80 md:w-96 bg-white border-r border-slate-200 flex flex-col h-full shrink-0">
      {/* Search Header */}
      <div className="p-4 border-b border-slate-100 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Search name, phone, company..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          {[
            { id: 'all', label: 'All Chats' },
            { id: 'unread', label: 'Unread' },
            { id: 'mine', label: 'Assigned to Me' },
            { id: 'open', label: 'Open' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 rounded-full font-medium whitespace-nowrap transition text-xs ${
                filter === tab.id
                  ? 'bg-emerald-500 text-white font-semibold shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation Items Stream */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {conversations.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs">
            No WhatsApp conversations found matching filters.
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
                        ? new Date(conv.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : ''}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500 font-medium truncate mt-0.5">
                    {conv.contact.company || conv.contact.phone}
                  </div>

                  {/* Last Message Snippet */}
                  <p className="text-xs text-slate-600 truncate mt-1">
                    {conv.last_message ? conv.last_message.body : 'No messages yet'}
                  </p>

                  {/* Badges: Tags & 24h Window Indicator */}
                  <div className="mt-2 flex items-center justify-between gap-1">
                    {/* 24-hr Window Tag */}
                    <div className="flex items-center gap-1">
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
                          <span>Window Closed</span>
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
    </div>
  );
}