'use client';

import React from 'react';
import { useAuth } from '@/context/AuthContext';
import { Bell, Smartphone } from 'lucide-react';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export default function Header({ title, subtitle, actions }: HeaderProps) {
  const { tenant } = useAuth();

  return (
    <header className="h-14 bg-white border-b border-slate-200/90 px-5 md:px-6 flex items-center justify-between sticky top-0 z-20">
      <div className="min-w-0">
        {title && <h1 className="text-base md:text-lg font-bold text-slate-900 tracking-tight leading-tight truncate">{title}</h1>}
        {subtitle && <p className="text-[11px] text-slate-500 leading-tight truncate">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {/* Company Workspace Pill */}
        {tenant && (
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-full border border-slate-200 text-[11px] font-semibold text-slate-700">
            {tenant.settings?.logo_url ? (
              <img
                src={tenant.settings.logo_url}
                alt={tenant.name}
                className="w-3.5 h-3.5 rounded-full object-cover"
              />
            ) : (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            )}
            <span className="truncate max-w-[160px]">{tenant.name}</span>
          </div>
        )}

        {/* WhatsApp Cloud API Badge */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200/90 rounded-full text-[11px] font-semibold text-emerald-700">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <Smartphone className="w-3 h-3 text-emerald-600" />
          <span>WhatsApp Connected</span>
        </div>

        {actions && <div className="flex items-center gap-2">{actions}</div>}

        <button className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition relative">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-rose-500 rounded-full"></span>
        </button>
      </div>
    </header>
  );
}