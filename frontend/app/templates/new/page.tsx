'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TemplateEditor from '@/components/templates/TemplateEditor';

export default function NewTemplatePage() {
  return (
    <AppLayout
      title="Create WhatsApp Template"
      subtitle="Design and submit official message templates to Meta WhatsApp Cloud API for approval"
    >
      <TemplateEditor mode="create" />
    </AppLayout>
  );
}
