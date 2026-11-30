'use client';

import React from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

/**
 * SuperAdminPage
 * NOTE: Multi-tenant SaaS / Super Admin features are commented out and deactivated.
 * This platform is deployed for in-house organization usage only.
 * The highest administrative role in the company is System Admin (admin@abctech.com).
 */
export default function SuperAdminPage() {
  return (
    <AppLayout
      title="System Overview"
      subtitle="In-House Organization Platform"
    >
      <div className="max-w-3xl mx-auto py-12 px-4 text-center space-y-6">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
          <ShieldCheck className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-bold text-slate-900">
            In-House Single-Organization Platform
          </h2>
          <p className="text-sm text-slate-600 max-w-lg mx-auto">
            This platform is dedicated strictly to our company&apos;s operations. Multi-tenant SaaS tenant management and Super Admin controls have been commented out to avoid confusion.
          </p>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600 max-w-md mx-auto text-left space-y-2">
          <div className="font-semibold text-slate-800">Company Administrative Hierarchy:</div>
          <ul className="list-disc pl-5 space-y-1 text-slate-600">
            <li><strong>System Admin:</strong> Full organization settings, team &amp; chat administration.</li>
            <li><strong>Operations Head:</strong> Cross-departmental operational oversight.</li>
            <li><strong>Line Managers (Sales &amp; Purchase LM):</strong> Personal &amp; team subordinates management.</li>
            <li><strong>Executives (Sales &amp; Purchase Exec):</strong> Assigned chats &amp; customer interactions.</li>
          </ul>
        </div>

        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-sm transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Go to Dashboard
          </Link>
        </div>
      </div>
    </AppLayout>
  );
}
