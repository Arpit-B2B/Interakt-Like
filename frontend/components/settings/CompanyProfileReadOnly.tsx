'use client';

import React, { useEffect, useState } from 'react';
import { api } from '@/lib/apiClient';
import { APP_TIMEZONE_LABEL } from '@/lib/timezone';
import {
  Building2,
  Phone,
  Mail,
  Globe,
  Clock,
  Lock,
  Image as ImageIcon,
  CalendarDays,
} from 'lucide-react';

interface ReadOnlyTenantData {
  id: number;
  name: string;
  slug?: string;
  industry?: string | null;
  status?: string;
  settings?: {
    logo_url?: string | null;
    currency?: string;
    timezone?: string;
    support_email?: string | null;
    support_phone?: string | null;
    business_hours?: {
      start?: string;
      end?: string;
      days?: string[];
    };
  };
}

interface ReadOnlyWhatsAppResponse {
  connected: boolean;
  account: {
    display_phone_number: string | null;
    status: string;
  } | null;
}

export default function CompanyProfileReadOnly() {
  const [tenantData, setTenantData] = useState<ReadOnlyTenantData | null>(null);
  const [attachedMetaNumber, setAttachedMetaNumber] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get<{ tenant?: ReadOnlyTenantData }>('/tenant/settings').catch(() => null),
      api.get<ReadOnlyWhatsAppResponse>('/whatsapp/account').catch(() => null),
    ])
      .then(([tenantRes, waRes]) => {
        if (!active) return;
        if (tenantRes?.tenant) {
          setTenantData(tenantRes.tenant);
        }
        const num = waRes?.account?.display_phone_number?.trim() || null;
        setAttachedMetaNumber(num);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-xs text-slate-400">
        Loading company profile...
      </div>
    );
  }

  const settings = tenantData?.settings || {};
  const logoUrl = settings.logo_url?.trim() || '';
  const workingDays = settings.business_hours?.days || [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const shiftStart = settings.business_hours?.start || '09:00';
  const shiftEnd = settings.business_hours?.end || '19:00';

  return (
    <div className="max-w-4xl space-y-6">
      {/* Read-Only Banner */}
      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            <strong>Read-Only Company Profile:</strong> Organization details and the attached WhatsApp number are managed by System Admin.
          </span>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
          View Only
        </span>
      </div>

      {/* 1. Company Identity & Attached Meta Number */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
              {logoUrl && !logoError ? (
                <img
                  src={logoUrl}
                  alt={tenantData?.name || 'Company Logo'}
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ImageIcon className="w-6 h-6 text-slate-300" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-slate-900 text-base">
                  {tenantData?.name || 'Company Workspace'}
                </h3>
                {tenantData?.status && (
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {tenantData.status}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>{tenantData?.industry || 'Organization'}</span>
              </p>
            </div>
          </div>

          {/* Attached Meta Number ONLY (No other Meta data) */}
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 min-w-[230px]">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Attached Meta Number
            </div>
            <div className="mt-1 flex items-center gap-2 text-sm font-extrabold text-slate-900 font-mono">
              <Phone className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{attachedMetaNumber || 'Not attached'}</span>
            </div>
          </div>
        </div>

        {/* Read-Only Company Details Grid */}
        <div className="grid sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              <span>Company Workspace Name</span>
            </div>
            <div className="mt-1 font-bold text-slate-900 text-sm">
              {tenantData?.name || '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>Industry Sector</span>
            </div>
            <div className="mt-1 font-bold text-slate-900 text-sm">
              {tenantData?.industry || '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              <span>Support Helpdesk Email</span>
            </div>
            <div className="mt-1 font-semibold text-slate-800">
              {settings.support_email || '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              <span>Support Helpline Phone</span>
            </div>
            <div className="mt-1 font-semibold text-slate-800 font-mono">
              {settings.support_phone || '—'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5" />
              <span>CRM Currency &amp; Timezone</span>
            </div>
            <div className="mt-1 font-semibold text-slate-800">
              {settings.currency || 'INR'} · {APP_TIMEZONE_LABEL}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Business Operating Hours</span>
            </div>
            <div className="mt-1 font-semibold text-slate-800 font-mono">
              {shiftStart} – {shiftEnd}
            </div>
          </div>
        </div>

        {/* Active Working Days */}
        <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Active Working Days</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {workingDays.map((day) => (
              <span
                key={day}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
              >
                {day}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
