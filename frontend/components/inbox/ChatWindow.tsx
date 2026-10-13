'use client';

import React, { useState } from 'react';
import { Conversation, Message } from '@/lib/types';
import {
  Send,
  Lock,
  Paperclip,
  Clock,
  AlertTriangle,
  Check,
  CheckCheck,
  FileText,
  User,
  PlusCircle,
  Sparkles,
} from 'lucide-react';

interface Props {
  conversation: Conversation | null;
  messages: Message[];
  onSendMessage: (text: string, type: string) => Promise<void>;
  onSendNote: (text: string) => Promise<void>;
  onStatusChange: (status: string) => Promise<void>;
  onOpenDealModal: () => void;
  onOpenTaskModal: () => void;
}

export default function ChatWindow({
  conversation,
  messages,
  onSendMessage,
  onSendNote,
  onStatusChange,
  onOpenDealModal,
  onOpenTaskModal,
}: Props) {
  const [activeTab, setActiveTab] = useState<'message' | 'note'>('message');
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);

  if (!conversation) {
    return (
      <div className="flex-1 bg-slate-50 flex flex-col items-center justify-center p-8 text-center text-slate-400">
        <div className="w-16 h-16 rounded-2xl bg-slate-200/60 flex items-center justify-center text-slate-400 mb-3">
          💬
        </div>
        <h3 className="text-base font-bold text-slate-700">No conversation selected</h3>
        <p className="text-xs text-slate-500 max-w-sm mt-1">
          Select a chat from the left panel to review message history, 24-hour service window status, and CRM details.
        </p>
      </div>
    );
  }

  const window = conversation.whatsapp_window;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || isSending) return;

    setIsSending(true);
    try {
      if (activeTab === 'note') {
        await onSendNote(inputText);
      } else {
        await onSendMessage(inputText, 'text');
      }
      setInputText('');
    } catch (err: any) {
      alert(err.message || 'Failed to send');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendTemplate = async (templateText: string) => {
    setIsSending(true);
    try {
      await onSendMessage(templateText, 'template');
      setShowTemplateModal(false);
    } catch (err: any) {
      alert(err.message || 'Failed to send template');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex-1 bg-slate-100 flex flex-col h-full min-w-0">
      {/* 1. Header */}
      <div className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-sm shadow-sm">
            {conversation.contact.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 text-sm">{conversation.contact.name}</span>
              <span className="text-xs text-slate-500 font-mono">({conversation.contact.phone})</span>
            </div>
            <div className="text-[11px] text-slate-500">
              {conversation.contact.company || 'Direct WhatsApp Inbound'} • Assigned to:{' '}
              <strong className="text-slate-700">{conversation.assigned_user?.name || 'Unassigned'}</strong>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenDealModal}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-600" />
            <span>Create Deal</span>
          </button>
          <button
            onClick={onOpenTaskModal}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>Follow-Up</span>
          </button>
          <select
            value={conversation.status}
            onChange={(e) => onStatusChange(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="open">🟢 Open</option>
            <option value="pending">🟡 Pending</option>
            <option value="closed">⚪ Closed</option>
          </select>
        </div>
      </div>

      {/* 2. Signature 24-Hour WhatsApp Service Window Banner */}
      <div className="shrink-0 px-6 py-2 border-b transition-colors flex items-center justify-between text-xs font-medium">
        {window.status === 'active' ? (
          <div className="w-full bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="font-bold">🟢 WhatsApp Window Active</span>
              <span className="text-emerald-700">Expires in: <strong>{window.time_remaining_formatted}</strong></span>
            </div>
            <span className="text-[11px] text-emerald-600 font-semibold">Free-form messaging available</span>
          </div>
        ) : window.status === 'expiring_soon' ? (
          <div className="w-full bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-2.5 flex items-center justify-between animate-pulse">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span className="font-bold">⚠️ Window Expiring Soon!</span>
              <span>Only <strong>{window.time_remaining_formatted}</strong> remaining.</span>
            </div>
            <button
              onClick={onOpenTaskModal}
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1 rounded-lg"
            >
              Urgent Follow-Up
            </button>
          </div>
        ) : (
          <div className="w-full bg-rose-50 border border-rose-300 text-rose-900 rounded-xl p-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span className="font-bold">🔴 24-Hour Window Closed</span>
              <span className="text-rose-700">Normal messaging blocked by Meta. Must send approved template.</span>
            </div>
            <button
              onClick={() => setShowTemplateModal(true)}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1 rounded-lg shadow-sm"
            >
              Send Template
            </button>
          </div>
        )}
      </div>

      {/* 3. Messages Stream */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {messages.map((msg) => {
          if (msg.is_internal_note) {
            return (
              <div key={msg.id} className="flex justify-center my-3">
                <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl px-4 py-2.5 max-w-lg shadow-sm text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-amber-700 mb-1">
                    <Lock className="w-3 h-3 text-amber-600" />
                    <span>Internal Team Note (Private) • {msg.sender?.name || 'Agent'}</span>
                  </div>
                  <p className="leading-relaxed whitespace-pre-wrap">{msg.message}</p>
                  <div className="text-[10px] text-amber-600 text-right mt-1 font-mono">
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            );
          }

          const isInbound = msg.direction === 'inbound';

          return (
            <div
              key={msg.id}
              className={`flex items-end gap-2 ${isInbound ? 'justify-start' : 'justify-end'}`}
            >
              {isInbound && (
                <div className="w-7 h-7 rounded-full bg-slate-300 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0">
                  {conversation.contact.name.charAt(0)}
                </div>
              )}

              <div
                className={`max-w-md rounded-2xl px-4 py-2.5 shadow-sm text-xs leading-relaxed ${
                  isInbound
                    ? 'bg-white text-slate-900 border border-slate-200 rounded-bl-none'
                    : 'bg-emerald-600 text-white rounded-br-none'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.message}</p>
                <div
                  className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                    isInbound ? 'text-slate-400' : 'text-emerald-100'
                  }`}
                >
                  <span>
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  {!isInbound && (
                    msg.status === 'read' ? (
                      <CheckCheck className="w-3.5 h-3.5 text-teal-200" />
                    ) : (
                      <Check className="w-3.5 h-3.5 text-emerald-200" />
                    )
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Composer */}
      <div className="bg-white border-t border-slate-200 p-4 shrink-0">
        {/* Switcher Tab */}
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={() => setActiveTab('message')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === 'message'
                ? 'bg-emerald-500 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            💬 WhatsApp Message
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('note')}
            className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
              activeTab === 'note'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            <Lock className="w-3 h-3" />
            <span>Internal Team Note</span>
          </button>

          {!window.can_send_freeform && activeTab === 'message' && (
            <span className="ml-auto text-[11px] font-bold text-rose-600 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200">
              Window Closed • Use Template
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-2 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 transition">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                activeTab === 'note'
                  ? 'Write an internal note (@Rahul please verify stock) - customer will NOT receive this...'
                  : window.can_send_freeform
                  ? 'Type a WhatsApp message...'
                  : 'WhatsApp window expired. Click "Send Template" to re-engage customer.'
              }
              disabled={!window.can_send_freeform && activeTab === 'message'}
              className="w-full bg-transparent border-0 text-xs text-slate-900 focus:outline-none resize-none placeholder:text-slate-400"
            />
          </div>

          <button
            type="submit"
            disabled={(!inputText.trim() || isSending) || (!window.can_send_freeform && activeTab === 'message')}
            className={`p-3 rounded-2xl text-white font-bold transition shadow-md disabled:opacity-40 ${
              activeTab === 'note'
                ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
            }`}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Meta Template Selector Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-2">Select Approved WhatsApp Template</h3>
            <p className="text-xs text-slate-500 mb-4">
              To message a customer after the 24-hour window has expired, Meta requires an approved message template.
            </p>

            <div className="space-y-3 mb-6">
              {[
                {
                  id: 'quote_followup',
                  name: 'Quotation Follow-Up',
                  text: 'Hi there, we wanted to follow up on your recent quotation inquiry. Please let us know if you need any adjustments or assistance!',
                },
                {
                  id: 'reconnect',
                  name: 'Customer Reconnection',
                  text: 'Hello, checking in to see if you have any questions regarding our catalog and pricing. We are happy to help!',
                },
              ].map((tmpl) => (
                <div
                  key={tmpl.id}
                  onClick={() => handleSendTemplate(tmpl.text)}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/50 cursor-pointer transition"
                >
                  <div className="text-xs font-bold text-slate-900 mb-1">{tmpl.name}</div>
                  <div className="text-xs text-slate-600 italic">"{tmpl.text}"</div>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setShowTemplateModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}