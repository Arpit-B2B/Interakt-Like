'use client';

import React from 'react';
import { X, CheckCheck, Check, AlertCircle, Clock, Info, ShieldCheck, FileText, Smartphone } from 'lucide-react';
import { Message } from '@/lib/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  message: Message | null;
  contactName?: string;
  contactPhone?: string;
}

export default function MessageInfoModal({
  isOpen,
  onClose,
  message,
  contactName = 'Customer',
  contactPhone = '',
}: Props) {
  if (!isOpen || !message) return null;

  const isInbound = message.direction === 'inbound';
  const meta = message.metadata || {};
  const error = meta.error;
  const isFailed = message.status === 'failed' || !!error;
  const isRead = message.status === 'read';
  const isDelivered = message.status === 'delivered' || isRead;
  const isSent = message.status === 'sent' || isDelivered;

  const sentTime = message.created_at ? new Date(message.created_at).toLocaleString() : '-';
  const deliveredTime = meta.delivered_at
    ? new Date(meta.delivered_at).toLocaleString()
    : isDelivered && !isRead
    ? 'Delivered to phone'
    : isRead
    ? 'Delivered'
    : '-';
  const readTime = meta.read_at
    ? new Date(meta.read_at).toLocaleString()
    : isRead
    ? 'Read by recipient'
    : '-';
  const failedTime = meta.failed_at ? new Date(meta.failed_at).toLocaleString() : sentTime;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
              <Info className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Message Info</h3>
              <p className="text-[11px] text-slate-500">
                WhatsApp Cloud API delivery receipts and audit logs
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Message Preview Bubble */}
          <div>
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
              Message Content ({message.message_type})
            </div>
            <div
              className={`p-3.5 rounded-2xl border ${
                isInbound
                  ? 'bg-slate-50 border-slate-200 text-slate-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-950'
              }`}
            >
              {meta.template_name && (
                <div className="font-bold text-[11px] text-emerald-800 pb-1 mb-1 border-b border-emerald-200/60 flex items-center justify-between">
                  <span>Template: {meta.template_name}</span>
                  <span className="uppercase text-[9px] bg-emerald-100 px-1.5 py-0.2 rounded font-mono">
                    {meta.template_language || 'en_US'}
                  </span>
                </div>
              )}
              <p className="whitespace-pre-wrap leading-relaxed">{message.message}</p>
              <div className="mt-1 text-right text-[10px] text-slate-400">
                {new Date(message.created_at).toLocaleTimeString()}
              </div>
            </div>
          </div>

          {/* Delivery Status Card */}
          {isFailed ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-2">
              <div className="flex items-center gap-2 font-bold text-rose-800 text-xs">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Message Failed to Deliver</span>
              </div>
              <p className="text-xs text-rose-700 leading-relaxed">
                {error?.message || 'Meta rejected or failed to deliver this message.'}
              </p>

              {error?.code && (
                <div className="p-2.5 bg-white/80 rounded-xl border border-rose-100 space-y-1 font-mono text-[11px]">
                  <div className="text-slate-600 font-semibold">
                    Meta Error Code: <span className="text-rose-700 font-bold">#{error.code}</span>
                  </div>
                  {error.title && (
                    <div className="text-slate-600 font-semibold">
                      Reason: <span className="text-slate-800 font-normal">{error.title}</span>
                    </div>
                  )}
                  {error.details && (
                    <div className="text-slate-500 text-[10px] whitespace-pre-wrap break-all">
                      {error.details}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-1 text-[11px] text-rose-900 font-sans">
                💡 <strong>How to fix:</strong>{' '}
                {error?.code === 131053
                  ? String(error?.details || '').includes('mediaEngineStatus') ||
                    String(meta?.mime_type || '').startsWith('video/')
                    ? 'Meta failed to process this media file (#131053). For WhatsApp videos, use an MP4 encoded with H.264 Baseline/Main profile, yuv420p, AAC audio (or no audio), ≤1080p resolution, and max 16 MB (4K/High-profile MP4s fail Meta scrutiny).'
                    : 'Meta failed to download or validate the header media (#131053). Upload a fresh Image/PDF/Video file or verify the media URL is publicly accessible.'
                  : error?.code === 131058
                  ? "Select an approved custom business template (such as 'order_status_update') instead of 'hello_world'."
                  : error?.code === 131047
                  ? 'The 24h window has closed. Send an approved template message to re-engage the customer.'
                  : 'Verify the customer phone number and ensure your WhatsApp account is in good standing.'}
              </div>
            </div>
          ) : (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                WhatsApp Delivery Timeline
              </div>

              {/* Status Timeline Items */}
              <div className="space-y-2.5">
                {/* Read */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCheck className={`w-4 h-4 ${isRead ? 'text-[#53bdeb]' : 'text-slate-300'}`} />
                    <span className={isRead ? 'font-bold text-slate-800' : 'text-slate-400'}>
                      Read by Recipient
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">{readTime}</span>
                </div>

                {/* Delivered */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCheck className={`w-4 h-4 ${isDelivered ? 'text-emerald-600' : 'text-slate-300'}`} />
                    <span className={isDelivered ? 'font-bold text-slate-800' : 'text-slate-400'}>
                      Delivered to Phone
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">{deliveredTime}</span>
                </div>

                {/* Sent */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Check className={`w-4 h-4 ${isSent ? 'text-slate-600' : 'text-slate-300'}`} />
                    <span className={isSent ? 'font-bold text-slate-800' : 'text-slate-400'}>
                      Dispatched by Meta
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500">{sentTime}</span>
                </div>
              </div>
            </div>
          )}

          {/* Metadata & Technical Info */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-[11px]">
            <div className="flex items-center justify-between text-slate-600">
              <span>Recipient:</span>
              <span className="font-semibold text-slate-900">
                {contactName} ({contactPhone})
              </span>
            </div>
            {message.meta_message_id && (
              <div className="flex items-start justify-between gap-2 text-slate-600">
                <span className="shrink-0">WhatsApp ID:</span>
                <span className="font-mono text-[10px] text-slate-800 break-all text-right">
                  {message.meta_message_id}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-slate-600">
              <span>Direction:</span>
              <span className="capitalize font-semibold text-slate-900">
                {message.direction}
              </span>
            </div>
            {meta.is_edited && (
              <div className="flex items-center justify-between text-amber-700 font-semibold">
                <span>Edited:</span>
                <span>Yes ({meta.edited_at ? new Date(meta.edited_at).toLocaleTimeString() : 'Recently'})</span>
              </div>
            )}
            {meta.is_deleted && (
              <div className="flex items-center justify-between text-rose-700 font-semibold">
                <span>Deleted for everyone:</span>
                <span>
                  {meta.deleted_by ? `By ${meta.deleted_by}` : 'Yes'}
                  {meta.deleted_at ? ` (${new Date(meta.deleted_at).toLocaleTimeString()})` : ''}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
