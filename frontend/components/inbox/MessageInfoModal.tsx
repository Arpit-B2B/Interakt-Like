'use client';

import React from 'react';
import { X, CheckCheck, Check, AlertCircle } from 'lucide-react';
import { Message } from '@/lib/types';
import { formatDateTimeInAppTz, formatTimeInAppTz } from '@/lib/dateFormat';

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
}: Props) {
  if (!isOpen || !message) return null;

  const isInbound = message.direction === 'inbound';
  const meta = message.metadata || {};
  const error = meta.error;
  const isFailed = message.status === 'failed' || Boolean(error);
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
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-sm shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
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
            <div className="divide-y divide-slate-100 border border-rose-200/80 rounded-xl bg-rose-50/50 text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 font-medium text-rose-700">
                  <AlertCircle className="w-4 h-4 text-rose-500" />
                  <span>Not delivered</span>
                </div>
                <span className="text-rose-600">{failedTime}</span>
              </div>
              {error?.message && (
                <div className="px-3.5 py-2 text-[11px] text-rose-700">
                  {error.message}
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
    </div>
  );
}
