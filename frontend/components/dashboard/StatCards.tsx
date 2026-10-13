'use client';

import React from 'react';
import { DashboardStats } from '@/lib/types';
import { MessageSquare, Users, DollarSign, Clock, CheckCircle2, Target } from 'lucide-react';

interface Props {
  stats: DashboardStats | null;
}

export default function StatCards({ stats }: Props) {
  if (!stats) return null;

  const cards = [
    {
      label: 'Active WhatsApp Chats',
      value: stats.conversations.active,
      sub: `${stats.conversations.unread} unread waiting for reply`,
      icon: MessageSquare,
      color: 'emerald',
      bg: 'bg-emerald-50',
      text: 'text-emerald-600',
    },
    {
      label: 'New Leads',
      value: stats.crm.leads,
      sub: `${stats.crm.customers} converted customers`,
      icon: Users,
      color: 'blue',
      bg: 'bg-blue-50',
      text: 'text-blue-600',
    },
    {
      label: 'Pipeline Value',
      value: `₹${(stats.crm.pipeline_value / 100000).toFixed(1)}L`,
      sub: `₹${(stats.crm.won_revenue / 100000).toFixed(1)}L closed won`,
      icon: DollarSign,
      color: 'purple',
      bg: 'bg-purple-50',
      text: 'text-purple-600',
    },
    {
      label: 'Avg First Response',
      value: stats.metrics.avg_response_time,
      sub: `${stats.metrics.conversion_rate} lead to deal conversion`,
      icon: Clock,
      color: 'amber',
      bg: 'bg-amber-50',
      text: 'text-amber-600',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
      {cards.map((c, i) => {
        const Icon = c.icon;
        return (
          <div
            key={i}
            className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{c.label}</span>
              <div className={`p-2.5 rounded-xl ${c.bg}`}>
                <Icon className={`w-4 h-4 ${c.text}`} />
              </div>
            </div>

            <div className="mt-4">
              <div className="text-2xl font-extrabold text-slate-900 tracking-tight">{c.value}</div>
              <div className="mt-1 text-xs text-slate-500">{c.sub}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}