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
  Briefcase,
  Calendar,
} from 'lucide-react';

interface Props {
  conversation: Conversation | null;
  customerData: any;
  onOpenDealModal: () => void;
  onOpenTaskModal: () => void;
  onCompleteTask: (taskId: number) => Promise<void>;
}

export default function Customer360Panel({
  conversation,
  customerData,
  onOpenDealModal,
  onOpenTaskModal,
  onCompleteTask,
}: Props) {
  const [activeTab, setActiveTab] = useState<'deals' | 'tasks'>('deals');

  if (!conversation) return null;

  const contact = customerData || conversation.contact;
  const deals: Deal[] = contact.deals || [];
  const tasks: Task[] = contact.tasks || [];

  return (
    <div className="w-80 md:w-96 bg-white border-l border-slate-200 flex flex-col h-full shrink-0 overflow-y-auto">
      {/* 1. Header Profile */}
      <div className="p-6 border-b border-slate-100 flex flex-col items-center text-center">
        <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 text-white font-extrabold text-xl flex items-center justify-center shadow-md">
          {contact.name.charAt(0)}
        </div>

        <h3 className="mt-3 font-bold text-slate-900 text-base">{contact.name}</h3>
        <p className="text-xs text-slate-500">{contact.company || 'Individual Contact'}</p>

        {/* Lead Score Badge */}
        <div className="mt-3 flex items-center gap-2">
          <div className="px-3 py-1 bg-amber-50 border border-amber-200 rounded-full text-xs font-bold text-amber-700 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            <span>Lead Score: {contact.lead_score || 20} / 100</span>
          </div>
          <span className="text-[10px] uppercase font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
            {contact.lead_category || 'Warm'}
          </span>
        </div>
      </div>

      {/* 2. Contact CRM Metadata */}
      <div className="p-5 border-b border-slate-100 space-y-3 text-xs">
        <div className="flex items-center gap-2.5 text-slate-600">
          <Phone className="w-4 h-4 text-slate-400 shrink-0" />
          <span className="font-mono">{contact.phone}</span>
        </div>

        {contact.email && (
          <div className="flex items-center gap-2.5 text-slate-600">
            <Mail className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">{contact.email}</span>
          </div>
        )}

        {contact.location && (
          <div className="flex items-center gap-2.5 text-slate-600">
            <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
            <span>{contact.location}</span>
          </div>
        )}

        {/* Tags */}
        <div className="pt-2 flex flex-wrap gap-1.5">
          {contact.tags?.map((t: any) => (
            <span
              key={t.id}
              className="text-[10px] font-semibold px-2 py-0.5 rounded-md text-slate-700 bg-slate-100 border border-slate-200"
            >
              #{t.name}
            </span>
          ))}
        </div>
      </div>

      {/* 3. CRM Deals & Follow-ups Tabs */}
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex border-b border-slate-100 text-xs font-bold">
          <button
            onClick={() => setActiveTab('deals')}
            className={`flex-1 py-3 text-center transition border-b-2 ${
              activeTab === 'deals'
                ? 'border-emerald-500 text-emerald-600'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            Deals ({deals.length})
          </button>
          <button
            onClick={() => setActiveTab('tasks')}
            className={`flex-1 py-3 text-center transition border-b-2 ${
              activeTab === 'tasks'
                ? 'border-emerald-500 text-emerald-600'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
          >
            Follow-ups ({tasks.length})
          </button>
        </div>

        <div className="flex-1 p-4 overflow-y-auto space-y-3">
          {activeTab === 'deals' ? (
            <>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Sales Pipeline Deals</span>
                <button
                  onClick={onOpenDealModal}
                  className="text-xs text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Deal</span>
                </button>
              </div>

              {deals.length === 0 ? (
                <div className="p-4 text-center text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  No active deals yet. Convert this conversation into a sales opportunity.
                </div>
              ) : (
                deals.map((deal) => (
                  <div
                    key={deal.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white transition space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-900">{deal.title}</span>
                      <span className="text-xs font-extrabold text-emerald-600">
                        ₹{Number(deal.value).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="bg-slate-200/70 px-2 py-0.5 rounded font-medium">
                        {deal.stage?.name || 'In Pipeline'}
                      </span>
                      <span className="capitalize font-semibold text-slate-700">{deal.status}</span>
                    </div>
                  </div>
                ))
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Scheduled Follow-ups</span>
                <button
                  onClick={onOpenTaskModal}
                  className="text-xs text-blue-600 hover:text-blue-700 font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Task</span>
                </button>
              </div>

              {tasks.length === 0 ? (
                <div className="p-4 text-center text-slate-400 text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  No pending follow-ups scheduled.
                </div>
              ) : (
                tasks.map((task) => (
                  <div
                    key={task.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white transition flex items-start justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="font-semibold text-xs text-slate-900">{task.title}</div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>
                          {task.due_date ? new Date(task.due_date).toLocaleDateString() : 'No due date'}
                        </span>
                        <span className="uppercase text-[9px] font-bold text-amber-600 bg-amber-50 px-1 rounded">
                          {task.type}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={() => onCompleteTask(task.id)}
                      title="Mark Done"
                      className="text-slate-300 hover:text-emerald-600 transition p-1"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}