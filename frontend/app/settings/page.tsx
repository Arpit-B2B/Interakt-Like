'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import WhatsAppSettings from '@/components/settings/WhatsAppSettings';

export default function SettingsPage() {
  return (
    <AppLayout
      title="Workspace & WhatsApp Settings"
      subtitle="Configure Meta WhatsApp Cloud API credentials and webhooks"
    >
      <WhatsAppSettings />
    </AppLayout>
  );
}