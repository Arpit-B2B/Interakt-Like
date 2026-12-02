'use client';

import React, { useState } from 'react';
import { QuotaInfo, QuotaLeaderboard, QuotaLeaderboardEntry } from '@/lib/types';
import {
  Gauge,
  Trophy,
  MessageSquare,
  Send,
  ShieldCheck,
  AlertTriangle,
  Crown,
  Phone,
} from 'lucide-react';

interface Props {
  quota?: QuotaInfo;
  leaderboard?: QuotaLeaderboard;
  isAdmin: boolean;
  loading?: boolean;
}

type LeaderboardPeriod = 'day' | 'month' | 'year';

export default function QuotaOverviewCard({ quota, leaderboard, isAdmin, loading }: Props) {
  const [period, setPeriod] = useState<LeaderboardPeriod>('day');

  const showLeaderboard = isAdmin && Boolean(leaderboard);
  const periodEntries: QuotaLeaderboardEntry[] = leaderboard ? leaderboard[period] || [] : [];
  const topSender = periodEntries.length > 0 && periodEntries[0].total_sent > 0 ? periodEntries[0] : null;
  const maxSentInPeriod = Math.max(1, ...periodEntries.map((e) => e.total_sent));

  const usagePercent =
    quota && quota.daily_limit && quota.daily_limit > 0
      ? Math.min(100, Math.round((quota.used_24h / quota.daily_limit) * 100))
      : 0;

  const progressBarColor =
    usagePercent >= 90
      ? 'bg-rose-500'
      : usagePercent >= 75
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  const qualityBadgeClass =
    quota?.quality_rating === 'GREEN'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : quota?.quality_rating === 'YELLOW'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : quota?.quality_rating === 'RED'
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : 'bg-slate-100 text-slate-600 border-slate-200';

  const periodLabels: Record<LeaderboardPeriod, string> = {
    day: 'Today',
    month: 'This Month',
    year: 'This Year',
  };

  return (
    <div className={showLeaderboard ? 'grid grid-cols-1 lg:grid-cols-12 gap-5' : 'w-full'}>
      {/* Daily Message Quota Card (Visible to ALL users) */}
      <div
        className={`${
          showLeaderboard ? 'lg:col-span-5' : 'w-full'
        } bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 flex flex-col justify-between`}
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                <Gauge className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Daily WhatsApp Message Quota
                </h2>
                <p className="text-[11px] text-slate-500">
                  Rolling 24-hour unique customer template limit
                </p>
              </div>
            </div>

            {quota?.tier_code && (
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
                {quota.tier_code}
              </span>
            )}
          </div>

          {loading && !quota ? (
            <div className="mt-5 space-y-3 animate-pulse">
              <div className="h-9 w-40 bg-slate-100 rounded-lg" />
              <div className="h-2.5 w-full bg-slate-100 rounded-full" />
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="h-14 bg-slate-100 rounded-xl" />
                <div className="h-14 bg-slate-100 rounded-xl" />
              </div>
            </div>
          ) : !quota?.connected ? (
            <div className="mt-5 p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>WhatsApp Business number not connected</span>
              </div>
              <p className="text-[11px] text-amber-800">
                Connect your WhatsApp Business Cloud API in Settings to display your live daily messaging tier and remaining quota.
              </p>
              <p className="text-[11px] font-semibold text-slate-700 pt-1">
                Messages sent today in CRM: {(quota?.outbound_today || 0).toLocaleString()}
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {/* Primary Remaining Count */}
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Remaining Quota (24h)
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-3xl font-extrabold text-slate-900 tracking-tight">
                      {quota.is_unlimited
                        ? 'Unlimited'
                        : quota.remaining_24h !== null
                          ? quota.remaining_24h.toLocaleString()
                          : 'Unavailable'}
                    </span>
                    {!quota.is_unlimited && quota.daily_limit !== null && (
                      <span className="text-xs font-medium text-slate-500">
                        / {quota.daily_limit.toLocaleString()} customers
                      </span>
                    )}
                  </div>
                </div>

                {quota.quality_rating && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${qualityBadgeClass}`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>Quality: {quota.quality_rating}</span>
                  </span>
                )}
              </div>

              {/* Usage Progress Bar */}
              {!quota.is_unlimited && quota.daily_limit !== null && (
                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
                    <span>
                      Used: <strong className="text-slate-800">{quota.used_24h.toLocaleString()}</strong> unique customers
                    </span>
                    <span className="font-semibold text-slate-700">{usagePercent}% used</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                      style={{ width: `${usagePercent}%` }}
                    />
                  </div>
                </div>
              )}

              {quota.error && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                  Live Meta tier check note: {quota.error}
                </div>
              )}

              {/* Sub-stats row */}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                    Templates Sent (24h)
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {quota.templates_sent_24h.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {quota.used_24h.toLocaleString()} unique customers reached
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
                    All Outbound Today
                  </div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {quota.outbound_today.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Templates + free replies today
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer metadata */}
        {quota?.connected && (
          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
              <Phone className="w-3.5 h-3.5 text-emerald-600" />
              <span>{quota.phone_number || 'Connected Business Number'}</span>
              {quota.verified_name && (
                <span className="text-slate-400">({quota.verified_name})</span>
              )}
            </span>
            <span className="text-[10px] text-slate-400">
              Repeated replies in 24h don&apos;t consume new quota
            </span>
          </div>
        )}
      </div>

      {/* Top Message Usage Leaderboard (ADMIN ONLY) */}
      {showLeaderboard && leaderboard && (
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Team Message Usage Leaderboard
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Admin view: users who sent the most outbound messages ({periodLabels[period].toLowerCase()})
                  </p>
                </div>
              </div>

              {/* Day / Month / Year Switcher */}
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/70">
                {(['day', 'month', 'year'] as LeaderboardPeriod[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPeriod(key)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                      period === key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {periodLabels[key]}
                  </button>
                ))}
              </div>
            </div>

            {/* #1 Leader Callout */}
            {topSender ? (
              <div className="mt-4 p-3.5 rounded-xl bg-gradient-to-r from-amber-50 via-yellow-50/60 to-emerald-50/50 border border-amber-200/80 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Crown className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      Highest Usage — {periodLabels[period]}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 truncate flex items-center gap-2">
                      <span>{topSender.name}</span>
                      {topSender.department && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/80 text-slate-600 border border-amber-200">
                          {topSender.department}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-lg font-extrabold text-slate-900">
                    {topSender.total_sent.toLocaleString()} sent
                  </div>
                  <div className="text-[10px] text-slate-600">
                    {topSender.unique_quota_used.toLocaleString()} quota customers ·{' '}
                    {topSender.reply_messages.toLocaleString()} replies
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-500 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-slate-400" />
                <span>No outbound messages sent by users for {periodLabels[period].toLowerCase()} yet.</span>
              </div>
            )}

            {/* Ranked Table */}
            <div className="mt-4 space-y-2 max-h-64 overflow-y-auto pr-1">
              {periodEntries.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400">
                  No active users found.
                </div>
              ) : (
                periodEntries.map((entry, idx) => {
                  const barPct =
                    entry.total_sent > 0 ? Math.max(6, Math.round((entry.total_sent / maxSentInPeriod) * 100)) : 0;
                  return (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-xl border border-slate-100 hover:border-slate-200 bg-slate-50/60 transition"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                              idx === 0 && entry.total_sent > 0
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-white text-slate-600 border border-slate-200'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                              <span>{entry.name}</span>
                              {entry.department && (
                                <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[9px] font-semibold text-slate-500">
                                  {entry.department}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {entry.role} · {entry.unique_quota_used.toLocaleString()} quota templates ·{' '}
                              {entry.reply_messages.toLocaleString()} replies
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-900">
                            <Send className="w-3 h-3 text-emerald-600" />
                            <span>{entry.total_sent.toLocaleString()}</span>
                          </div>
                        </div>
                      </div>

                      {barPct > 0 && (
                        <div className="mt-1.5 w-full h-1.5 bg-slate-200/70 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              idx === 0 ? 'bg-amber-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
