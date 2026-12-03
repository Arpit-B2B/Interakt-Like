'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser, canUserSendCampaigns, canUserManageGroups } from '@/lib/department';
import InstallAppButton from '@/components/pwa/InstallAppButton';
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Megaphone,
  FileCode,
  Settings,
  LogOut,
  Building2,
  UserCheck,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';

interface SidebarProps {
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
}

export default function Sidebar({ isMobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { user, tenant, logout } = useAuth();

  const isContactsActive = pathname === '/contacts' || pathname.startsWith('/contacts/');
  const [contactsOpen, setContactsOpen] = useState(isContactsActive);

  useEffect(() => {
    if (isContactsActive) {
      setContactsOpen(true);
    }
  }, [pathname, isContactsActive]);

  const isScoped = isScopedDepartmentUser(user);
  const canUseCampaigns = canUserSendCampaigns(user);
  const canUseGroups = canUserManageGroups(user);
  const canManageSettings =
    !isScoped && (user?.role === 'System Admin' || user?.permissions?.includes('manage_settings'));
  const canManageTeam =
    !isScoped && (user?.role === 'System Admin' || user?.permissions?.includes('manage_team'));

  const prevPathnameRef = useRef(pathname);
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      onMobileClose?.();
    }
  }, [pathname, onMobileClose]);

  return (
    <>
      {isMobileOpen && (
        <div
          role="presentation"
          onClick={onMobileClose}
          className="md:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 transition-opacity"
        />
      )}
      <aside
        className={`w-60 bg-slate-900 border-r border-slate-800 flex flex-col h-[100dvh] fixed left-0 top-0 z-50 md:z-30 select-none text-slate-300 transition-transform duration-200 ease-out pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="h-14 flex items-center px-4 border-b border-slate-800 gap-2.5">
          {tenant?.settings?.logo_url ? (
            <img
              src={tenant.settings.logo_url}
              alt={tenant.name || 'Company Logo'}
              className="h-8 w-8 rounded-xl object-cover border border-slate-700 shadow-md shrink-0"
            />
          ) : (
            <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white font-bold text-base shadow-lg shadow-emerald-500/20 shrink-0">
              {tenant?.name?.charAt(0) || 'B'}
            </div>
          )}
          <div className="flex flex-col truncate flex-1">
            <span className="font-bold text-white text-sm tracking-tight leading-tight truncate">
              {tenant?.name || 'B2B Exports LLC'}
            </span>
            <span className="text-[10px] text-emerald-400 font-medium">WhatsApp CRM</span>
          </div>
          {onMobileClose && (
            <button
              type="button"
              onClick={onMobileClose}
              aria-label="Close navigation menu"
              className="md:hidden p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition touch-manipulation"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

      {/* Company Workspace Indicator */}
      {tenant && (
        <div className="mx-3 mt-3 px-2.5 py-1.5 bg-slate-800/60 rounded-xl border border-slate-700/60 flex items-center gap-2">
          <Building2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <div className="truncate flex-1">
            <div className="text-[11px] font-semibold text-white truncate">{tenant.name}</div>
            <div className="text-[10px] text-slate-400 capitalize truncate">
              {user?.role ? `${user.role} Workspace` : 'Organization Workspace'}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto">
        {/* Dashboard */}
        <Link
          href="/dashboard"
          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
            pathname === '/dashboard'
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <LayoutDashboard className={`w-4 h-4 ${pathname === '/dashboard' ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Dashboard</span>
          </div>
        </Link>

        {/* Inbox */}
        <Link
          href="/inbox"
          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
            pathname.startsWith('/inbox')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <MessageSquare className={`w-4 h-4 ${pathname.startsWith('/inbox') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Inbox</span>
          </div>
        </Link>

        {/* Contacts Dropdown */}
        <div>
          <button
            type="button"
            onClick={() => setContactsOpen((prev) => !prev)}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
              isContactsActive
                ? 'bg-slate-800/90 text-white font-semibold'
                : 'hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2.5">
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
            <div className="mt-1 ml-3.5 pl-2.5 border-l border-slate-800 space-y-0.5">
              <Link
                href="/contacts"
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  pathname === '/contacts'
                    ? 'text-emerald-400 font-bold bg-emerald-500/10'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                <span>Contact List</span>
              </Link>

              {canUseGroups && (
                <Link
                  href="/contacts/groups"
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    pathname.startsWith('/contacts/groups')
                      ? 'text-emerald-400 font-bold bg-emerald-500/10'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  <span>Contact Groups</span>
                </Link>
              )}

              <Link
                href="/contacts/opt-in-out"
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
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
        {canUseCampaigns && (
          <Link
            href="/campaigns"
            className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
              pathname.startsWith('/campaigns')
                ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
                : 'hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Megaphone className={`w-4 h-4 ${pathname.startsWith('/campaigns') ? 'text-emerald-400' : 'text-slate-400'}`} />
              <span>Campaigns</span>
            </div>
          </Link>
        )}

        {/* Templates */}
        <Link
          href="/templates"
          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
            pathname.startsWith('/templates')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <FileCode className={`w-4 h-4 ${pathname.startsWith('/templates') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>Templates</span>
          </div>
        </Link>

        {/* Team */}
        <Link
          href="/team"
          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
            pathname.startsWith('/team')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <UserCheck className={`w-4 h-4 ${pathname.startsWith('/team') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>{canManageTeam ? 'Team' : 'Team Directory'}</span>
          </div>
        </Link>

        {/* Settings */}
        <Link
          href="/settings"
          className={`flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-medium transition-all ${
            pathname.startsWith('/settings')
              ? 'bg-emerald-500/15 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
              : 'hover:bg-slate-800/80 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Settings className={`w-4 h-4 ${pathname.startsWith('/settings') ? 'text-emerald-400' : 'text-slate-400'}`} />
            <span>{canManageSettings ? 'Settings' : 'My Profile'}</span>
          </div>
        </Link>
      </nav>

      {/* Footer Profile & Logout */}
      <div className="p-3 border-t border-slate-800 bg-slate-900/50">
        <InstallAppButton variant="sidebar" className="mb-2" />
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
    </>
  );
}
