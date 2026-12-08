'use client';

import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Menu, Smartphone } from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import HeaderNotificationsButton from '@/components/pwa/HeaderNotificationsButton';

interface HeaderProps {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  onOpenMobileMenu?: () => void;
}

export default function Header({ title, subtitle, actions, onOpenMobileMenu }: HeaderProps) {
  const { tenant } = useAuth();
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const logoUrl = tenant?.settings?.logo_url?.trim() || '';
  const showLogo = Boolean(logoUrl) && failedLogoUrl !== logoUrl;

  return (
    <header className="min-h-[3.5rem] pt-[env(safe-area-inset-top)] bg-white border-b border-slate-200/90 px-3 sm:px-5 md:px-6 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-20">
      <div className="flex items-center gap-2 min-w-0 md:shrink">
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="md:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition touch-manipulation shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className="hidden md:block min-w-0">
          {title && <h1 className="text-base md:text-lg font-bold text-slate-900 tracking-tight leading-tight truncate">{title}</h1>}
          {subtitle && <p className="text-[11px] text-slate-500 leading-tight truncate">{subtitle}</p>}
        </div>
      </div>

      <GlobalSearch />

      <div className="flex items-center gap-2.5 shrink-0">
        {/* Company Workspace Pill */}
        {tenant && (
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-full border border-slate-200 text-[11px] font-semibold text-slate-700">
            {showLogo ? (
              <img
                key={logoUrl}
                src={logoUrl}
                alt={tenant.name}
                onError={() => setFailedLogoUrl(logoUrl)}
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

        <HeaderNotificationsButton />
      </div>
    </header>
  );
}