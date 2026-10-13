'use client';

import React, { useEffect, useState } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import RevenueRiskCard from '@/components/dashboard/RevenueRiskCard';
import StatCards from '@/components/dashboard/StatCards';
import { api } from '@/lib/apiClient';
import { DashboardStats, RevenueRiskData } from '@/lib/types';
import { MessageSquare, ArrowRight, Clock, Flame, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [revenueRisk, setRevenueRisk] = useState<RevenueRiskData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get<DashboardStats>('/dashboard/stats').catch(() => null),
      api.get<RevenueRiskData>('/dashboard/revenue-risk').catch(() => null),
    ]).then(([statsRes, riskRes]) => {
      if (statsRes) setStats(statsRes);
      if (riskRes) setRevenueRisk(riskRes);
      setLoading(false);
    });
  }, []);

  return (
    <AppLayout
      title="Executive Sales Dashboard"
      subtitle="Real-time WhatsApp conversations, revenue tracking, and risk intelligence"
    >
      <div className="space-y-6">
        {/* Flagship Revenue Intelligence Card */}
        <RevenueRiskCard data={revenueRisk} />

        {/* High-level KPI Metric Cards */}
        <StatCards stats={stats} />

        {/* Secondary Grid: Pipeline Summary & Quick Actions */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Quick Actions & High Intent Leads */}
          <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-rose-500" />
                <h3 className="font-bold text-sm text-slate-900">Recent High-Intent WhatsApp Opportunities</h3>
              </div>
              <a href="/inbox" className="text-xs font-bold text-emerald-600 hover:text-emerald-700 flex items-center gap-1">
                <span>Open Shared Inbox</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="divide-y divide-slate-100">
              {[
                {
                  name: 'Rajesh Mehra',
                  company: 'TechCorp Enterprises',
                  score: 85,
                  snippet: 'Can you make it ₹17,800 if we confirm the purchase order today?',
                  status: '🟢 23h 45m left',
                  deal: '₹44,50,000',
                },
                {
                  name: 'Priya Sharma',
                  company: 'Apex Logistics Ltd',
                  score: 70,
                  snippet: 'Please provide quotation for barcode scanners (50 sets).',
                  status: '🟡 25m left',
                  deal: '₹12,50,000',
                },
                {
                  name: 'Amit Patel',
                  company: 'Patel Industries',
                  score: 60,
                  snippet: 'Hi Amit, following up on our quotation for server rack setup.',
                  status: '🔴 Window Closed',
                  deal: '₹5,92,000',
                },
              ].map((item, idx) => (
                <div key={idx} className="py-3.5 flex items-center justify-between hover:bg-slate-50 transition px-2 rounded-xl">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-900">{item.name}</span>
                      <span className="text-[11px] text-slate-500">({item.company})</span>
                      <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200">
                        Score {item.score}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate max-w-md">{item.snippet}</p>
                  </div>

                  <div className="text-right space-y-1 shrink-0">
                    <div className="text-xs font-black text-emerald-600">{item.deal}</div>
                    <div className="text-[10px] font-bold text-slate-500">{item.status}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Shortcuts & Health Card */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4 flex flex-col justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-900 pb-3 border-b border-slate-100">
                Workflow Jump-starts
              </h3>

              <div className="mt-4 space-y-2.5">
                <a
                  href="/inbox"
                  className="p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 hover:text-emerald-900 transition border border-slate-200/70 flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-emerald-500/10 text-emerald-600 rounded-lg group-hover:bg-emerald-500 group-hover:text-white transition">
                      <MessageSquare className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">Manage Chats</div>
                      <div className="text-[10px] text-slate-500">Respond within 24h window</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600" />
                </a>

                <a
                  href="/pipeline"
                  className="p-3 rounded-xl bg-slate-50 hover:bg-purple-50 hover:text-purple-900 transition border border-slate-200/70 flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-purple-500/10 text-purple-600 rounded-lg group-hover:bg-purple-500 group-hover:text-white transition">
                      <Flame className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">Sales Pipeline</div>
                      <div className="text-[10px] text-slate-500">Kanban deal tracker</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-purple-600" />
                </a>

                <a
                  href="/tasks"
                  className="p-3 rounded-xl bg-slate-50 hover:bg-blue-50 hover:text-blue-900 transition border border-slate-200/70 flex items-center justify-between group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-blue-500/10 text-blue-600 rounded-lg group-hover:bg-blue-500 group-hover:text-white transition">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">Follow-Up Engine</div>
                      <div className="text-[10px] text-slate-500">Overdue & scheduled tasks</div>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
                </a>
              </div>
            </div>

            <div className="p-3 bg-slate-900 text-white rounded-xl text-center text-xs">
              <span className="text-slate-400">Meta API:</span>{' '}
              <strong className="text-emerald-400">Cloud Webhook Online</strong>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}