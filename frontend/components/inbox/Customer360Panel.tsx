'use client';

import React, { useState } from 'react';
import { Conversation, Deal, Task } from '@/lib/types';
import {
  User,
  Phone,
  Mail,
  Building2,
  MapPin,
  Tag as TagIcon,
  Plus,
  Flame,
  CheckCircle2,
  Clock,
  Calendar,
  X,
  Briefcase,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { api } from '@/lib/apiClient';

interface Props {
  conversation: Conversation | null;
  customerData: any;
  onClose?: () => void;
  onOpenDealModal: () => void;
  onOpenTaskModal: () => void;
  onCompleteTask: (taskId: number) => Promise<void>;
  onOptStatusUpdated?: () => void;
}

export default function Customer360Panel({
  conversation,
  customerData,
  onClose,
  onOpenDealModal,
  onOpenTaskModal,
  onCompleteTask,
  onOptStatusUpdated,
}: Props) {
  const [activeTab, setActiveTab] = useState<'deals' | 'tasks'>('deals');
  const [updatingOpt, setUpdatingOpt] = useState(false);

  if (!conversation) return null;

  const contact = customerData || conversation.contact;
  const deals: Deal[] = contact.deals || [];
  const tasks: Task[] = contact.tasks || [];

  return (
    <div className="w-72 lg:w-80 bg-white border-l border-slate-200 flex flex-col h-full shrink-0 overflow-hidden text-xs">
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

        {/* 3. Contact Channels Metadata */}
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

        {/* 4. CRM Deals & Follow-ups */}
        <div className="flex flex-col">
          {/* Sub-Tabs */}
          <div className="flex border-b border-slate-100 text-xs font-bold bg-slate-50/50">
            <button
              onClick={() => setActiveTab('deals')}
              className={`flex-1 py-2.5 text-center transition border-b-2 text-[11px] ${
                activeTab === 'deals'
                  ? 'border-emerald-500 text-emerald-700 bg-white font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Deals ({deals.length})
            </button>
            <button
              onClick={() => setActiveTab('tasks')}
              className={`flex-1 py-2.5 text-center transition border-b-2 text-[11px] ${
                activeTab === 'tasks'
                  ? 'border-emerald-500 text-emerald-700 bg-white font-bold'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              Tasks ({tasks.length})
            </button>
          </div>

          {/* Tab Pane Body */}
          <div className="p-3 space-y-2.5">
            {activeTab === 'deals' ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Pipeline Deals
                  </span>
                  <button
                    onClick={onOpenDealModal}
                    className="text-[11px] text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Deal</span>
                  </button>
                </div>

                {deals.length === 0 ? (
                  <div className="p-3 text-center text-slate-400 text-[11px] bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No active deals yet.
                  </div>
                ) : (
                  deals.map((deal) => (
                    <div
                      key={deal.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white transition space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[11px] text-slate-900 truncate">
                          {deal.title}
                        </span>
                        <span className="text-[11px] font-extrabold text-emerald-600 shrink-0">
                          ₹{Number(deal.value).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span className="bg-slate-200/70 px-1.5 py-0.2 rounded font-medium truncate max-w-[120px]">
                          {deal.stage?.name || 'In Pipeline'}
                        </span>
                        <span className="capitalize font-semibold text-slate-700">
                          {deal.status}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Follow-up Tasks
                  </span>
                  <button
                    onClick={onOpenTaskModal}
                    className="text-[11px] text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Task</span>
                  </button>
                </div>

                {tasks.length === 0 ? (
                  <div className="p-3 text-center text-slate-400 text-[11px] bg-slate-50 rounded-xl border border-dashed border-slate-200">
                    No pending follow-ups.
                  </div>
                ) : (
                  tasks.map((task) => (
                    <div
                      key={task.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white transition flex items-start justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-[11px] text-slate-900 truncate">
                          {task.title}
                        </div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1 truncate">
                          <Calendar className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                          <span className="truncate">
                            {task.due_date
                              ? new Date(task.due_date).toLocaleDateString()
                              : 'No date'}
                          </span>
                          <span className="uppercase text-[8px] font-bold text-amber-700 bg-amber-50 px-1 rounded shrink-0">
                            {task.type}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => onCompleteTask(task.id)}
                        title="Mark Done"
                        className="text-slate-300 hover:text-emerald-600 transition p-1 shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
