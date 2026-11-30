'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TemplateList from '@/components/templates/TemplateList';

export default function TemplatesPage() {
  return (
    <AppLayout
      title="WhatsApp Message Templates"
      subtitle="Design, submit, and manage Meta WhatsApp Cloud API approved message templates (HSM)"
    >
      <TemplateList />
    </AppLayout>
  );
}
