'use client';

import React, { Suspense } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import CampaignWizard from '@/components/campaigns/CampaignWizard';

export default function NewCampaignPage() {
  return (
    <AppLayout
      title="Create WhatsApp Campaign"
      subtitle="Design, personalize, and schedule or broadcast targeted WhatsApp messages"
    >
      <Suspense fallback={<div className="p-12 text-center text-xs text-slate-400">Loading campaign builder...</div>}>
        <CampaignWizard />
      </Suspense>
    </AppLayout>
  );
}
