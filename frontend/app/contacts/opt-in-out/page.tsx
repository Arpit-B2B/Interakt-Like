'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import OptInOutList from '@/components/contacts/OptInOutList';

export default function OptInOutPage() {
  return (
    <AppLayout
      title="WhatsApp Opt-In & Opt-Out List"
      subtitle="Manage broadcast consent, view STOP/START keyword activity, and protect campaign compliance"
    >
      <OptInOutList />
    </AppLayout>
  );
}
