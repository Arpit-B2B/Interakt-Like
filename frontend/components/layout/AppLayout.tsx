'use client';

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Sidebar from './Sidebar';
import Header from './Header';
import MobileBottomNav from './MobileBottomNav';

interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  compact?: boolean;
  hideMobileBottomNav?: boolean;
}

export default function AppLayout({
  children,
  title,
  subtitle,
  actions,
  compact = false,
  hideMobileBottomNav = false,
}: AppLayoutProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/login');
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-[100dvh] bg-slate-950 flex flex-col items-center justify-center text-slate-400">
        <div className="h-7 w-7 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-3 text-xs font-medium text-slate-400">Loading workspace...</p>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex overflow-x-clip">
      <Sidebar isMobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />
      <div className="flex-1 md:ml-60 flex flex-col min-w-0">
        <Header
          title={title}
          subtitle={subtitle}
          actions={actions}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />
        <main
          className={
            compact
              ? `flex-1 p-1.5 sm:p-2.5 md:p-3.5 overflow-hidden ${
                  hideMobileBottomNav ? 'pb-1.5 md:pb-3.5' : 'pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-3.5'
                }`
              : `flex-1 p-3.5 sm:p-5 md:p-6 overflow-y-auto ${
                  hideMobileBottomNav ? 'pb-4 md:pb-6' : 'pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-6'
                }`
          }
        >
          {children}
        </main>
      </div>
      {!hideMobileBottomNav && (
        <MobileBottomNav onOpenMenu={() => setMobileMenuOpen(true)} />
      )}
    </div>
  );
}