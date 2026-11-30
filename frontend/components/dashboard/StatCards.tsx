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
    {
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
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((c, i) => {
        const Icon = c.icon;
        return (
          <Link
            key={i}
            href={c.href}
            className={`bg-white rounded-2xl p-5 border ${c.border} shadow-sm hover:shadow-md transition-all flex flex-col justify-between group block`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                {c.label}
              </span>
              <div className={`p-2.5 rounded-xl ${c.bg} group-hover:scale-105 transition-transform`}>
                <Icon className={`w-4 h-4 ${c.text}`} />
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 tracking-tight">
                  {c.value}
                </span>
                {c.alert && (
                  <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200">
                    Action Required
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500 font-medium">{c.sub}</div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
