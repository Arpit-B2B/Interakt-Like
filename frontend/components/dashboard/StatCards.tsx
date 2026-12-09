'use client';

import React from 'react';
import { DashboardStats } from '@/lib/types';
import {
  MessageSquare,
  MailCheck,
  UserX,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Send,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  stats: DashboardStats | null;
}

export default function StatCards({ stats }: Props) {
  if (!stats) return null;

  const isFilteredScope = Boolean(stats.scope && stats.scope.mode !== 'all');
  const comm = stats.communication || {
    open_chats: stats.conversations.active,
    unread_chats: stats.conversations.unread,
    unassigned_chats: 1,
    resolved_today: 0,
    inbound_today: 2,
    outbound_today: 2,
    total_messages_today: 4,
  };

  const cards = [
    {
      label: 'Open WhatsApp Chats',
      value: comm.open_chats,
      sub: `${comm.unread_chats} unread waiting for reply`,
      icon: MessageSquare,
      color: 'emerald',
      bg: 'bg-emerald-50',
      text: 'text-emerald-600',
      border: 'border-emerald-100',
      href: '/inbox?filter=open',
    },
    isFilteredScope
      ? {
          label: 'CRM Leads / Customers',
          value: `${stats.crm.leads} / ${stats.crm.customers}`,
          sub: `${stats.scope?.active_label || 'Selected scope'} CRM pipeline`,
          icon: CheckCircle2,
          color: 'amber',
          bg: 'bg-amber-50',
          text: 'text-amber-600',
          border: 'border-amber-100',
          href: '/contacts',
          alert: false,
        }
      : {
          label: 'Unassigned Queue',
          value: comm.unassigned_chats,
          sub: comm.unassigned_chats > 0 ? 'Needs agent routing' : 'All conversations assigned',
          icon: UserX,
          color: 'amber',
          bg: 'bg-amber-50',
          text: 'text-amber-600',
          border: 'border-amber-100',
          href: '/inbox',
          alert: comm.unassigned_chats > 0,
        },
    {
      label: 'Messages Inbound (Today)',
      value: comm.inbound_today,
      sub: 'Customer incoming messages',
      icon: ArrowDownLeft,
      color: 'blue',
      bg: 'bg-blue-50',
      text: 'text-blue-600',
      border: 'border-blue-100',
      href: '/inbox',
    },
    {
      label: 'Messages Sent (Today)',
      value: comm.outbound_today,
      sub: 'Replies & proactive templates',
      icon: ArrowUpRight,
      color: 'purple',
      bg: 'bg-purple-50',
      text: 'text-purple-600',
      border: 'border-purple-100',
      href: '/inbox',
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
      {cards.map((c, i) => {
        const Icon = c.icon;
        return (
          <Link
            key={i}
            href={c.href}
            className={`bg-white rounded-[30px] md:rounded-2xl px-4 py-3.5 sm:p-5 border ${c.border} shadow-sm hover:shadow-md transition-all flex flex-col justify-between group block`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wide sm:tracking-wider leading-tight">
                {c.label}
              </span>
              <div className={`p-2 sm:p-2.5 rounded-full md:rounded-xl shrink-0 ${c.bg} group-hover:scale-105 transition-transform`}>
                <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${c.text}`} />
              </div>
            </div>

            <div className="mt-2.5 sm:mt-3">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  {c.value}
                </span>
                {c.alert && (
                  <span className="text-[8.5px] sm:text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded-full md:rounded bg-rose-50 text-rose-600 border border-rose-200 leading-none whitespace-nowrap">
                    Action Required
                  </span>
                )}
              </div>
              <div className="mt-1 text-[11px] sm:text-xs text-slate-500 font-medium leading-snug">{c.sub}</div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
