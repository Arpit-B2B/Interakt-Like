'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Conversation, Message } from '@/lib/types';
import {
  Send,
  Lock,
  Clock,
  AlertTriangle,
  Check,
  CheckCheck,
  User,
  PlusCircle,
  Users,
  PanelRightClose,
  PanelRightOpen,
  MessageSquare,
  Paperclip,
  FileText,
  Download,
  X,
  UserCheck,
  AlertCircle,
  ExternalLink,
  Smile,
  MoreVertical,
  Trash2,
  Edit3,
  Info,
  ChevronDown,
  Star,
} from 'lucide-react';
import { api } from '@/lib/apiClient';
import AssignAgentModal from '@/components/inbox/AssignAgentModal';
import SendTemplateModal from '@/components/inbox/SendTemplateModal';
import MessageInfoModal from '@/components/inbox/MessageInfoModal';
import EditMessageModal from '@/components/inbox/EditMessageModal';
import DeleteMessageModal, { DeleteMessageScope } from '@/components/inbox/DeleteMessageModal';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

interface Props {
  conversation: Conversation | null;
  messages: Message[];
  onSendMessage: (text: string, type: string, file?: File | null, metadata?: any) => Promise<void>;
  onSendNote: (text: string) => Promise<void>;
  onStatusChange: (status: string) => Promise<void>;
  onOpenDealModal: () => void;
  onOpenTaskModal: () => void;
  onRefreshConversation?: () => void;
  showCustomerPanel?: boolean;
  onToggleCustomerPanel?: () => void;
  scrollToMessageId?: number | null;
  onScrolledToMessage?: () => void;
}

export default function ChatWindow({
  conversation,
  messages,
  onSendMessage,
  onSendNote,
  onStatusChange,
  onOpenDealModal,
  onOpenTaskModal,
  onRefreshConversation,
  showCustomerPanel = true,
  onToggleCustomerPanel,
  scrollToMessageId = null,
  onScrolledToMessage,
}: Props) {
  const [activeTab, setActiveTab] = useState<'message' | 'note'>('message');
  const [inputText, setInputText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pendingInitialScrollConvIdRef = useRef<number | null>(null);
  const prevLastMsgIdRef = useRef<number | null>(null);
  const scrollOnSendRef = useRef<boolean>(false);
  const isAtBottomRef = useRef<boolean>(true);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  const [selectedInfoMessage, setSelectedInfoMessage] = useState<Message | null>(null);
  const [selectedEditMessage, setSelectedEditMessage] = useState<Message | null>(null);
  const [selectedDeleteMessage, setSelectedDeleteMessage] = useState<Message | null>(null);
  const [activeDropdownMsgId, setActiveDropdownMsgId] = useState<number | null>(null);
  const [activeReactionPickerMsgId, setActiveReactionPickerMsgId] = useState<number | null>(null);
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);

  useEffect(() => {
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.message-action-popover')) {
        setActiveDropdownMsgId(null);
        setActiveReactionPickerMsgId(null);
      }
    };
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  const handleReaction = async (msg: Message, emoji: string) => {
    setActiveReactionPickerMsgId(null);
    if (!conversation) return;
    try {
      await api.post(`/conversations/${conversation.id}/messages/${msg.id}/reaction`, { emoji });
      if (onRefreshConversation) onRefreshConversation();
    } catch (err: any) {
      alert(err.message || 'Failed to update reaction');
    }
  };

  const handleConfirmDelete = async (messageId: number, scope: DeleteMessageScope) => {
    if (!conversation) return;
    await api.delete(`/conversations/${conversation.id}/messages/${messageId}`, { scope });
    if (onRefreshConversation) onRefreshConversation();
  };

  const handleSaveEdit = async (messageId: number, newText: string) => {
    if (!conversation) return;
    await api.put(`/conversations/${conversation.id}/messages/${messageId}`, { message: newText });
    if (onRefreshConversation) onRefreshConversation();
  };

  const handleToggleStar = async (msg: Message) => {
    setActiveDropdownMsgId(null);
    if (!conversation) return;
    try {
      await api.post(`/conversations/${conversation.id}/messages/${msg.id}/star`, {});
      if (onRefreshConversation) onRefreshConversation();
    } catch (err: any) {
      alert(err.message || 'Failed to update star status');
    }
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  };

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom <= 80;
    isAtBottomRef.current = atBottom;
    setShowScrollToBottom(!atBottom);
  };

  useEffect(() => {
    if (!conversation?.id) {
      pendingInitialScrollConvIdRef.current = null;
      prevLastMsgIdRef.current = null;
      return;
    }
    pendingInitialScrollConvIdRef.current = conversation.id;
    prevLastMsgIdRef.current = null;
    isAtBottomRef.current = true;
    setShowScrollToBottom(false);
    setShowStarredOnly(false);
  }, [conversation?.id]);

  useEffect(() => {
    if (!scrollToMessageId || !conversation?.id || messages.length === 0) return;
    const match = messages.find((m) => m.id === scrollToMessageId);
    if (!match) return;
    setShowStarredOnly(false);
    pendingInitialScrollConvIdRef.current = null;
    setTimeout(() => {
      const el = document.getElementById(`msg-${scrollToMessageId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(scrollToMessageId);
        setTimeout(() => setHighlightedMsgId(null), 2200);
      }
      onScrolledToMessage?.();
    }, 60);
  }, [scrollToMessageId, conversation?.id, messages]);

  useEffect(() => {
    if (!conversation?.id || !messages || messages.length === 0) return;

    const firstConvId = messages[0]?.conversation_id;
    if (firstConvId && firstConvId !== conversation.id) return;

    const lastMsgId = messages[messages.length - 1]?.id ?? null;

    if (pendingInitialScrollConvIdRef.current === conversation.id) {
      pendingInitialScrollConvIdRef.current = null;
      prevLastMsgIdRef.current = lastMsgId;
      scrollToBottom('auto');
      return;
    }

    if (scrollOnSendRef.current) {
      scrollOnSendRef.current = false;
      prevLastMsgIdRef.current = lastMsgId;
      scrollToBottom('smooth');
      return;
    }

    prevLastMsgIdRef.current = lastMsgId;
  }, [conversation?.id, messages]);

  if (!conversation) {
    return (
      <div className="flex-1 bg-slate-50 flex flex-col items-center justify-center p-8 text-center text-slate-400 select-none">
        <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 mb-4 shadow-sm">
          <MessageSquare className="w-8 h-8" />
        </div>
        <h3 className="text-base font-bold text-slate-800">Select a Conversation</h3>
        <p className="text-xs text-slate-500 max-w-sm mt-1.5 leading-relaxed">
          Choose a chat from the left panel to review real-time messages, customer profile, 24-hour WhatsApp service window, and linked CRM deals.
        </p>
      </div>
    );
  }

  const waWindow = conversation.whatsapp_window;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const removeSelectedFile = () => {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!inputText.trim() && !selectedFile) || isSending) return;

    setIsSending(true);
    try {
      scrollOnSendRef.current = true;
      if (activeTab === 'note') {
        await onSendNote(inputText);
      } else {
        const msgType = selectedFile ? (selectedFile.type.startsWith('image/') ? 'image' : 'document') : 'text';
        await onSendMessage(inputText, msgType, selectedFile);
      }
      setInputText('');
      removeSelectedFile();
    } catch (err: any) {
      scrollOnSendRef.current = false;
      alert(err.message || 'Failed to send message');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendTemplate = async (
    templateText: string,
    templateData?: {
      templateName: string;
      templateLanguage: string;
      components?: any[];
    }
  ) => {
    setIsSending(true);
    try {
      scrollOnSendRef.current = true;
      await onSendMessage(
        templateText,
        'template',
        null,
        templateData
          ? {
              template_name: templateData.templateName,
              template_language: templateData.templateLanguage,
              components: templateData.components,
            }
          : undefined
      );
      setShowTemplateModal(false);
    } catch (err: any) {
      scrollOnSendRef.current = false;
      alert(err.message || 'Failed to send template');
    } finally {
      setIsSending(false);
    }
  };

  const getMediaUrl = (path: string) => {
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path;
    }
    return path.startsWith('/') ? path : `/${path}`;
  };

  const assignedUser = conversation.assigned_user;
  const starredMessagesCount = messages.filter(
    (m) => Boolean(m.metadata?.is_starred) && !Boolean(m.metadata?.is_deleted)
  ).length;
  const visibleMessages = showStarredOnly
    ? messages.filter((m) => Boolean(m.metadata?.is_starred) && !Boolean(m.metadata?.is_deleted))
    : messages;

  return (
    <div className="flex-1 bg-slate-100 flex flex-col h-full min-w-0 overflow-hidden">
      {/* 1. Header: Flexible & Clean */}
      <div className="min-h-[4rem] h-auto py-2.5 px-4 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {/* Contact info group */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1 max-w-[60%] sm:max-w-none">
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white font-bold flex items-center justify-center text-sm shadow-sm shrink-0">
            {conversation.contact.name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold text-slate-900 text-sm truncate">
                {conversation.contact.name}
              </span>
              <span className="text-[11px] text-slate-500 font-mono shrink-0 hidden sm:inline">
                ({conversation.contact.phone})
              </span>
              {conversation.contact.opt_in_status === 'opted_out' && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                  Opted Out
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate mt-0.5">
              <span className="truncate">{conversation.contact.company || 'Direct Inbound'}</span>
              <span className="text-slate-300">•</span>
              <span className="truncate shrink-0">
                Assigned:{' '}
                <strong className={assignedUser ? 'text-slate-800' : 'text-amber-600 font-bold'}>
                  {assignedUser ? `${assignedUser.name}${assignedUser.team ? ` (${assignedUser.team.name})` : ''}` : 'Unassigned (Admin Queue)'}
                </strong>
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {/* Assign / Reassign Button */}
          <button
            onClick={() => setIsAssignModalOpen(true)}
            className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 rounded-lg text-xs font-semibold transition flex items-center gap-1 shadow-xs"
            title="Assign or route conversation"
          >
            <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="hidden sm:inline">Assign</span>
          </button>

          {/* Status Select */}
          <select
            value={conversation.status}
            onChange={(e) => onStatusChange(e.target.value)}
            className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none"
          >
            <option value="open">🟢 Open</option>
            <option value="pending">🟡 Pending</option>
            <option value="closed">⚪ Closed</option>
          </select>

          {/* Create Deal Button */}
          <button
            onClick={onOpenDealModal}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center gap-1"
            title="Create Deal"
          >
            <PlusCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="hidden md:inline">Deal</span>
          </button>

          {/* Follow-Up Task Button */}
          <button
            onClick={onOpenTaskModal}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center gap-1"
            title="Schedule Follow-up"
          >
            <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span className="hidden md:inline">Task</span>
          </button>

          {/* Starred Messages Filter Toggle */}
          <button
            type="button"
            onClick={() => setShowStarredOnly((prev) => !prev)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1 border ${
              showStarredOnly
                ? 'bg-amber-50 text-amber-700 border-amber-300 shadow-xs'
                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
            }`}
            title={showStarredOnly ? 'Show all messages' : 'Show starred messages in this chat'}
          >
            <Star
              className={`w-3.5 h-3.5 shrink-0 ${
                showStarredOnly || starredMessagesCount > 0
                  ? 'text-amber-500 fill-amber-400'
                  : 'text-slate-400'
              }`}
            />
            <span className="hidden lg:inline">Starred</span>
            {starredMessagesCount > 0 && (
              <span className="text-[10px] font-bold px-1.5 rounded-full bg-amber-100 text-amber-800">
                {starredMessagesCount}
              </span>
            )}
          </button>

          {/* Customer 360 Panel Toggle Button */}
          {onToggleCustomerPanel && (
            <button
              onClick={onToggleCustomerPanel}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1 border ${
                showCustomerPanel
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
              title={showCustomerPanel ? 'Hide Contact Details' : 'Show Contact Details'}
            >
              {showCustomerPanel ? (
                <PanelRightClose className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden lg:inline">{showCustomerPanel ? 'Hide 360' : 'Info 360'}</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Signature 24-Hour WhatsApp Service Window Banner */}
      <div className="shrink-0 px-4 py-2 border-b transition-colors bg-white">
        {waWindow.status === 'active' ? (
          <div className="w-full bg-emerald-50/90 border border-emerald-200 text-emerald-800 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              <span className="font-bold shrink-0">🟢 Window Active:</span>
              <span className="text-emerald-700 truncate">
                Expires in <strong>{waWindow.time_remaining_formatted}</strong>
              </span>
            </div>
            <span className="text-[10px] text-emerald-600 font-semibold shrink-0 hidden sm:inline">
              Free-form reply & attachments allowed
            </span>
          </div>
        ) : waWindow.status === 'expiring_soon' ? (
          <div className="w-full bg-amber-50/90 border border-amber-300 text-amber-900 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs animate-pulse">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-bold shrink-0">⚠️ Window Expiring:</span>
              <span className="truncate">
                <strong>{waWindow.time_remaining_formatted}</strong> remaining
              </span>
            </div>
            <button
              onClick={onOpenTaskModal}
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold px-2.5 py-1 rounded-lg shrink-0 shadow-sm"
            >
              Urgent Follow-Up
            </button>
          </div>
        ) : (
          <div className="w-full bg-rose-50/90 border border-rose-200 text-rose-900 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-bold shrink-0">🔴 Window Closed:</span>
              <span className="text-rose-700 text-[11px] truncate hidden sm:inline">
                Meta requires an approved template to restart chat.
              </span>
            </div>
            <button
              onClick={() => setShowTemplateModal(true)}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold px-3 py-1 rounded-lg shadow-sm shrink-0 transition"
            >
              Send Template
            </button>
          </div>
        )}
      </div>

      {/* 3. Messages Stream (Clean Wrap, Colored WhatsApp Receipts, Media Attachments) */}
      <div className="relative flex-1 min-h-0 flex flex-col">
      {showStarredOnly && (
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between text-xs text-amber-800 shrink-0">
          <div className="flex items-center gap-1.5 font-semibold">
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
            <span>Showing {visibleMessages.length} starred message{visibleMessages.length === 1 ? '' : 's'} in this chat</span>
          </div>
          <button
            type="button"
            onClick={() => setShowStarredOnly(false)}
            className="text-[11px] font-bold text-amber-700 hover:underline"
          >
            Show all messages
          </button>
        </div>
      )}
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-100/70"
      >
        {showStarredOnly && visibleMessages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No starred messages in this conversation yet. Hover over any message and click the ★ Star icon.
          </div>
        ) : visibleMessages.map((msg) => {
          if (msg.is_internal_note) {
            return (
              <div key={msg.id} id={`msg-${msg.id}`} className="flex justify-center my-2">
                <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl px-4 py-2.5 max-w-[85%] md:max-w-[65%] lg:max-w-[60%] shadow-sm text-[13px] md:text-sm break-words [overflow-wrap:anywhere]">
                  <div className="flex items-center gap-1.5 font-bold text-amber-700 mb-1">
                    <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                    <span className="truncate">Internal Team Note • {msg.sender?.name || 'Agent'}</span>
                  </div>
                  <p className="leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {msg.message}
                  </p>
                  <div className="text-[10px] text-amber-600 text-right mt-1 font-mono">
                    {new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              </div>
            );
          }

          const isInbound = msg.direction === 'inbound';
          const isDeleted = Boolean(msg.metadata?.is_deleted);
          const isEdited = Boolean(msg.metadata?.is_edited);
          const isStarred = Boolean(msg.metadata?.is_starred);
          const isFailed = msg.status === 'failed' || Boolean(msg.metadata?.error);
          const hasAttachments =
            !isDeleted && ((msg.attachments && msg.attachments.length > 0) || !!msg.metadata?.attachment_url);
          const reactions: any[] = msg.metadata?.reactions || [];

          return (
            <div
              key={msg.id}
              id={`msg-${msg.id}`}
              className={`group relative flex items-end gap-1.5 rounded-xl transition-all ${
                isInbound ? 'justify-start' : 'justify-end'
              } ${highlightedMsgId === msg.id ? 'ring-2 ring-amber-400 bg-amber-50/60 p-1' : ''}`}
            >
              {/* Inbound Contact Avatar */}
              {isInbound && (
                <div className="order-1 w-7 h-7 rounded-full bg-slate-300 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0 self-end mb-1">
                  {conversation.contact.name.charAt(0)}
                </div>
              )}

              {/* WhatsApp Action Buttons (Hover or Popover Open) */}
              <div
                className={`flex items-center gap-1 transition-opacity self-center ${
                  isInbound ? 'order-3' : 'order-1'
                } ${
                  activeDropdownMsgId === msg.id || activeReactionPickerMsgId === msg.id
                    ? 'opacity-100'
                    : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                {/* 1. Emoji Reaction Trigger */}
                {!isDeleted && (
                  <div className="relative message-action-popover">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveDropdownMsgId(null);
                        setActiveReactionPickerMsgId(
                          activeReactionPickerMsgId === msg.id ? null : msg.id
                        );
                      }}
                      title="React with emoji"
                      className="p-1 rounded-full text-slate-400 hover:text-amber-500 hover:bg-slate-200/90 bg-white border border-slate-200/80 shadow-xs transition"
                    >
                      <Smile className="w-3.5 h-3.5" />
                    </button>

                    {/* Floating Quick Emoji Picker */}
                    {activeReactionPickerMsgId === msg.id && (
                      <div
                        className={`absolute bottom-full mb-1 z-30 flex items-center gap-1 p-1 bg-white rounded-full shadow-xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 ${
                          isInbound ? 'left-0' : 'right-0'
                        }`}
                      >
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReaction(msg, emoji);
                            }}
                            className="w-7 h-7 flex items-center justify-center text-sm rounded-full hover:bg-slate-100 hover:scale-125 transition-transform"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Quick Star Trigger */}
                {!isDeleted && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleStar(msg);
                    }}
                    title={isStarred ? 'Unstar message' : 'Star message'}
                    className={`p-1 rounded-full bg-white border border-slate-200/80 shadow-xs transition ${
                      isStarred
                        ? 'text-amber-500 hover:bg-amber-50'
                        : 'text-slate-400 hover:text-amber-500 hover:bg-slate-200/90'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-400' : ''}`} />
                  </button>
                )}

                {/* 2. Chevron Dropdown Options Trigger */}
                <div className="relative message-action-popover">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveReactionPickerMsgId(null);
                      setActiveDropdownMsgId(activeDropdownMsgId === msg.id ? null : msg.id);
                    }}
                    title="Message options"
                    className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/90 bg-white border border-slate-200/80 shadow-xs transition"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {/* Dropdown Menu */}
                  {activeDropdownMsgId === msg.id && (
                    <div
                      className={`absolute bottom-full mb-1 z-30 w-36 py-1 bg-white rounded-xl shadow-xl border border-slate-200 text-xs text-slate-700 animate-in fade-in zoom-in-95 duration-150 ${
                        isInbound ? 'left-0' : 'right-0'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveDropdownMsgId(null);
                          setSelectedInfoMessage(msg);
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-slate-100 flex items-center gap-2 transition"
                      >
                        <Info className="w-3.5 h-3.5 text-blue-600" />
                        <span>Message info</span>
                      </button>

                      {!isDeleted && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleStar(msg);
                          }}
                          className="w-full px-3 py-1.5 text-left hover:bg-amber-50 flex items-center gap-2 transition"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              isStarred ? 'text-amber-500 fill-amber-400' : 'text-amber-500'
                            }`}
                          />
                          <span>{isStarred ? 'Unstar message' : 'Star message'}</span>
                        </button>
                      )}

                      {!isDeleted && !isInbound && msg.message_type !== 'template' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveDropdownMsgId(null);
                            setSelectedEditMessage(msg);
                          }}
                          className="w-full px-3 py-1.5 text-left hover:bg-slate-100 flex items-center gap-2 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Edit message</span>
                        </button>
                      )}

                      {!isDeleted && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveDropdownMsgId(null);
                            setSelectedDeleteMessage(msg);
                          }}
                          className="w-full px-3 py-1.5 text-left hover:bg-rose-50 text-rose-600 flex items-center gap-2 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Message Bubble Column (Bubble + Reactions + Failure Chip) */}
              <div
                className={`order-2 flex flex-col ${
                  isInbound ? 'items-start' : 'items-end'
                } max-w-[85%] md:max-w-[65%] lg:max-w-[60%]`}
              >
                <div
                  className={`w-full rounded-2xl px-4 py-2.5 shadow-sm text-[13px] md:text-sm leading-relaxed break-words [overflow-wrap:anywhere] ${
                    isInbound
                      ? 'bg-white text-slate-900 border border-slate-200/90 rounded-bl-none'
                      : isFailed
                      ? 'bg-emerald-700 text-white border border-rose-400 rounded-br-none'
                      : 'bg-emerald-600 text-white rounded-br-none'
                  }`}
                >
                  {/* Template Header Badge if template */}
                  {msg.metadata?.template_name && !isDeleted && (
                    <div
                      className={`font-bold text-[10px] pb-1 mb-1.5 flex items-center justify-between border-b ${
                        isInbound
                          ? 'border-slate-200 text-slate-500'
                          : 'border-emerald-500/60 text-emerald-200'
                      }`}
                    >
                      <span>Template: {msg.metadata.template_name}</span>
                      <span className="uppercase text-[9px] px-1 py-0.2 rounded font-mono bg-black/10">
                        {msg.metadata.template_language || 'en_US'}
                      </span>
                    </div>
                  )}

                  {/* Media Attachment Previews */}
                  {hasAttachments && (
                    <div className="space-y-1.5 mb-2">
                      {msg.attachments && msg.attachments.length > 0 ? (
                        msg.attachments.map((att) => {
                          const fileUrl = getMediaUrl(att.file_path);
                          const isImage = att.file_type.startsWith('image/');

                          if (isImage) {
                            return (
                              <div
                                key={att.id}
                                className="rounded-xl overflow-hidden max-w-sm border border-slate-200/40"
                              >
                                <img
                                  src={fileUrl}
                                  alt={att.file_name}
                                  className="w-full max-h-60 object-cover cursor-pointer hover:opacity-95 transition"
                                  onClick={() => window.open(fileUrl, '_blank')}
                                />
                              </div>
                            );
                          }

                          return (
                            <a
                              key={att.id}
                              href={fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`p-2.5 rounded-xl flex items-center justify-between gap-3 border text-xs transition ${
                                isInbound
                                  ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                                  : 'bg-emerald-700/60 border-emerald-500/50 hover:bg-emerald-700 text-white'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText
                                  className={`w-5 h-5 shrink-0 ${
                                    isInbound ? 'text-emerald-600' : 'text-emerald-200'
                                  }`}
                                />
                                <div className="truncate">
                                  <div className="font-bold truncate">{att.file_name}</div>
                                  <div className="text-[10px] opacity-75">
                                    {(att.file_size / 1024).toFixed(1)} KB
                                  </div>
                                </div>
                              </div>
                              <Download className="w-4 h-4 shrink-0 opacity-80 hover:opacity-100" />
                            </a>
                          );
                        })
                      ) : (
                        // Metadata fallback
                        <a
                          href={getMediaUrl(msg.metadata.attachment_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`p-2.5 rounded-xl flex items-center justify-between gap-3 border text-xs transition ${
                            isInbound ? 'bg-slate-50 border-slate-200' : 'bg-emerald-700/60 text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-5 h-5 shrink-0" />
                            <span className="truncate">
                              {msg.metadata.file_name || 'Attached File'}
                            </span>
                          </div>
                          <Download className="w-4 h-4 shrink-0" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Message text content */}
                  {isDeleted ? (
                    <p
                      className="italic opacity-80 flex items-center gap-1.5 text-xs py-0.5 select-none"
                      title={
                        msg.metadata?.deleted_by
                          ? `Deleted for everyone by ${msg.metadata.deleted_by}`
                          : 'Deleted for everyone'
                      }
                    >
                      <span className="opacity-70">🚫</span>
                      <span>
                        {msg.metadata?.deleted_by_customer
                          ? 'Customer deleted this message'
                          : 'This message was deleted'}
                      </span>
                    </p>
                  ) : (
                    msg.message && (
                      <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                        {msg.message}
                        {isEdited && (
                          <span
                            className={`text-[10px] italic ml-1.5 select-none ${
                              isInbound ? 'text-slate-400' : 'text-emerald-200'
                            }`}
                          >
                            (edited)
                          </span>
                        )}
                      </p>
                    )
                  )}

                  {/* Timestamp and WhatsApp Colored Receipts */}
                  <div
                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                      isInbound ? 'text-slate-400' : 'text-emerald-100'
                    }`}
                  >
                    {isStarred && !isDeleted && (
                      <Star
                        className="w-2.5 h-2.5 text-amber-400 fill-amber-400 shrink-0"
                        aria-label="Starred message"
                      />
                    )}
                    <span>
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>

                    {/* Outbound WhatsApp Colored Double/Single Ticks */}
                    {!isInbound && (
                      <span
                        className="inline-flex items-center ml-0.5 cursor-pointer"
                        title={
                          isFailed
                            ? 'Delivery Failed - Click to view error details'
                            : msg.status
                        }
                        onClick={() => setSelectedInfoMessage(msg)}
                      >
                        {msg.status === 'read' ? (
                          // WhatsApp Cyan-Blue Double Tick
                          <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb] drop-shadow-xs" />
                        ) : msg.status === 'delivered' ? (
                          // WhatsApp Grey Double Tick
                          <CheckCheck className="w-3.5 h-3.5 text-slate-300" />
                        ) : msg.status === 'sent' ? (
                          // WhatsApp Grey Single Tick
                          <Check className="w-3.5 h-3.5 text-slate-300" />
                        ) : isFailed ? (
                          // Failed Alert Icon
                          <AlertCircle className="w-3.5 h-3.5 text-rose-300 hover:text-white transition animate-pulse" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-slate-300" />
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {/* Reaction Pills Badges */}
                {(() => {
                  if (!Array.isArray(reactions) || reactions.length === 0) return null;
                  const counts: { [emoji: string]: number } = {};
                  reactions.forEach((r: any) => {
                    if (r.emoji) counts[r.emoji] = (counts[r.emoji] || 0) + 1;
                  });
                  const entries = Object.entries(counts);
                  if (entries.length === 0) return null;

                  return (
                    <div
                      className={`flex flex-wrap items-center gap-1 -mt-2 mb-1 z-10 ${
                        isInbound ? 'ml-3' : 'mr-3'
                      }`}
                    >
                      {entries.map(([emoji, count]) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleReaction(msg, emoji)}
                          title="Click to toggle reaction"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white border border-slate-200 shadow-xs hover:border-emerald-400 hover:scale-105 transition text-[11px] select-none text-slate-800"
                        >
                          <span>{emoji}</span>
                          {count > 1 && (
                            <span className="text-[10px] font-bold text-slate-500">{count}</span>
                          )}
                        </button>
                      ))}
                    </div>
                  );
                })()}

                {/* Failed Delivery Info Banner / Chip (Click to open Message Info Modal) */}
                {isFailed && (
                  <button
                    type="button"
                    onClick={() => setSelectedInfoMessage(msg)}
                    className="mt-1 flex items-center gap-1.5 px-2.5 py-1 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 rounded-lg text-[11px] font-semibold transition cursor-pointer shadow-xs"
                    title="Click to inspect Meta Cloud API error and resolution"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span>Failed to deliver • View error details</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {showScrollToBottom && (
        <button
          type="button"
          onClick={() => scrollToBottom('smooth')}
          title="Jump to latest messages"
          className="absolute bottom-3 right-4 z-20 flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-slate-700 border border-slate-200 shadow-md text-xs font-semibold transition"
        >
          <ChevronDown className="w-3.5 h-3.5 text-emerald-600" />
          <span>Latest</span>
        </button>
      )}
      </div>

      {/* 4. Composer (Clean, Attachments, WhatsApp & Notes) */}
      <div className="bg-white border-t border-slate-200 p-3 shrink-0">
        {/* Switcher Tab */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('message')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                activeTab === 'message'
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              <span>WhatsApp Message</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('note')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                activeTab === 'note'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-100'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Internal Note</span>
            </button>
          </div>

          {!waWindow.can_send_freeform && activeTab === 'message' && (
            <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
              Window Closed
            </span>
          )}
        </div>

        {/* Selected File Attachment Chip */}
        {selectedFile && (
          <div className="mb-2 p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 truncate">
              <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-bold text-slate-800 truncate">{selectedFile.name}</span>
              <span className="text-[10px] text-slate-500 shrink-0">
                ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
            </div>
            <button
              type="button"
              onClick={removeSelectedFile}
              className="p-1 rounded-lg hover:bg-emerald-200/60 text-slate-500 transition shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          {/* Hidden File Input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,audio/*,video/*"
          />

          {/* Paperclip Attachment Button */}
          {activeTab === 'message' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={!waWindow.can_send_freeform}
              title="Attach photo, document, PDF or audio"
              className="p-2.5 text-slate-500 hover:text-emerald-600 hover:bg-slate-100 rounded-xl border border-slate-200 transition shrink-0 disabled:opacity-40"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          )}

          <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500 transition">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                activeTab === 'note'
                  ? 'Write an internal note (@Rahul please verify stock) - customer will NOT receive this...'
                  : waWindow.can_send_freeform
                  ? 'Type a WhatsApp message or attach a file...'
                  : 'WhatsApp window expired. Click "Send Template" above to re-engage.'
              }
              disabled={!waWindow.can_send_freeform && activeTab === 'message'}
              className="w-full bg-transparent border-0 text-xs text-slate-900 focus:outline-none resize-none placeholder:text-slate-400 break-words [overflow-wrap:anywhere]"
            />
          </div>

          <button
            type="submit"
            disabled={
              (!inputText.trim() && !selectedFile) ||
              isSending ||
              (!waWindow.can_send_freeform && activeTab === 'message')
            }
            className={`p-2.5 rounded-xl text-white font-bold transition shadow-md disabled:opacity-40 shrink-0 ${
              activeTab === 'note'
                ? 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
            }`}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* WhatsApp Template Selector Modal */}
      <SendTemplateModal
        isOpen={showTemplateModal}
        onClose={() => setShowTemplateModal(false)}
        onSend={handleSendTemplate}
        contactName={conversation.contact.name}
      />

      {/* Assign to Agent / Line Manager Modal */}
      <AssignAgentModal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        conversationId={conversation.id}
        currentAssignedId={conversation.assigned_user?.id}
        currentAssignedName={conversation.assigned_user?.name}
        onAssigned={(assignedUser) => {
          if (onRefreshConversation) onRefreshConversation();
        }}
      />

      {/* WhatsApp Message Info Modal */}
      <MessageInfoModal
        isOpen={!!selectedInfoMessage}
        onClose={() => setSelectedInfoMessage(null)}
        message={selectedInfoMessage}
        contactName={conversation.contact.name}
        contactPhone={conversation.contact.phone}
      />

      {/* WhatsApp Edit Message Modal */}
      <EditMessageModal
        isOpen={!!selectedEditMessage}
        onClose={() => setSelectedEditMessage(null)}
        message={selectedEditMessage}
        onSave={handleSaveEdit}
      />

      {/* WhatsApp Delete Message Modal (Delete for Everyone / Delete for Me) */}
      <DeleteMessageModal
        isOpen={!!selectedDeleteMessage}
        onClose={() => setSelectedDeleteMessage(null)}
        message={selectedDeleteMessage}
        onConfirmDelete={handleConfirmDelete}
      />
    </div>
  );
}
