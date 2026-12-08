'use client';

import React from 'react';
import { X, CheckCheck, Check, AlertCircle } from 'lucide-react';
import { Message } from '@/lib/types';
import { formatDateTimeInAppTz, formatTimeInAppTz } from '@/lib/dateFormat';
import { resolveWhatsAppError } from '@/lib/whatsappErrors';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser } from '@/lib/department';
import ModalPortal from '@/components/ui/ModalPortal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  message: Message | null;
  contactName?: string;
  contactPhone?: string;
}

function formatMessageInfoTime(value?: string | null): string {
  if (!value) return '—';
  const formatted = formatDateTimeInAppTz(value, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return formatted || '—';
}

export default function MessageInfoModal({
  isOpen,
  onClose,
  message,
  contactPhone,
}: Props) {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  if (!isOpen || !message) return null;

  const isInbound = message.direction === 'inbound';
  const meta = message.metadata || {};
  const error = meta.error;
  const isFailed = message.status === 'failed' || Boolean(error);
  const resolvedError = isFailed && error ? resolveWhatsAppError(error) : null;
  const isRead = message.status === 'read';
  const isDelivered = message.status === 'delivered' || isRead;

  const sentTime = formatMessageInfoTime(meta.sent_at || message.created_at);
  const deliveredTime = meta.delivered_at
    ? formatMessageInfoTime(meta.delivered_at)
    : isDelivered
      ? 'Delivered'
      : '—';
  const readTime = meta.read_at
    ? formatMessageInfoTime(meta.read_at)
    : isRead
      ? 'Read'
      : '—';
  const failedTime = formatMessageInfoTime(meta.failed_at || message.created_at);

  const bubbleTime = message.created_at
    ? formatTimeInAppTz(message.created_at, {
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

  const fallbackMediaLabel =
    message.attachments && message.attachments.length > 0
      ? `[${message.message_type ? message.message_type.charAt(0).toUpperCase() + message.message_type.slice(1) : 'Media'} attachment]`
      : `[${message.message_type || 'Message'}]`;

  const displayBody = message.message?.trim() ? message.message : fallbackMediaLabel;

  return (
    <ModalPortal
      onBackdropClick={onClose}
      backdropClassName="bg-slate-900/50 backdrop-blur-xs"
    >
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-slate-200 overflow-hidden max-h-[90dvh] overflow-y-auto">
        {/* Minimal WhatsApp-style Header */}
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Message info</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            aria-label="Close message info"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Message Preview + Minimal Delivery Timestamps */}
        <div className="p-4 space-y-4">
          {/* Message Bubble */}
          <div className="bg-[#efeae2] rounded-xl p-3 flex flex-col">
            <div
              className={`max-w-[92%] px-3 py-2 rounded-xl shadow-xs text-[13px] leading-relaxed ${
                isInbound
                  ? 'self-start bg-white text-slate-900 rounded-tl-xs'
                  : 'self-end bg-[#d9fdd3] text-slate-900 rounded-tr-xs'
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{displayBody}</p>
              <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500">
                <span>{bubbleTime}</span>
                {!isInbound && (
                  isFailed ? (
                    <AlertCircle className="w-3 h-3 text-rose-500" />
                  ) : isRead ? (
                    <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                  ) : isDelivered ? (
                    <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-slate-400" />
                  )
                )}
              </div>
            </div>
          </div>

          {/* Read / Delivered / Sent Times */}
          {isInbound ? (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl bg-slate-50/50 text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <span className="font-medium text-slate-700">Received</span>
                <span className="text-slate-500">{sentTime}</span>
              </div>
            </div>
          ) : isFailed ? (
            <div className="divide-y divide-rose-200/70 border border-rose-200 rounded-xl bg-rose-50/60 text-xs overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-rose-100/50">
                <div className="flex items-center gap-2 font-semibold text-rose-800 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="truncate">
                    {resolvedError ? resolvedError.title : 'Not delivered'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isAdmin && resolvedError?.code && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-200/70 text-rose-800 font-mono text-[10px] font-bold">
                      #{resolvedError.code}
                    </span>
                  )}
                  <span className="text-[11px] text-rose-600">{failedTime}</span>
                </div>
              </div>

              <div className="px-3.5 py-2.5 space-y-1.5 text-[11px]">
                <p className="text-rose-800 font-medium leading-relaxed">
                  {resolvedError?.explanation ||
                    error?.message ||
                    'Meta WhatsApp Cloud API could not deliver this message.'}
                </p>

                {resolvedError?.isNonWhatsApp && contactPhone && (
                  <p className="text-[10px] text-rose-700 font-mono">
                    Recipient number: {contactPhone}
                  </p>
                )}

                {resolvedError?.action && (
                  <div className="p-2 rounded-lg bg-white/80 border border-rose-200/70 text-[11px] text-slate-700 leading-relaxed">
                    <span className="font-semibold text-slate-800">What you can do: </span>
                    {resolvedError.action}
                  </div>
                )}

                {isAdmin && resolvedError?.adminAction && (
                  <div className="p-2 rounded-lg bg-amber-50/90 border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
                    <span className="font-semibold">Admin note: </span>
                    {resolvedError.adminAction}
                  </div>
                )}
              </div>

              {isAdmin &&
                (resolvedError?.code ||
                  resolvedError?.subcode ||
                  resolvedError?.rawMessage ||
                  resolvedError?.rawDetails) && (
                  <div className="px-3.5 py-2 bg-white/60 text-[10px] font-mono text-slate-500 space-y-0.5">
                    <div>
                      Meta diagnostics:
                      {resolvedError.code ? ` code=${resolvedError.code}` : ''}
                      {resolvedError.subcode ? ` subcode=${resolvedError.subcode}` : ''}
                      {resolvedError.rawTitle ? ` (${resolvedError.rawTitle})` : ''}
                    </div>
                    {(resolvedError.rawDetails || resolvedError.rawMessage) && (
                      <div className="break-words text-slate-500">
                        {resolvedError.rawDetails || resolvedError.rawMessage}
                      </div>
                    )}
                  </div>
                )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl bg-slate-50/50 text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCheck
                    className={`w-4 h-4 ${isRead ? 'text-[#53bdeb]' : 'text-slate-300'}`}
                  />
                  <span className={isRead ? 'font-medium text-slate-800' : 'text-slate-400'}>
                    Read
                  </span>
                </div>
                <span className="text-slate-500">{readTime}</span>
              </div>

              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCheck
                    className={`w-4 h-4 ${isDelivered ? 'text-slate-500' : 'text-slate-300'}`}
                  />
                  <span className={isDelivered ? 'font-medium text-slate-800' : 'text-slate-400'}>
                    Delivered
                  </span>
                </div>
                <span className="text-slate-500">{deliveredTime}</span>
              </div>

              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-slate-500" />
                  <span className="font-medium text-slate-800">Sent</span>
                </div>
                <span className="text-slate-500">{sentTime}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
