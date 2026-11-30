'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Kanban,
  CheckSquare,
  Megaphone,
  FileCode,
  ShieldAlert,
  Settings,
  LogOut,
  Building2,
  UserCheck,
  ChevronDown,
  ChevronRight,
  Layers,
} from 'lucide-react';

export default function Sidebar() {
  const pathname = usePathname();
  const { user, tenant, logout } = useAuth();

  const isContactsActive = pathname === '/contacts' || pathname.startsWith('/contacts/');
  const [contactsOpen, setContactsOpen] = useState(isContactsActive);

  useEffect(() => {
    if (isContactsActive) {
      setContactsOpen(true);
    }
  }, [pathname, isContactsActive]);

  const canManageSettings = user?.role === 'System Admin' || user?.permissions?.includes('manage_settings');
  const canManageTeam = user?.role === 'System Admin' || user?.permissions?.includes('manage_team');

  return (
    <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col h-screen fixed left-0 top-0 z-30 select-none text-slate-300">
      {/* Brand Header */}
      <div className="h-16 flex items-center px-6 border-b border-slate-800 gap-3">
        {tenant?.settings?.logo_url ? (
          <img
            src={tenant.settings.logo_url}
            alt={tenant.name || 'Company Logo'}
            className="h-9 w-9 rounded-xl object-cover border border-slate-700 shadow-md"
          />
        ) : (
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white font-bold text-lg shadow-lg shadow-emerald-500/20">
            {tenant?.name?.charAt(0) || 'W'}
          </div>
        )}
        <div className="flex flex-col truncate">
          <span className="font-bold text-white text-base tracking-tight leading-tight truncate">
            {tenant?.name || 'WhatsApp Platform'}
          </span>
          <span className="text-[11px] text-emerald-400 font-medium">WhatsApp CRM Engine</span>
        </div>
      </div>

      {/* Company Workspace Indicator */}
      {tenant && (
        <div className="mx-4 mt-4 px-3 py-2 bg-slate-800/60 rounded-xl border border-slate-750 flex items-center gap-2.5">
          <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="truncate flex-1">
            <div className="text-xs font-semibold text-white truncate">{tenant.name}</div>
            <div className="text-[10px] text-slate-400 capitalize">
              {user?.role ? `${user.role} Workspace` : 'In-House Organization'}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {/* Dashboard */}
        <Link
          href="/dashboard"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname === '/dashboard'
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <LayoutDashboard className={`w-4 h-4 ${pathname === '/dashboard' ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Dashboard</span>
          </div>
        </Link>

        {/* Inbox */}
        <Link
          href="/inbox"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/inbox')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <MessageSquare className={`w-4 h-4 ${pathname.startsWith('/inbox') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Inbox</span>
          </div>
        </Link>

        {/* Contacts Dropdown */}
        <div>
          <button
            type="button"
            onClick={() => setContactsOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
              isContactsActive
                ? 'bg-slate-800/90 text-white font-semibold'
                : 'hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-3">
              <Users className={`w-4 h-4 ${isContactsActive ? 'text-emerald-400' : 'text-slate-400'}`} />
              <span>Contacts</span>
            </div>
            {contactsOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {/* Contacts Submenu */}
          {contactsOpen && (
            <div className="mt-1 ml-4 pl-3 border-l border-slate-800 space-y-1">
              <Link
                href="/contacts"
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                  pathname === '/contacts'
                    ? 'text-emerald-400 font-bold bg-emerald-500/10'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                <span>Contact List</span>
              </Link>

              <Link
                href="/contacts/groups"
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                  pathname.startsWith('/contacts/groups')
                    ? 'text-emerald-400 font-bold bg-emerald-500/10'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                <span>Contact Groups</span>
              </Link>

              <Link
                href="/contacts/opt-in-out"
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                  pathname.startsWith('/contacts/opt-in-out')
                    ? 'text-emerald-400 font-bold bg-emerald-500/10'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                <span>Opt-In / Opt-Out</span>
              </Link>
            </div>
          )}
        </div>

        {/* WhatsApp Campaigns */}
        <Link
          href="/campaigns"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/campaigns')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Megaphone className={`w-4 h-4 ${pathname.startsWith('/campaigns') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Campaigns</span>
          </div>
        </Link>

        {/* Templates */}
        <Link
          href="/templates"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/templates')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <FileCode className={`w-4 h-4 ${pathname.startsWith('/templates') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Templates</span>
          </div>
        </Link>

        {/* Pipeline */}
        <Link
          href="/pipeline"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/pipeline')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Kanban className={`w-4 h-4 ${pathname.startsWith('/pipeline') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Pipeline</span>
          </div>
        </Link>

        {/* Tasks */}
        <Link
          href="/tasks"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/tasks')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <CheckSquare className={`w-4 h-4 ${pathname.startsWith('/tasks') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Tasks</span>
          </div>
        </Link>

        {/* Team */}
        <Link
          href="/team"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/team')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <UserCheck className={`w-4 h-4 ${pathname.startsWith('/team') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>{canManageTeam ? 'Team' : 'Team Directory'}</span>
          </div>
        </Link>

        {/* Settings */}
        <Link
          href="/settings"
          className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
            pathname.startsWith('/settings')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <Settings className={`w-4 h-4 ${pathname.startsWith('/settings') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>{canManageSettings ? 'Settings' : 'My Profile'}</span>
          </div>
        </Link>
      </nav>

      {/* Footer Profile & Logout */}
      <div className="p-3 border-t border-slate-800 bg-slate-900/50">
        <div className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-800/60 transition">
          <Link
            href="/settings"
            title="Edit Profile"
            className="flex items-center gap-2.5 truncate hover:opacity-90 transition group flex-1 mr-2"
          >
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt={user.name}
                className="w-8 h-8 rounded-full object-cover border border-slate-600 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center font-bold text-xs text-white border border-slate-600 shrink-0">
                {user?.name?.charAt(0) || 'U'}
              </div>
            )}
            <div className="truncate">
              <div className="text-xs font-medium text-white truncate group-hover:text-emerald-400 transition">
                {user?.name}
              </div>
              <div className="text-[10px] text-slate-400 capitalize">
                {user?.role?.replace('_', ' ')}
              </div>
            </div>
          </Link>
          <button
            onClick={() => logout()}
            title="Log out"
            className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
