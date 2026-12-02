'use client';

import React, { Suspense } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import CampaignWizard from '@/components/campaigns/CampaignWizard';
import CampaignAccessRestricted from '@/components/campaigns/CampaignAccessRestricted';
import { useAuth } from '@/context/AuthContext';
import { canUserSendCampaigns } from '@/lib/department';

export default function NewCampaignPage() {
  const { user } = useAuth();
  const canUseCampaigns = canUserSendCampaigns(user);

  return (
    <AppLayout
      title="Create WhatsApp Campaign"
      subtitle="Design, personalize, and schedule or broadcast targeted WhatsApp messages"
    >
      {!canUseCampaigns ? (
        <CampaignAccessRestricted featureName="Create WhatsApp Campaign" />
      ) : (
        <Suspense fallback={<div className="p-12 text-center text-xs text-slate-400">Loading campaign builder...</div>}>
          <CampaignWizard />
        </Suspense>
      )}
    </AppLayout>
  );
}
