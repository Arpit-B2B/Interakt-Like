'use client';

import React, { useState, useEffect } from 'react';
import { Campaign, CampaignRecipient } from '@/lib/types';
import { api } from '@/lib/apiClient';
import { formatTimeInAppTz } from '@/lib/dateFormat';
import { resolveWhatsAppError } from '@/lib/whatsappErrors';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser } from '@/lib/department';
import {
  Megaphone,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Play,
  AlertCircle,
  Eye,
  Send,
  Users,
  FileText,
  RefreshCw,
  Search,
  MessageSquare,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  campaignId: number;
}

export default function CampaignAnalyticsView({ campaignId }: Props) {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [totalRecipients, setTotalRecipients] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    loadCampaign();
  }, [campaignId]);

  useEffect(() => {
    loadRecipients();
  }, [campaignId, statusFilter]);

  const loadCampaign = async () => {
    setLoading(true);
    try {
      const res = await api.get(`/campaigns/${campaignId}`);
      setCampaign(res.campaign);
    } catch (err) {
      console.error('Failed to load campaign detail:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadRecipients = async () => {
    setLoadingRecipients(true);
    try {
      const endpoint =
        statusFilter === 'all'
          ? `/campaigns/${campaignId}/recipients`
          : `/campaigns/${campaignId}/recipients?status=${statusFilter}`;
      const res = await api.get(endpoint);
      setRecipients(res.recipients || []);
      setTotalRecipients(res.total || 0);
    } catch (err) {
      console.error('Failed to load recipients:', err);
    } finally {
      setLoadingRecipients(false);
    }
  };

  const handleSendNow = async () => {
    if (!confirm('Are you sure you want to dispatch this campaign now?')) return;
    setIsSending(true);
    try {
      await api.post(`/campaigns/${campaignId}/send`);
      await loadCampaign();
      await loadRecipients();
    } catch (err: any) {
      alert(err.message || 'Failed to dispatch campaign.');
    } finally {
      setIsSending(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-400">
        Loading campaign analytics...
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
        <h3 className="text-sm font-bold text-slate-800">Campaign Not Found</h3>
        <Link
          href="/campaigns"
          className="mt-3 inline-flex items-center gap-1.5 text-xs text-emerald-600 font-bold hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Campaigns</span>
        </Link>
      </div>
    );
  }

  const deliveryRate =
    campaign.total_recipients > 0
      ? Math.round((campaign.delivered_count / campaign.total_recipients) * 100)
      : 0;

  const readRate =
    campaign.delivered_count > 0
      ? Math.round((campaign.read_count / campaign.delivered_count) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/campaigns"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>

          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">{campaign.name}</h2>
              {campaign.status === 'completed' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Completed</span>
                </span>
              ) : campaign.status === 'scheduled' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>Scheduled</span>
                </span>
              ) : campaign.status === 'processing' ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 animate-pulse flex items-center gap-1">
                  <Play className="w-3 h-3" />
                  <span>Running</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                  <span>Draft</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Template: <span className="font-mono font-semibold text-slate-700">{campaign.template_name}</span> • Audience: <span className="font-semibold text-slate-700">{campaign.total_recipients} contacts</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {(campaign.status === 'draft' || campaign.status === 'scheduled') && (
            <button
              onClick={handleSendNow}
              disabled={isSending}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              <span>{isSending ? 'Sending...' : 'Dispatch Campaign Now'}</span>
            </button>
          )}

          <button
            onClick={() => {
              loadCampaign();
              loadRecipients();
            }}
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition"
            title="Refresh metrics"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Analytics KPI Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-2xl font-bold text-slate-900">{campaign.sent_count}</div>
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mt-0.5">
            Messages Sent
          </div>
          <div className="text-[10px] text-slate-400 mt-1">Out of {campaign.total_recipients} total</div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-2xl font-bold text-emerald-700">{campaign.delivered_count}</div>
          <div className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider mt-0.5">
            Delivered ({deliveryRate}%)
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2">
            <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${deliveryRate}%` }} />
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-2xl font-bold text-blue-700">{campaign.read_count}</div>
          <div className="text-[11px] font-semibold text-blue-600 uppercase tracking-wider mt-0.5">
            Read Receipts ({readRate}%)
          </div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2">
            <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${readRate}%` }} />
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
          <div className="text-2xl font-bold text-rose-700">{campaign.failed_count}</div>
          <div className="text-[11px] font-semibold text-rose-600 uppercase tracking-wider mt-0.5">
            Delivery Failures
          </div>
          <div className="text-[10px] text-slate-400 mt-1">Not on WhatsApp / undeliverable</div>
        </div>
      </div>

      {/* Recipient Logs Section */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Recipient Filter Tabs */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-400" />
            <h3 className="font-bold text-xs text-slate-900">
              Recipient Delivery Log ({totalRecipients})
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {['all', 'delivered', 'read', 'sent', 'failed'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Recipients Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Recipient</th>
                <th className="py-3 px-4">Phone Number</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Rendered Message Preview</th>
                <th className="py-3 px-4">Delivery Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loadingRecipients ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Loading recipients...
                  </td>
                </tr>
              ) : recipients.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No recipient delivery records found matching filter.
                  </td>
                </tr>
              ) : (
                recipients.map((r) => {
                  const resolvedErr =
                    r.error_info ||
                    (r.error_message
                      ? resolveWhatsAppError(r.error_message)
                      : r.status === 'failed'
                        ? resolveWhatsAppError('Delivery failed by Meta WhatsApp Cloud API')
                        : null);
                  return (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-bold text-slate-900">
                      <div>{r.contact_name}</div>
                      {r.contact_company && (
                        <div className="text-[10px] font-normal text-slate-400">
                          {r.contact_company}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700">
                      {r.phone}
                    </td>

                    <td className="py-2.5 px-4">
                      {r.status === 'read' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                          <span>Read ✓✓</span>
                        </span>
                      ) : r.status === 'delivered' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Delivered ✓✓</span>
                        </span>
                      ) : r.status === 'sent' ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">
                          <span>Sent ✓</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                          <AlertCircle className="w-3 h-3" />
                          <span>Failed</span>
                        </span>
                      )}
                    </td>

                    <td className="py-2.5 px-4 max-w-md">
                      <div className="truncate text-slate-600 text-[11px]" title={r.rendered_message || ''}>
                        {r.rendered_message || '-'}
                      </div>
                      {(r.status === 'failed' || r.error_message) && resolvedErr && (
                        <div className="mt-1 p-2 rounded-lg bg-rose-50/90 border border-rose-200/80 text-[11px] space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-rose-800">
                            <span>{resolvedErr.title}</span>
                            {isAdmin && resolvedErr.code && (
                              <span className="px-1.5 py-0.2 rounded bg-rose-100 border border-rose-200 font-mono text-[10px] text-rose-700">
                                #{resolvedErr.code}
                                {resolvedErr.subcode ? `:${resolvedErr.subcode}` : ''}
                              </span>
                            )}
                          </div>
                          <div className="text-rose-700 leading-snug">{resolvedErr.explanation}</div>
                          {isAdmin &&
                            r.error_message &&
                            r.error_message !== resolvedErr.formattedMessage &&
                            r.error_message !== resolvedErr.explanation && (
                              <div
                                className="text-[10px] font-mono text-rose-600/90 truncate"
                                title={r.error_message}
                              >
                                Raw: {r.error_message}
                              </div>
                            )}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-4 text-[11px] text-slate-500 whitespace-nowrap">
                      {r.delivered_at
                        ? formatTimeInAppTz(r.delivered_at)
                        : r.sent_at
                        ? formatTimeInAppTz(r.sent_at)
                        : '-'}
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
