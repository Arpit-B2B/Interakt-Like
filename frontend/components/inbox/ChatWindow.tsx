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
  Image as ImageIcon,
  Video,
  ShieldCheck,
  ArrowLeft,
} from 'lucide-react';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser, isManagerUser } from '@/lib/department';
import {
  formatWhatsAppFullDateTime,
  formatWhatsAppTime,
  groupItemsByLocalDay,
} from '@/lib/dateFormat';
import {
  META_MEDIA_GUIDELINES,
  MetaMediaType,
  inferClientMediaType,
} from '@/lib/metaMediaGuidelines';
import {
  resolveCaughtWhatsAppError,
  resolveWhatsAppError,
  type ResolvedWhatsAppError,
} from '@/lib/whatsappErrors';
import AssignAgentModal from '@/components/inbox/AssignAgentModal';
import SendTemplateModal, { TemplateMediaHeaderSelection } from '@/components/inbox/SendTemplateModal';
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
  onRefreshConversation?: () => void;
  showCustomerPanel?: boolean;
  onToggleCustomerPanel?: () => void;
  scrollToMessageId?: number | null;
  onScrolledToMessage?: () => void;
  onMobileBack?: () => void;
}

export default function ChatWindow({
  conversation,
  messages,
  onSendMessage,
  onSendNote,
  onStatusChange,
  onRefreshConversation,
  showCustomerPanel = true,
  onToggleCustomerPanel,
  scrollToMessageId = null,
  onScrolledToMessage,
  onMobileBack,
}: Props) {
  const { tenant, user } = useAuth();
  const isAdmin = isAdminUser(user);
  const canRouteConversation =
    isAdmin || isManagerUser(user) || Boolean(user?.permissions?.includes('assign_chats'));
  const [activeTab, setActiveTab] = useState<'message' | 'note'>('message');
  const [inputText, setInputText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedMedia, setUploadedMedia] = useState<{
    file_path: string;
    file_name: string;
    file_type: string;
    file_size: number;
    media_type: string;
    warning?: string | null;
    notice?: string | null;
  } | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [mediaUploadError, setMediaUploadError] = useState<string | null>(null);
  const [showMediaGuidelines, setShowMediaGuidelines] = useState(false);
  const [expectedUploadCategory, setExpectedUploadCategory] = useState<MetaMediaType | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<ResolvedWhatsAppError | null>(null);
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
    setSendError(null);
  }, [conversation?.id]);

  useEffect(() => {
    if (!conversation?.id || !conversation?.whatsapp_window?.can_send_freeform) {
      setSelectedFile(null);
      setUploadedMedia(null);
      setMediaUploadError(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [conversation?.id, conversation?.whatsapp_window?.can_send_freeform]);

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
      <div className="flex-1 whatsapp-wallpaper flex flex-col items-center justify-between p-8 text-center select-none border-b-[6px] border-[#00a884]">
        <div />
        <div className="max-w-md flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-white/90 border border-slate-200/80 flex items-center justify-center text-[#00a884] mb-4 shadow-sm">
            <MessageSquare className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-semibold text-[#41525d] tracking-tight">
            {tenant?.name || 'B2B Exports LLC'}
          </h3>
          <p className="text-xs text-[#667781] mt-2 leading-relaxed max-w-sm">
            Select a conversation from the left panel to read real-time WhatsApp messages, reply within the 24-hour window, or send approved templates.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[#667781]">
          <Lock className="w-3 h-3" />
          <span>Meta WhatsApp Cloud API · 24h Window &amp; CRM Sync Active</span>
        </div>
      </div>
    );
  }

  const waWindow = conversation.whatsapp_window;

  const openMediaPicker = (category: MetaMediaType | null) => {
    setExpectedUploadCategory(category);
    setMediaUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.accept = category
        ? META_MEDIA_GUIDELINES[category].acceptAttr
        : 'image/jpeg,image/png,image/webp,video/mp4,video/3gpp,video/quicktime,video/webm,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,audio/*';
      fileInputRef.current.click();
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const inferred = inferClientMediaType(file);
    const chosenCategory = expectedUploadCategory;

    if (chosenCategory && inferred !== chosenCategory) {
      setMediaUploadError(
        `Please select a valid ${chosenCategory.toLowerCase()} file (${META_MEDIA_GUIDELINES[chosenCategory].acceptedFormats}).`
      );
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (inferred !== 'AUDIO') {
      const rule = META_MEDIA_GUIDELINES[inferred];
      if (file.size > rule.maxUploadBytes) {
        setMediaUploadError(
          `File is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Max allowed for ${inferred} is ${Math.round(rule.maxUploadBytes / (1024 * 1024))} MB.`
        );
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
    }

    setSelectedFile(file);
    setUploadedMedia(null);
    setMediaUploadError(null);
    setIsUploadingMedia(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (chosenCategory) {
        formData.append('expected_type', chosenCategory);
      }
      const res = await api.postFormData('/inbox/upload-media', formData);
      setUploadedMedia({
        file_path: res.file_path,
        file_name: res.file_name,
        file_type: res.file_type,
        file_size: res.file_size,
        media_type: res.media_type,
        warning: res.warning || null,
        notice: res.notice || null,
      });
    } catch (err: any) {
      setSelectedFile(null);
      setMediaUploadError(err.message || 'Failed to upload & validate media against Meta guidelines.');
    } finally {
      setIsUploadingMedia(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const removeSelectedFile = () => {
    setSelectedFile(null);
    setUploadedMedia(null);
    setMediaUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'message' && !waWindow.can_send_freeform) {
      return;
    }
    if ((!inputText.trim() && !uploadedMedia && !selectedFile) || isSending || isUploadingMedia) {
      return;
    }

    setIsSending(true);
    setSendError(null);
    try {
      scrollOnSendRef.current = true;
      if (activeTab === 'note') {
        await onSendNote(inputText);
      } else if (uploadedMedia) {
        const msgType = String(uploadedMedia.media_type || 'DOCUMENT').toLowerCase();
        await onSendMessage(inputText, msgType, null, {
          preuploaded_media: uploadedMedia,
        });
      } else {
        const msgType = selectedFile
          ? selectedFile.type.startsWith('image/')
            ? 'image'
            : selectedFile.type.startsWith('video/')
              ? 'video'
              : selectedFile.type.startsWith('audio/')
                ? 'audio'
                : 'document'
          : 'text';
        await onSendMessage(inputText, msgType, selectedFile);
      }
      setInputText('');
      removeSelectedFile();
    } catch (err: unknown) {
      scrollOnSendRef.current = false;
      setSendError(resolveCaughtWhatsAppError(err, 'Failed to send message').resolved);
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
      mediaHeader?: TemplateMediaHeaderSelection | null;
    }
  ) => {
    setIsSending(true);
    setSendError(null);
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
              ...(templateData.mediaHeader ? { media_header: templateData.mediaHeader } : {}),
            }
          : undefined
      );
      setShowTemplateModal(false);
    } catch (err: unknown) {
      scrollOnSendRef.current = false;
      throw err;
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
  const sortedVisibleMessages = [...visibleMessages].sort((a, b) => {
    const ta = new Date(a.created_at).getTime() || 0;
    const tb = new Date(b.created_at).getTime() || 0;
    if (ta !== tb) return ta - tb;
    return a.id - b.id;
  });
  const messageDayGroups = groupItemsByLocalDay(sortedVisibleMessages, (m) => m.created_at, 'Earlier');

  return (
    <div className="flex-1 whatsapp-wallpaper flex flex-col h-full min-w-0 overflow-hidden">
      {/* 1. Compact WhatsApp Header */}
      <div className="min-h-[3.25rem] h-auto py-1.5 px-2.5 sm:px-3.5 bg-[#f0f2f5] border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Contact info group */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 sm:max-w-none">
          {onMobileBack && (
            <button
              type="button"
              onClick={onMobileBack}
              aria-label="Back to chats"
              className="md:hidden p-1.5 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition touch-manipulation shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white font-bold flex items-center justify-center text-sm shrink-0">
            {conversation.contact.name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-[#111b21] text-[13px] truncate">
                {conversation.contact.name}
              </span>
              <span className="text-[11px] text-[#667781] font-mono shrink-0 hidden sm:inline">
                {conversation.contact.phone}
              </span>
              {conversation.contact.opt_in_status === 'opted_out' && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 border border-rose-200 shrink-0">
                  Opted Out
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[#667781] truncate">
              <span className="truncate">{conversation.contact.company || 'WhatsApp Contact'}</span>
              <span className="text-slate-300">•</span>
              <span className="truncate shrink-0">
                {assignedUser ? (
                  <strong className="text-slate-700 font-medium">
                    {assignedUser.name}
                  </strong>
                ) : (
                  <span className="text-amber-700 font-semibold">Unassigned</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {canRouteConversation && (
            <button
              onClick={() => setIsAssignModalOpen(true)}
              className="h-7 px-2 bg-white hover:bg-slate-50 text-blue-700 border border-slate-200/90 rounded-lg text-[11px] font-semibold transition flex items-center gap-1"
              title="Assign or route conversation"
            >
              <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="hidden sm:inline">Assign</span>
            </button>
          )}

          <select
            value={conversation.status}
            onChange={(e) => onStatusChange(e.target.value)}
            className="h-7 px-2 bg-white border border-slate-200/90 rounded-lg text-[11px] font-semibold text-slate-700 focus:outline-none"
          >
            <option value="open">Open</option>
            <option value="pending">Pending</option>
            <option value="closed">Closed</option>
          </select>

          <button
            type="button"
            onClick={() => setShowStarredOnly((prev) => !prev)}
            className={`h-7 px-2 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 border ${
              showStarredOnly
                ? 'bg-amber-50 text-amber-700 border-amber-300'
                : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50'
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
              <span className="text-[10px] font-bold px-1 rounded-full bg-amber-100 text-amber-800">
                {starredMessagesCount}
              </span>
            )}
          </button>

          {onToggleCustomerPanel && (
            <button
              onClick={onToggleCustomerPanel}
              className={`h-7 px-2 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 border ${
                showCustomerPanel
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50'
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

      {/* 2. Slim 24-Hour WhatsApp Service Window Strip */}
      <div className="shrink-0">
        {waWindow.status === 'active' ? (
          <div className="px-3.5 py-1 bg-emerald-50/95 border-b border-emerald-200/70 text-emerald-800 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <span className="font-semibold">24h Window Active</span>
              <span className="text-emerald-700 truncate">
                · Expires in <strong>{waWindow.time_remaining_formatted}</strong>
              </span>
            </div>
            <span className="text-[10px] text-emerald-600 font-medium shrink-0 hidden sm:inline">
              Free-form messages &amp; attachments allowed
            </span>
          </div>
        ) : waWindow.status === 'expiring_soon' ? (
          <div className="px-3.5 py-1 bg-amber-50 border-b border-amber-200 text-amber-900 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-semibold">
                Window closing in <strong>{waWindow.time_remaining_formatted}</strong>
              </span>
            </div>
            <span className="text-[10px] text-amber-700 font-medium shrink-0 hidden sm:inline">
              Reply now to keep window open
            </span>
          </div>
        ) : (
          <div className="px-3.5 py-1 bg-rose-50/95 border-b border-rose-200 text-rose-900 flex items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span className="font-semibold">24h Window Closed</span>
              <span className="text-rose-700 truncate hidden sm:inline">
                · Send an approved template to restart chat
              </span>
            </div>
            <button
              onClick={() => setShowTemplateModal(true)}
              className="text-[10px] bg-[#008069] hover:bg-[#006b57] text-white font-semibold px-2.5 py-0.5 rounded shrink-0 transition"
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
        className="flex-1 overflow-y-auto px-2.5 sm:px-7 py-3 space-y-2 whatsapp-wallpaper"
      >
        {showStarredOnly && sortedVisibleMessages.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#667781] bg-white/80 rounded-xl max-w-sm mx-auto p-4 shadow-xs">
            No starred messages in this conversation yet. Hover over any message and click the ★ Star icon.
          </div>
        ) : sortedVisibleMessages.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#667781] bg-white/85 rounded-xl max-w-sm mx-auto p-4 shadow-xs">
            No messages yet in this conversation.
          </div>
        ) : messageDayGroups.map((dayGroup) => (
          <div key={dayGroup.dayKey} className="space-y-1.5">
            {/* Sticky WhatsApp Day Separator Pill */}
            <div className="sticky top-1.5 z-10 flex justify-center py-1 pointer-events-none">
              <span className="bg-white/95 backdrop-blur-xs text-[#54656f] text-[11px] font-medium px-3 py-0.5 rounded-lg shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] border border-black/5 select-none">
                {dayGroup.label}
              </span>
            </div>

            {dayGroup.items.map((msg) => {
          if (msg.is_internal_note) {
            return (
              <div key={msg.id} id={`msg-${msg.id}`} className="flex justify-center my-2">
                <div className="bg-amber-50/95 border border-amber-200 text-amber-950 rounded-xl px-3.5 py-2 max-w-[85%] md:max-w-[65%] shadow-xs text-[13px] break-words [overflow-wrap:anywhere]">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-800 text-[11px] mb-0.5">
                    <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                    <span className="truncate">Internal Note · {msg.sender?.name || 'Agent'}</span>
                    <span
                      className="text-[10px] text-amber-600/80 ml-auto shrink-0"
                      title={formatWhatsAppFullDateTime(msg.created_at)}
                    >
                      {formatWhatsAppTime(msg.created_at)}
                    </span>
                  </div>
                  <p className="leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    {msg.message}
                  </p>
                </div>
              </div>
            );
          }

          const isInbound = msg.direction === 'inbound';
          const isDeleted = Boolean(msg.metadata?.is_deleted);
          const isEdited = Boolean(msg.metadata?.is_edited);
          const isStarred = Boolean(msg.metadata?.is_starred);
          const isFailed = msg.status === 'failed' || Boolean(msg.metadata?.error);
          const resolvedError =
            isFailed && msg.metadata?.error ? resolveWhatsAppError(msg.metadata.error) : null;
          const hasAttachments =
            !isDeleted && ((msg.attachments && msg.attachments.length > 0) || !!msg.metadata?.attachment_url);
          const reactions: any[] = msg.metadata?.reactions || [];

          return (
            <div
              key={msg.id}
              id={`msg-${msg.id}`}
              className={`group relative flex items-end gap-1.5 rounded-lg transition-all ${
                isInbound ? 'justify-start' : 'justify-end'
              } ${highlightedMsgId === msg.id ? 'ring-2 ring-amber-400 bg-amber-100/60 p-1' : ''}`}
            >

              {/* WhatsApp Action Buttons (Hover or Popover Open) */}
              <div
                className={`flex items-center gap-1 transition-opacity self-center ${
                  isInbound ? 'order-3' : 'order-1'
                } ${
                  activeDropdownMsgId === msg.id || activeReactionPickerMsgId === msg.id
                    ? 'opacity-100'
                    : 'opacity-70 md:opacity-0 md:group-hover:opacity-100'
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
                } max-w-[82%] md:max-w-[66%] lg:max-w-[58%]`}
              >
                <div
                  className={`w-full rounded-lg px-2.5 py-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] text-[13px] leading-[1.38] break-words [overflow-wrap:anywhere] text-[#111b21] ${
                    isInbound
                      ? 'bg-white rounded-tl-none'
                      : isFailed
                      ? 'bg-[#d9fdd3] rounded-tr-none ring-1 ring-rose-400'
                      : 'bg-[#d9fdd3] rounded-tr-none'
                  }`}
                >
                  {/* Template Header Badge if template */}
                  {msg.metadata?.template_name && !isDeleted && (
                    <div className="font-semibold text-[10px] pb-1 mb-1 flex items-center justify-between gap-2 border-b border-black/10 text-[#008069]">
                      <span className="truncate">Template: {msg.metadata.template_name}</span>
                      <span className="uppercase text-[9px] px-1 rounded font-mono bg-black/5 text-slate-600 shrink-0">
                        {msg.metadata.template_language || 'en_US'}
                      </span>
                    </div>
                  )}

                  {/* Media Attachment Previews */}
                  {hasAttachments && (
                    <div className="space-y-1.5 mb-1.5">
                      {(() => {
                        const attItems =
                          msg.attachments && msg.attachments.length > 0
                            ? msg.attachments.map((att) => ({
                                key: String(att.id),
                                file_path: att.file_path,
                                file_name: att.file_name,
                                file_type: att.file_type || '',
                                file_size: att.file_size,
                              }))
                            : [
                                {
                                  key: 'meta',
                                  file_path: msg.metadata.attachment_url,
                                  file_name: msg.metadata.file_name || 'Attached File',
                                  file_type: msg.metadata.mime_type || '',
                                  file_size: msg.metadata.file_size || 0,
                                },
                              ];

                        return attItems.map((att) => {
                          const fileUrl = getMediaUrl(att.file_path);
                          const mimeLower = att.file_type.toLowerCase();
                          const pathLower = fileUrl.toLowerCase();
                          const isImage =
                            mimeLower.startsWith('image/') ||
                            /\.(jpg|jpeg|png|webp|gif)(\?|$)/.test(pathLower);
                          const isVideo =
                            mimeLower.startsWith('video/') ||
                            /\.(mp4|mov|webm|3gp)(\?|$)/.test(pathLower);
                          const isAudio =
                            mimeLower.startsWith('audio/') ||
                            /\.(mp3|ogg|aac|m4a|amr|opus)(\?|$)/.test(pathLower);

                          if (isImage) {
                            return (
                              <div
                                key={att.key}
                                className="rounded-md overflow-hidden max-w-sm border border-black/10"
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

                          if (isVideo) {
                            return (
                              <div
                                key={att.key}
                                className="rounded-md overflow-hidden max-w-sm border border-black/10 bg-black"
                              >
                                <video
                                  src={fileUrl}
                                  controls
                                  preload="metadata"
                                  className="w-full max-h-64 rounded-md"
                                />
                              </div>
                            );
                          }

                          if (isAudio) {
                            return (
                              <div key={att.key} className="py-1">
                                <audio src={fileUrl} controls className="w-64 max-w-full" />
                              </div>
                            );
                          }

                          return (
                            <a
                              key={att.key}
                              href={fileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`p-2 rounded-lg flex items-center justify-between gap-3 border text-xs transition ${
                                isInbound
                                  ? 'bg-[#f0f2f5] border-slate-200 hover:bg-slate-200/60 text-[#111b21]'
                                  : 'bg-[#c8f3c0] border-[#a8e29e] hover:bg-[#bcecae] text-[#111b21]'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="w-4 h-4 shrink-0 text-[#008069]" />
                                <div className="truncate">
                                  <div className="font-semibold truncate">{att.file_name}</div>
                                  {att.file_size > 0 && (
                                    <div className="text-[10px] text-[#667781]">
                                      {(att.file_size / 1024).toFixed(1)} KB
                                    </div>
                                  )}
                                </div>
                              </div>
                              <Download className="w-4 h-4 shrink-0 text-[#54656f]" />
                            </a>
                          );
                        });
                      })()}
                    </div>
                  )}

                  {/* Message text content */}
                  {isDeleted ? (
                    <p
                      className="italic text-[#667781] flex items-center gap-1.5 text-xs py-0.5 select-none"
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
                          <span className="text-[10px] italic ml-1.5 select-none text-[#667781]">
                            (edited)
                          </span>
                        )}
                      </p>
                    )
                  )}

                  {/* Timestamp and WhatsApp Colored Receipts */}
                  <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#667781]">
                    {isStarred && !isDeleted && (
                      <Star
                        className="w-2.5 h-2.5 text-[#667781] fill-[#667781] shrink-0"
                        aria-label="Starred message"
                      />
                    )}
                    <span title={formatWhatsAppFullDateTime(msg.created_at)}>
                      {formatWhatsAppTime(msg.created_at)}
                    </span>

                    {/* Outbound WhatsApp Colored Double/Single Ticks */}
                    {!isInbound && (
                      <span
                        className="inline-flex items-center ml-0.5 cursor-pointer"
                        title={
                          isFailed
                            ? resolvedError
                              ? `${resolvedError.badgeLabel} - Click to view error details`
                              : 'Delivery Failed - Click to view error details'
                            : msg.status
                        }
                        onClick={() => setSelectedInfoMessage(msg)}
                      >
                        {msg.status === 'read' ? (
                          <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                        ) : msg.status === 'delivered' ? (
                          <CheckCheck className="w-3.5 h-3.5 text-[#667781]" />
                        ) : msg.status === 'sent' ? (
                          <Check className="w-3.5 h-3.5 text-[#667781]" />
                        ) : isFailed ? (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600 hover:text-rose-700 transition" />
                        ) : (
                          <Clock className="w-3 h-3 text-[#667781]" />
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
                    className="mt-1 flex flex-col items-start gap-0.5 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 rounded-lg text-left transition cursor-pointer shadow-xs max-w-full"
                    title={resolvedError?.action || 'Click to inspect Meta Cloud API error and resolution'}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span>
                        {resolvedError
                          ? isAdmin
                            ? resolvedError.badgeLabel
                            : resolvedError.shortReason
                          : 'Failed to deliver'}
                      </span>
                      <span className="text-rose-500 font-medium underline underline-offset-2 shrink-0">
                        View details
                      </span>
                    </span>
                    {resolvedError?.explanation && (
                      <span className="text-[10px] leading-snug text-rose-700/90 pl-5">
                        {resolvedError.explanation}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
          </div>
        ))}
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

      {/* 4. Compact WhatsApp Composer */}
      <div className="bg-[#f0f2f5] border-t border-slate-200/90 px-3 py-2 shrink-0">
        {/* Compact Mode Tabs + Quick Media Upload & Meta Guidelines Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('message')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition flex items-center gap-1 ${
                activeTab === 'message'
                  ? 'bg-[#008069] text-white shadow-2xs'
                  : 'text-[#54656f] hover:bg-black/5'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('note')}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold flex items-center gap-1 transition ${
                activeTab === 'note'
                  ? 'bg-amber-500 text-white shadow-2xs'
                  : 'text-[#54656f] hover:bg-black/5'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Internal Note</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activeTab === 'message' && waWindow.can_send_freeform && (
              <>
                <button
                  type="button"
                  disabled={isUploadingMedia}
                  onClick={() => openMediaPicker('IMAGE')}
                  className="px-2 py-0.5 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
                  title="Upload Image (JPG/PNG/WEBP, max 5 MB)"
                >
                  <ImageIcon className="w-3 h-3 text-blue-600" />
                  <span>Image</span>
                </button>
                <button
                  type="button"
                  disabled={isUploadingMedia}
                  onClick={() => openMediaPicker('VIDEO')}
                  className="px-2 py-0.5 bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-slate-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
                  title="Upload Video (MP4/MOV/WEBM, auto-optimized <= 16 MB)"
                >
                  <Video className="w-3 h-3 text-purple-600" />
                  <span>Video</span>
                </button>
                <button
                  type="button"
                  disabled={isUploadingMedia}
                  onClick={() => openMediaPicker('DOCUMENT')}
                  className="px-2 py-0.5 bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-800 border border-slate-200 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
                  title="Upload Document (PDF/DOC/XLS/PPT/TXT, max 25 MB)"
                >
                  <FileText className="w-3 h-3 text-amber-600" />
                  <span>Document</span>
                </button>
              </>
            )}

            {activeTab === 'message' && (
              <button
                type="button"
                onClick={() => setShowMediaGuidelines((prev) => !prev)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 border transition ${
                  showMediaGuidelines
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                }`}
                title="View Meta WhatsApp Cloud API media upload guidelines"
              >
                <Info className="w-3 h-3" />
                <span>Meta Guidelines</span>
              </button>
            )}

            {!waWindow.can_send_freeform && activeTab === 'message' && (
              <button
                type="button"
                onClick={() => setShowTemplateModal(true)}
                className="text-[10px] font-semibold text-rose-700 bg-rose-100/80 hover:bg-rose-100 px-2 py-0.5 rounded-md border border-rose-200 transition"
              >
                Window Closed · Send Template
              </button>
            )}
          </div>
        </div>

        {/* Meta Media Guidelines Panel */}
        {showMediaGuidelines && activeTab === 'message' && (
          <div className="mb-2 p-2.5 bg-white border border-emerald-200 rounded-xl text-[11px] text-slate-700 space-y-1.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Meta WhatsApp Cloud API Media Guidelines</span>
              </span>
              <button
                type="button"
                onClick={() => setShowMediaGuidelines(false)}
                className="p-0.5 rounded text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {(['IMAGE', 'VIDEO', 'DOCUMENT'] as MetaMediaType[]).map((key) => {
                const g = META_MEDIA_GUIDELINES[key];
                return (
                  <div key={key} className="p-2 bg-slate-50 rounded-lg border border-slate-200/80">
                    <div className="font-bold text-slate-800">{g.title}</div>
                    <div className="text-[10px] font-semibold text-emerald-700">{g.maxSizeLabel}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">{g.rules[0]}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Synchronous Send / Meta API Rejection Error */}
        {sendError && (
          <div className="mb-1.5 px-3 py-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-[11px] flex items-start justify-between gap-2 shadow-2xs">
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-bold text-rose-800">
                  {isAdmin ? sendError.badgeLabel : sendError.title}
                </div>
                <div className="text-rose-700 leading-snug mt-0.5">{sendError.explanation}</div>
                {sendError.action && (
                  <div className="text-[10px] text-rose-600 mt-0.5">{sendError.action}</div>
                )}
                {isAdmin && sendError.adminAction && (
                  <div className="text-[10px] text-amber-800 mt-0.5">
                    <strong>Admin note:</strong> {sendError.adminAction}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSendError(null)}
              className="p-0.5 text-rose-400 hover:text-rose-700 shrink-0"
              aria-label="Dismiss send error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Upload Validation Error */}
        {mediaUploadError && (
          <div className="mb-1.5 px-2.5 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-semibold flex items-center justify-between gap-2">
            <span>{mediaUploadError}</span>
            <button
              type="button"
              onClick={() => setMediaUploadError(null)}
              className="p-0.5 text-rose-400 hover:text-rose-700 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Selected / Processed Media Preview Chip */}
        {(selectedFile || uploadedMedia) && (
          <div className="mb-1.5 p-2 bg-white border border-emerald-200 rounded-xl space-y-1.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                {uploadedMedia?.media_type === 'IMAGE' ? (
                  <img
                    src={uploadedMedia.file_path}
                    alt={uploadedMedia.file_name}
                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : uploadedMedia?.media_type === 'VIDEO' ? (
                  <video
                    src={uploadedMedia.file_path}
                    controls
                    className="w-24 h-14 rounded-lg bg-black border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#008069] flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="font-semibold text-[#111b21] truncate">
                    {uploadedMedia?.file_name || selectedFile?.name}
                  </div>
                  <div className="text-[10px] text-[#667781] flex items-center gap-1.5">
                    {isUploadingMedia ? (
                      <span className="text-emerald-700 font-semibold">
                        Uploading &amp; optimizing for Meta WhatsApp...
                      </span>
                    ) : (
                      <>
                        <span>
                          {(((uploadedMedia?.file_size ?? selectedFile?.size) || 0) / 1024).toFixed(1)} KB
                        </span>
                        {uploadedMedia?.media_type && (
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-semibold">
                            {uploadedMedia.media_type}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={removeSelectedFile}
                className="p-1 rounded hover:bg-slate-100 text-slate-500 transition shrink-0"
                title="Remove attachment"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {uploadedMedia?.warning && (
              <div className="px-2 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-[10px]">
                <strong>Compatibility Warning:</strong> {uploadedMedia.warning}
              </div>
            )}

            {uploadedMedia?.notice && (
              <div className="px-2 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-[10px] flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
                <span>
                  <strong>WhatsApp Ready:</strong> {uploadedMedia.notice}
                </span>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          {/* Hidden File Input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,audio/*,video/*"
          />

          {/* Paperclip Attachment Button */}
          {activeTab === 'message' && (
            <button
              type="button"
              onClick={() => openMediaPicker(null)}
              disabled={!waWindow.can_send_freeform || isUploadingMedia}
              title="Attach image, video, document, or audio"
              className="w-9 h-9 flex items-center justify-center text-[#54656f] hover:text-[#111b21] hover:bg-black/5 rounded-full transition shrink-0 disabled:opacity-40"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          )}

          <div
            className={`flex-1 rounded-lg px-3 py-1.5 border transition ${
              activeTab === 'note'
                ? 'bg-amber-50/90 border-amber-200 focus-within:border-amber-400'
                : 'bg-white border-slate-200/80 focus-within:border-emerald-500'
            }`}
          >
            <textarea
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e as any);
                }
              }}
              placeholder={
                activeTab === 'note'
                  ? 'Write internal team note (@Rahul please check)...'
                  : waWindow.can_send_freeform
                  ? 'Type a message or caption'
                  : 'Waiting for customer reply to open 24h window — use Send Template above'
              }
              disabled={!waWindow.can_send_freeform && activeTab === 'message'}
              className="w-full max-h-24 bg-transparent border-0 text-[13px] text-[#111b21] focus:outline-none resize-none placeholder:text-[#667781] break-words [overflow-wrap:anywhere] leading-snug disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={
              (!inputText.trim() && !uploadedMedia && !selectedFile) ||
              isSending ||
              isUploadingMedia ||
              (!waWindow.can_send_freeform && activeTab === 'message')
            }
            className={`w-9 h-9 rounded-full text-white flex items-center justify-center transition shadow-xs disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${
              activeTab === 'note'
                ? 'bg-amber-600 hover:bg-amber-500'
                : 'bg-[#00a884] hover:bg-[#008f72]'
            }`}
            title={
              activeTab === 'note'
                ? 'Save internal note'
                : waWindow.can_send_freeform
                  ? 'Send WhatsApp message'
                  : 'Send button enables only after customer sends a message/reply within 24h'
            }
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
        contactPhone={conversation.contact.phone}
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
