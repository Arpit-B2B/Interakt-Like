'use client';

import React, { useState } from 'react';
import { Pipeline, Deal, PipelineStage } from '@/lib/types';
import { api } from '@/lib/apiClient';
import {
  ArrowRight,
  Plus,
  Search,
  DollarSign,
  TrendingUp,
  CheckCircle2,
  Clock,
  User,
  MessageSquare,
  Building2,
  Phone,
  Layers,
  ChevronDown,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  pipeline: Pipeline | null;
  onRefresh: () => void;
  onOpenCreateDeal: () => void;
}

export default function PipelineTableView({ pipeline, onRefresh, onOpenCreateDeal }: Props) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStageId, setSelectedStageId] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [movingDealId, setMovingDealId] = useState<number | null>(null);

  if (!pipeline) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-xs">
        Loading sales pipeline data...
      </div>
    );
  }

  // Flatten all deals across stages and enrich each deal with its current stage info
  const allDeals: (Deal & { stageName: string; stageColor: string; stageIndex: number })[] = [];
  pipeline.stages.forEach((stage, idx) => {
    (stage.deals || []).forEach((deal) => {
      allDeals.push({
        ...deal,
        stageName: stage.name,
        stageColor: stage.color || '#3B82F6',
        stageIndex: idx,
      });
    });
  });

  // Calculate Pipeline Metrics
  const totalDealsCount = allDeals.length;
  const totalPipelineValue = allDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
  const wonDeals = allDeals.filter((d) => d.status === 'won' || d.stageIndex === pipeline.stages.length - 1);
  const wonValue = wonDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
  const activeDeals = allDeals.filter((d) => d.status !== 'won' && d.status !== 'lost' && d.stageIndex < pipeline.stages.length - 1);
  const activeValue = activeDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);

  // Filter deals
  const filteredDeals = allDeals.filter((deal) => {
    // Stage filter
    if (selectedStageId !== 'all' && deal.stage_id !== Number(selectedStageId)) {
      return false;
    }
    // Status filter
    if (selectedStatus !== 'all' && deal.status !== selectedStatus) {
      return false;
    }
    // Search query
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const matchTitle = deal.title?.toLowerCase().includes(q);
      const matchContact = deal.contact?.name?.toLowerCase().includes(q);
      const matchCompany = deal.contact?.company?.toLowerCase().includes(q);
      const matchPhone = deal.contact?.phone?.includes(q);
      const matchOwner = deal.user?.name?.toLowerCase().includes(q);
      return matchTitle || matchContact || matchCompany || matchPhone || matchOwner;
    }
    return true;
  });

  const handleStageChange = async (dealId: number, targetStageId: number) => {
    setMovingDealId(dealId);
    try {
      const isLastStage = targetStageId === pipeline.stages[pipeline.stages.length - 1].id;
      await api.put(`/deals/${dealId}/stage`, {
        stage_id: targetStageId,
        status: isLastStage ? 'won' : 'open',
      });
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to update deal stage');
    } finally {
      setMovingDealId(null);
    }
  };

  const handleMoveToNextStage = async (deal: Deal & { stageIndex: number }) => {
    const nextStage = pipeline.stages[deal.stageIndex + 1];
    if (!nextStage) return;
    await handleStageChange(deal.id, nextStage.id);
  };

  return (
    <div className="space-y-4">
      {/* 1. Summary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-black text-slate-900">
              ₹{(totalPipelineValue / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}k
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Total Pipeline ({totalDealsCount})
            </div>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-black text-slate-900">
              ₹{(activeValue / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}k
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              In Progress ({activeDeals.length})
            </div>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-black text-emerald-700">
              ₹{(wonValue / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}k
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Won Revenue ({wonDeals.length})
            </div>
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="text-lg font-black text-slate-900">
              {pipeline.stages.length}
            </div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Pipeline Stages
            </div>
          </div>
        </div>
      </div>

      {/* 2. Search & Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search deals, customer, company, or owner..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* Stage Filter */}
          <div className="relative">
            <select
              value={selectedStageId}
              onChange={(e) => setSelectedStageId(e.target.value)}
              className="py-2 pl-3 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 appearance-none"
            >
              <option value="all">All Stages ({allDeals.length})</option>
              {pipeline.stages.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({(st.deals || []).length})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-3 pointer-events-none" />
          </div>

          {/* Status Filter */}
          <div className="relative">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="py-2 pl-3 pr-8 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 appearance-none capitalize"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="won">Won</option>
              <option value="lost">Lost</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-3 pointer-events-none" />
          </div>
        </div>

        <button
          onClick={onOpenCreateDeal}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Deal</span>
        </button>
      </div>

      {/* 3. High-Density Pipeline Deals Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Deal Title</th>
                <th className="py-3 px-4">Customer & Company</th>
                <th className="py-3 px-4">Current Stage</th>
                <th className="py-3 px-4">Deal Value</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Owner</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredDeals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2">
                      <DollarSign className="w-6 h-6" />
                    </div>
                    <div className="font-bold text-slate-800 text-sm">No deals found</div>
                    <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1 mb-3">
                      No deals match the selected stage, status, or search filters.
                    </p>
                    <button
                      onClick={onOpenCreateDeal}
                      className="px-4 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create New Deal</span>
                    </button>
                  </td>
                </tr>
              ) : (
                filteredDeals.map((deal) => {
                  const nextStage = pipeline.stages[deal.stageIndex + 1];
                  const isMoving = movingDealId === deal.id;

                  return (
                    <tr key={deal.id} className="hover:bg-slate-50/70 transition">
                      {/* Deal Title */}
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span className="truncate max-w-[200px] text-slate-900 font-bold">
                            {deal.title}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">#{deal.id}</span>
                        </div>
                        {deal.expected_close_date && (
                          <div className="text-[10px] text-slate-400 font-normal flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-slate-400" />
                            <span>Close: {new Date(deal.expected_close_date).toLocaleDateString()}</span>
                          </div>
                        )}
                      </td>

                      {/* Customer & Company */}
                      <td className="py-3.5 px-4">
                        {deal.contact ? (
                          <div>
                            <div className="font-bold text-slate-800 flex items-center gap-1.5">
                              <span>{deal.contact.name}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                              {deal.contact.company && (
                                <span className="flex items-center gap-0.5">
                                  <Building2 className="w-3 h-3" />
                                  <span>{deal.contact.company}</span>
                                </span>
                              )}
                              <span className="font-mono">{deal.contact.phone}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic text-xs">General Opportunity</span>
                        )}
                      </td>

                      {/* Current Stage (Interactive dropdown selector) */}
                      <td className="py-3.5 px-4">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: deal.stageColor }}
                          />
                          <select
                            disabled={isMoving}
                            value={deal.stage_id}
                            onChange={(e) => handleStageChange(deal.id, Number(e.target.value))}
                            className="bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-slate-800 text-[11px] font-bold rounded-lg px-2 py-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-emerald-500 transition"
                          >
                            {pipeline.stages.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      {/* Deal Value */}
                      <td className="py-3.5 px-4">
                        <span className="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2.5 py-1 rounded-lg">
                          ₹{Number(deal.value || 0).toLocaleString('en-IN')}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            deal.status === 'won'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : deal.status === 'lost'
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                          }`}
                        >
                          {deal.status === 'won' && <CheckCircle2 className="w-3 h-3" />}
                          <span>{deal.status}</span>
                        </span>
                      </td>

                      {/* Owner */}
                      <td className="py-3.5 px-4">
                        {deal.user?.name ? (
                          <div className="flex items-center gap-1.5">
                            <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                              {deal.user.name.charAt(0)}
                            </div>
                            <span className="text-xs font-semibold text-slate-700">{deal.user.name}</span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md font-semibold border border-amber-200/50">
                            Unassigned
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {nextStage && (
                            <button
                              disabled={isMoving}
                              onClick={() => handleMoveToNextStage(deal)}
                              className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 rounded-lg text-[11px] font-bold flex items-center gap-1 transition"
                              title={`Advance to ${nextStage.name}`}
                            >
                              <span>Advance</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}

                          <Link
                            href="/inbox"
                            className="p-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 rounded-lg transition"
                            title="Chat in Inbox"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </Link>
                        </div>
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
