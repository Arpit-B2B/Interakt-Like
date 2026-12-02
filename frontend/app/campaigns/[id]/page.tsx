'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import CampaignAnalyticsView from '@/components/campaigns/CampaignAnalyticsView';
import CampaignAccessRestricted from '@/components/campaigns/CampaignAccessRestricted';
import { useAuth } from '@/context/AuthContext';
import { canUserSendCampaigns } from '@/lib/department';

export default function CampaignDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const { user } = useAuth();
  const canUseCampaigns = canUserSendCampaigns(user);
  const campaignId = Number(params.id);

  return (
    <AppLayout
      title="Campaign Analytics & Performance"
      subtitle="Track real-time delivery rates, read receipts, and recipient logs"
    >
      {!canUseCampaigns ? (
        <CampaignAccessRestricted featureName="Campaign Analytics" />
      ) : (
        <CampaignAnalyticsView campaignId={campaignId} />
      )}
    </AppLayout>
  );
}
