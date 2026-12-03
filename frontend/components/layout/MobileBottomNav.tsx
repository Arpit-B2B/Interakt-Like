'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Menu,
  MessageSquare,
  Settings,
  Users,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
}

export default function MobileBottomNav({ onOpenMenu }: MobileBottomNavProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  const isSuperAdmin = user.role === 'super_admin' || user.role === 'Super Admin';
  const navItems = isSuperAdmin
    ? [
        { name: 'Home', href: '/dashboard', icon: LayoutDashboard },
        { name: 'Settings', href: '/settings', icon: Settings },
      ]
    : [
        { name: 'Home', href: '/dashboard', icon: LayoutDashboard },
        { name: 'Inbox', href: '/inbox', icon: MessageSquare },
        { name: 'Contacts', href: '/contacts', icon: Users },
        { name: 'Settings', href: '/settings', icon: Settings },
      ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
    >
      <div className="flex items-stretch justify-around h-14 px-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition touch-manipulation min-w-0 ${
                active
                  ? 'text-emerald-600'
                  : 'text-slate-500 active:text-slate-800'
              }`}
            >
              <div
                className={`p-1 rounded-lg transition ${
                  active ? 'bg-emerald-50 text-emerald-600' : ''
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <span className="truncate leading-none">{item.name}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open full navigation menu"
          className="flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-500 active:text-slate-800 transition touch-manipulation min-w-0"
        >
          <div className="p-1 rounded-lg">
            <Menu className="w-4 h-4" />
          </div>
          <span className="truncate leading-none">Menu</span>
        </button>
      </div>
    </nav>
  );
}
