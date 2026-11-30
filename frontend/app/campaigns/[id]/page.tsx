'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import CampaignAnalyticsView from '@/components/campaigns/CampaignAnalyticsView';

export default function CampaignDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const campaignId = Number(params.id);

  return (
    <AppLayout
      title="Campaign Analytics & Performance"
      subtitle="Track real-time delivery rates, read receipts, and recipient logs"
    >
      <CampaignAnalyticsView campaignId={campaignId} />
    </AppLayout>
  );
}
