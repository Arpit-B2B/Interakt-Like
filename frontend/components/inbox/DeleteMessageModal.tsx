'use client';

import React, { useState } from 'react';
import { X, Trash2, Users, User, AlertTriangle } from 'lucide-react';
import { Message } from '@/lib/types';
import ModalPortal from '@/components/ui/ModalPortal';

export type DeleteMessageScope = 'everyone' | 'me';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  message: Message | null;
  onConfirmDelete: (messageId: number, scope: DeleteMessageScope) => Promise<void>;
}

export default function DeleteMessageModal({
  isOpen,
  onClose,
  message,
  onConfirmDelete,
}: Props) {
  const [deletingScope, setDeletingScope] = useState<DeleteMessageScope | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !message) return null;

  const isOutbound = message.direction !== 'inbound';
  const isWhatsAppMessage = !message.is_internal_note && Boolean(message.meta_message_id);

  const handleDelete = async (scope: DeleteMessageScope) => {
    setDeletingScope(scope);
    setError(null);
    try {
      await onConfirmDelete(message.id, scope);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to delete message');
    } finally {
      setDeletingScope(null);
    }
  };

  return (
    <ModalPortal onBackdropClick={() => { if (deletingScope === null) onClose(); }}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-rose-100 text-rose-700 rounded-xl">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Delete Message</h3>
              <p className="text-[11px] text-slate-500">Choose how you want to delete this message</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deletingScope !== null}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs overflow-y-auto">
          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-semibold">
              {error}
            </div>
          )}

          {/* Message Preview */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              {message.is_internal_note
                ? 'Internal Note'
                : isOutbound
                ? 'Outbound Message'
                : 'Inbound Message'}
            </div>
            <p className="line-clamp-3 whitespace-pre-wrap break-words leading-relaxed text-slate-800">
              {message.message || '[Attachment]'}
            </p>
          </div>

          {isWhatsAppMessage && (
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2 text-[11px] text-amber-800 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>WhatsApp Cloud API Note:</strong> Meta&apos;s Cloud API does not support unsending already-sent messages from the customer&apos;s WhatsApp phone. <strong>Delete for everyone</strong> removes it for all agents in this CRM workspace.
              </span>
            </div>
          )}

          {/* Action Choices */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={deletingScope !== null}
              onClick={() => handleDelete('everyone')}
              className="w-full p-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-left transition flex items-start gap-3 disabled:opacity-50"
            >
              <Users className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="font-bold text-rose-800">
                  {deletingScope === 'everyone' ? 'Deleting for everyone...' : 'Delete for everyone'}
                </div>
                <div className="text-[11px] text-rose-700/80 mt-0.5">
                  Replaces this message with &ldquo;This message was deleted&rdquo; for all team members in the shared inbox.
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={deletingScope !== null}
              onClick={() => handleDelete('me')}
              className="w-full p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left transition flex items-start gap-3 disabled:opacity-50"
            >
              <User className="w-4 h-4 text-slate-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="font-bold text-slate-800">
                  {deletingScope === 'me' ? 'Deleting for you...' : 'Delete for me'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Hides this message only from your view. Other team members will still see it.
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            disabled={deletingScope !== null}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
