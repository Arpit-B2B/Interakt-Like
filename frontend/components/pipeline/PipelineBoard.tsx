'use client';

import React, { useState } from 'react';
import { Pipeline, Deal } from '@/lib/types';
import { api } from '@/lib/apiClient';
import { ArrowRight, Plus, CheckCircle, Flame, Calendar, DollarSign } from 'lucide-react';

interface Props {
  pipeline: Pipeline | null;
  onRefresh: () => void;
  onOpenCreateDeal: () => void;
}

export default function PipelineBoard({ pipeline, onRefresh, onOpenCreateDeal }: Props) {
  const [movingDealId, setMovingDealId] = useState<number | null>(null);

  if (!pipeline) {
    return (
      <div className="p-8 text-center text-slate-400 text-xs">
        Loading sales pipeline board...
      </div>
    );
  }

  const handleMoveStage = async (dealId: number, nextStageId: number, isLastStage: boolean) => {
    setMovingDealId(dealId);
    try {
      await api.put(`/deals/${dealId}/stage`, {
        stage_id: nextStageId,
        status: isLastStage ? 'won' : 'open',
      });
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to update deal stage');
    } finally {
      setMovingDealId(null);
    }
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-6 h-[calc(100vh-12rem)] items-start">
      {pipeline.stages.map((stage, index) => {
        const deals = stage.deals || [];
        const totalValue = deals.reduce((sum, d) => sum + Number(d.value), 0);
        const nextStage = pipeline.stages[index + 1];

        return (
          <div
            key={stage.id}
            className="w-80 shrink-0 bg-slate-100/80 rounded-2xl p-4 border border-slate-200 flex flex-col max-h-full"
          >
            {/* Stage Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/60 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: stage.color || '#3B82F6' }}></span>
                <span className="font-bold text-xs text-slate-900">{stage.name}</span>
                <span className="text-[10px] font-bold text-slate-400 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                  {deals.length}
                </span>
              </div>
              <span className="text-[11px] font-extrabold text-slate-600">
                ₹{(totalValue / 1000).toFixed(0)}k
              </span>
            </div>

            {/* Deals Stream */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {deals.length === 0 ? (
                <div className="p-6 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-xl">
                  No deals in this stage
                </div>
              ) : (
                deals.map((deal) => (
                  <div
                    key={deal.id}
                    className="bg-white rounded-xl p-4 border border-slate-200 shadow-sm hover:shadow-md transition space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-xs text-slate-900 leading-snug">{deal.title}</span>
                      <span className="text-xs font-black text-emerald-600 shrink-0">
                        ₹{Number(deal.value).toLocaleString('en-IN')}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 font-medium">
                      {deal.contact ? (
                        <span>Customer: <strong>{deal.contact.name}</strong></span>
                      ) : (
                        <span>General opportunity</span>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">
                        {deal.user?.name ? `Owner: ${deal.user.name}` : '⚠️ Unassigned'}
                      </span>

                      {nextStage && (
                        <button
                          disabled={movingDealId === deal.id}
                          onClick={() => handleMoveStage(deal.id, nextStage.id, index + 1 === pipeline.stages.length - 1)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg font-bold flex items-center gap-1 transition"
                        >
                          <span>Move to {nextStage.name}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}