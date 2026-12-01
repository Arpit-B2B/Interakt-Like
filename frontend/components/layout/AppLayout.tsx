'use client';

import React, { useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Sidebar from './Sidebar';
import Header from './Header';

interface AppLayoutProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  compact?: boolean;
}

export default function AppLayout({ children, title, subtitle, actions, compact = false }: AppLayoutProps) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) {
      router.push('/login');
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400">
        <div className="h-7 w-7 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="mt-3 text-xs font-medium text-slate-400">Loading workspace...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar />
      <div className="flex-1 ml-60 flex flex-col min-w-0">
        <Header title={title} subtitle={subtitle} actions={actions} />
        <main className={compact ? 'flex-1 p-2.5 md:p-3.5 overflow-hidden' : 'flex-1 p-5 md:p-6 overflow-y-auto'}>
          {children}
        </main>
      </div>
    </div>
  );
}