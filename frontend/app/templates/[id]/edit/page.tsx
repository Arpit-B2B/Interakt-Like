'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TemplateEditor from '@/components/templates/TemplateEditor';

export default function EditTemplatePage({ params }: { params: { id: string } }) {
  return (
    <AppLayout
      title="Edit WhatsApp Template"
      subtitle="Modify template settings, message content, and submit updates for Meta approval"
    >
      <TemplateEditor mode="edit" templateId={params.id} />
    </AppLayout>
  );
}
