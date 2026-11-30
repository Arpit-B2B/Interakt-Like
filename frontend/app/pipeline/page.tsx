'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import PipelineBoard from '@/components/pipeline/PipelineBoard';
import PipelineTableView from '@/components/pipeline/PipelineTableView';
import CreateDealModal from '@/components/inbox/CreateDealModal';
import { api } from '@/lib/apiClient';
import { Pipeline } from '@/lib/types';
import { Plus, Table, LayoutGrid } from 'lucide-react';

export default function PipelinePage() {
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');

  const fetchPipeline = async () => {
    try {
      const res = await api.get('/pipeline');
      setPipeline(res);
    } catch (err) {
      console.error('Failed to load pipeline:', err);
    }
  };

  useEffect(() => {
    fetchPipeline();
  }, []);

  return (
    <AppLayout
      title="Sales Pipeline"
      subtitle="Track deals, stage transitions, and won revenue with high-density Table View and Kanban Board"
    >
      {/* View Switcher & Action Bar */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Toggle between Table View & Kanban Board */}
        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl border border-slate-300/60 shadow-xs">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              viewMode === 'table'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table className="w-3.5 h-3.5 text-emerald-600" />
            <span>Table View (Details)</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              viewMode === 'kanban'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
            <span>Kanban Board</span>
          </button>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>New Deal</span>
        </button>
      </div>

      {/* Render Table View (Default) or Kanban Board */}
      {viewMode === 'table' ? (
        <PipelineTableView
          pipeline={pipeline}
          onRefresh={fetchPipeline}
          onOpenCreateDeal={() => setIsModalOpen(true)}
        />
      ) : (
        <PipelineBoard
          pipeline={pipeline}
          onRefresh={fetchPipeline}
          onOpenCreateDeal={() => setIsModalOpen(true)}
        />
      )}

      <CreateDealModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchPipeline}
      />
    </AppLayout>
  );
}
