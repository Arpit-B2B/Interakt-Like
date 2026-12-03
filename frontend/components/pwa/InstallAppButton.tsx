'use client';

import React from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePwa } from '@/context/PwaContext';

interface InstallAppButtonProps {
  variant?: 'header' | 'sidebar' | 'login' | 'banner-compact';
  className?: string;
}

export default function InstallAppButton({
  variant = 'header',
  className = '',
}: InstallAppButtonProps) {
  const { isMounted, isInstalled, device, appName, triggerInstall } = usePwa();

  if (!isMounted || isInstalled) {
    return null;
  }

  const mobileOnlyClass = device.isMobile ? '' : 'md:hidden';

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={() => triggerInstall()}
        className={`w-full flex items-center justify-center gap-2 px-3 py-2.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-bold transition touch-manipulation ${mobileOnlyClass} ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (variant === 'login') {
    return (
      <button
        type="button"
        onClick={() => triggerInstall()}
        className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-900/80 hover:bg-slate-800 border border-slate-700/80 text-slate-200 rounded-xl text-xs font-semibold transition touch-manipulation ${mobileOnlyClass} ${className}`}
      >
        <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>Install {appName} App</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => triggerInstall()}
      aria-label={`Install ${appName} app`}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition shadow-sm touch-manipulation shrink-0 ${mobileOnlyClass} ${className}`}
    >
      <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      <span className="hidden sm:inline">Install App</span>
      <span className="sm:hidden">Install</span>
    </button>
  );
}
