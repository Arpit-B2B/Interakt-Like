'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { Bell, Sparkles, Smartphone, ShieldCheck } from 'lucide-react';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export default function Header({ title, subtitle, actions }: HeaderProps) {
  const { tenant } = useAuth();

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-8 flex items-center justify-between sticky top-0 z-20">
      <div>
        {title && <h1 className="text-xl font-bold text-slate-900 tracking-tight">{title}</h1>}
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-4">
        {/* Company Workspace Pill */}
        {tenant && (
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-full border border-slate-200 text-xs font-semibold text-slate-700">
            {tenant.settings?.logo_url ? (
              <img
                src={tenant.settings.logo_url}
                alt={tenant.name}
                className="w-4 h-4 rounded-full object-cover"
              />
            ) : (
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            )}
            <span>{tenant.name}</span>
          </div>
        )}

        {/* WhatsApp Cloud API Badge */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-full text-xs font-semibold text-emerald-700 shadow-sm">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
          <span>Meta WhatsApp Cloud Connected</span>
        </div>

        {/* Support Access Status (Multi-tenant SaaS support feature commented out for in-house deployment)
        <div className="hidden lg:flex items-center gap-1.5 px-3 py-1 bg-slate-100 border border-slate-200 rounded-full text-[11px] font-medium text-slate-600">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
          <span>Support Access: OFF</span>
        </div>
        */}

        {actions && <div className="flex items-center gap-2">{actions}</div>}

        <button className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition relative">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full"></span>
        </button>
      </div>
    </header>
  );
}