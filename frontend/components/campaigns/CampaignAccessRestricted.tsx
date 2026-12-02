'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

interface Props {
  featureName?: string;
}

export default function CampaignAccessRestricted({
  featureName = 'Campaigns & Contact Groups',
}: Props) {
  return (
    <div className="bg-white rounded-2xl border border-rose-200/80 shadow-sm p-10 text-center max-w-lg mx-auto my-8 space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <div className="space-y-1.5">
        <h3 className="text-base font-bold text-slate-900">
          {featureName} Disabled
        </h3>
        <p className="text-xs text-slate-500 leading-relaxed">
          Your Admin has disabled Campaign &amp; Contact Group access for your user profile. Please contact your System Administrator if you need access restored.
        </p>
      </div>
      <div className="pt-2">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Dashboard</span>
        </Link>
      </div>
    </div>
  );
}
