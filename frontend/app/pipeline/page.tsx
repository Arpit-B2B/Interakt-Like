'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import PipelineBoard from '@/components/pipeline/PipelineBoard';
import { api } from '@/lib/apiClient';
import { Pipeline } from '@/lib/types';
import { Plus } from 'lucide-react';

export default function PipelinePage() {
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);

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
      subtitle="Kanban sales board: Convert WhatsApp conversations into won revenue"
    >
      <PipelineBoard
        pipeline={pipeline}
        onRefresh={fetchPipeline}
        onOpenCreateDeal={() => {}}
      />
    </AppLayout>
  );
}