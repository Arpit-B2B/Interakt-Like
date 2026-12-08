'use client';

import React, { useState, useEffect } from 'react';
import { X, Edit3, Check } from 'lucide-react';
import { Message } from '@/lib/types';
import ModalPortal from '@/components/ui/ModalPortal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  message: Message | null;
  onSave: (messageId: number, newText: string) => Promise<void>;
}

export default function EditMessageModal({ isOpen, onClose, message, onSave }: Props) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (message) {
      setText(message.message || '');
      setError(null);
    }
  }, [message]);

  if (!isOpen || !message) return null;

  const handleSave = async () => {
    if (!text.trim()) {
      setError('Message cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(message.id, text.trim());
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to edit message');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal onBackdropClick={() => { if (!saving) onClose(); }}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Edit Message</h3>
              <p className="text-[11px] text-slate-500">Update your sent message content</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto">
          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          <label className="block text-xs font-bold text-slate-700">Message Text</label>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none leading-relaxed"
            placeholder="Type updated message..."
          />
          <div className="text-[10px] text-slate-400 text-right">
            Messages will display an <em>(edited)</em> badge.
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !text.trim()}
            onClick={handleSave}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Edit'}</span>
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
