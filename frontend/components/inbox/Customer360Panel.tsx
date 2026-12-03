'use client';

import React, { useState } from 'react';
import { Conversation } from '@/lib/types';
import {
  User,
  Phone,
  Mail,
  MapPin,
  Flame,
  X,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { api } from '@/lib/apiClient';

interface Props {
  conversation: Conversation | null;
  customerData: any;
  onClose?: () => void;
  onOptStatusUpdated?: () => void;
}

export default function Customer360Panel({
  conversation,
  customerData,
  onClose,
  onOptStatusUpdated,
}: Props) {
  const [updatingOpt, setUpdatingOpt] = useState(false);

  if (!conversation) return null;

  const contact = customerData || conversation.contact;

  return (
    <div className="w-full lg:w-80 bg-white border-l border-slate-200 flex flex-col h-full shrink-0 overflow-hidden text-xs">
      {/* 1. Compact Header Bar */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
        <div className="flex items-center gap-1.5 font-bold text-slate-800 text-xs">
          <User className="w-3.5 h-3.5 text-emerald-600" />
          <span>Customer 360</span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            title="Hide Customer Panel"
            className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-lg transition"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {/* 2. Compact Profile Card */}
        <div className="p-4 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-emerald-600 to-teal-500 text-white font-extrabold text-base flex items-center justify-center shadow-sm shrink-0">
            {contact.name.charAt(0)}
          </div>

          <h3 className="mt-2 font-bold text-slate-900 text-sm truncate max-w-[220px]">
            {contact.name}
          </h3>
          <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
            {contact.company || 'Individual Contact'}
          </p>

          {/* Lead Score & Category Badges */}
          <div className="mt-2 flex items-center gap-1.5 flex-wrap justify-center">
            <div className="px-2.5 py-0.5 bg-amber-50 border border-amber-200 rounded-full text-[10px] font-bold text-amber-700 flex items-center gap-1">
              <Flame className="w-3 h-3 text-amber-500 shrink-0" />
              <span>Score: {contact.lead_score || 20}/100</span>
            </div>
            <span
              className={`text-[9px] uppercase font-extrabold px-2 py-0.5 rounded-full ${
                contact.lead_category === 'hot'
                  ? 'bg-rose-100 text-rose-800'
                  : contact.lead_category === 'warm'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {contact.lead_category || 'Warm'}
            </span>
          </div>
        </div>

        {/* 3. Contact Channels Metadata & Consent */}
        <div className="p-3.5 space-y-2 text-[11px]">
          <div className="flex items-center gap-2 text-slate-600">
            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-mono font-medium">{contact.phone}</span>
          </div>

          {contact.email && (
            <div className="flex items-center gap-2 text-slate-600">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{contact.email}</span>
            </div>
          )}

          {contact.location && (
            <div className="flex items-center gap-2 text-slate-600">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{contact.location}</span>
            </div>
          )}

          {/* Tags */}
          {contact.tags && contact.tags.length > 0 && (
            <div className="pt-1 flex flex-wrap gap-1">
              {contact.tags.map((t: any) => (
                <span
                  key={t.id}
                  className="text-[9px] font-semibold px-2 py-0.5 rounded-md text-slate-700 bg-slate-100 border border-slate-200"
                >
                  #{t.name}
                </span>
              ))}
            </div>
          )}

          {/* WhatsApp Broadcast Consent Toggle */}
          <div className="pt-2 mt-1 border-t border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {contact.opt_in_status === 'opted_out' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200">
                  <ShieldOff className="w-3 h-3" />
                  <span>Opted Out</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Opted In</span>
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={updatingOpt}
              onClick={async () => {
                const next = contact.opt_in_status === 'opted_out' ? 'opted_in' : 'opted_out';
                setUpdatingOpt(true);
                try {
                  await api.put(`/contacts/${contact.id}/opt-status`, {
                    opt_in_status: next,
                    opt_out_reason: next === 'opted_out' ? 'Marked opted out in Inbox' : undefined,
                  });
                  onOptStatusUpdated?.();
                } catch (err: any) {
                  alert(err.message || 'Failed to update opt-in status');
                } finally {
                  setUpdatingOpt(false);
                }
              }}
              className="text-[10px] font-bold text-slate-600 hover:text-slate-900 underline disabled:opacity-50"
            >
              {updatingOpt
                ? 'Saving...'
                : contact.opt_in_status === 'opted_out'
                ? 'Re-Opt In'
                : 'Opt Out'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
