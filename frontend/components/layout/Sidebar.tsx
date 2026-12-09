'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser, isManagerUser, canUserSendCampaigns, canUserManageGroups } from '@/lib/department';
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
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';

interface SidebarProps {
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface NavItemConfig {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}

export default function Sidebar({
  isMobileOpen = false,
  onMobileClose,
  isCollapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const pathname = usePathname();
  const { user, tenant, logout } = useAuth();

  const isContactsActive = pathname === '/contacts' || pathname.startsWith('/contacts/');
  const [contactsToggleOverride, setContactsToggleOverride] = useState<{
    pathname: string;
    open: boolean;
  } | null>(null);
  const contactsOpen =
    contactsToggleOverride?.pathname === pathname ? contactsToggleOverride.open : isContactsActive;

  const [hoveredTooltip, setHoveredTooltip] = useState<{ label: string; top: number } | null>(null);
  const [contactsPopover, setContactsPopover] = useState<{ top: number; pathname: string } | null>(
    null
  );
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const logoUrl = tenant?.settings?.logo_url?.trim() || '';
  const showLogo = Boolean(logoUrl) && failedLogoUrl !== logoUrl;
  const contactsTriggerRef = useRef<HTMLButtonElement>(null);
  const contactsPopoverRef = useRef<HTMLDivElement>(null);

  const isContactsPopoverOpen = Boolean(
    isCollapsed && contactsPopover && contactsPopover.pathname === pathname
  );

  const isScoped = isScopedDepartmentUser(user);
  const isManager = isManagerUser(user);
  const canUseCampaigns = canUserSendCampaigns(user);
  const canUseGroups = canUserManageGroups(user);
  const canManageSettings =
    !isScoped && (user?.role === 'System Admin' || user?.permissions?.includes('manage_settings'));
  const canManageTeam =
    isManager ||
    (!isScoped && (user?.role === 'System Admin' || user?.permissions?.includes('manage_team')));

  const prevPathnameRef = useRef(pathname);
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      onMobileClose?.();
    }
  }, [pathname, onMobileClose]);

  useEffect(() => {
    if (!isContactsPopoverOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        contactsTriggerRef.current?.contains(target) ||
        contactsPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setContactsPopover(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContactsPopover(null);
      }
    };

    const handleResize = () => {
      if (window.innerWidth < 768) {
        setContactsPopover(null);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [isContactsPopoverOpen]);

  const showCollapsedTooltip = (
    e: React.MouseEvent<HTMLElement> | React.FocusEvent<HTMLElement>,
    label: string
  ) => {
    if (!isCollapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setHoveredTooltip({
      label,
      top: rect.top + rect.height / 2,
    });
  };

  const clearCollapsedTooltip = () => {
    setHoveredTooltip(null);
  };

  const handleToggleCollapseClick = () => {
    setHoveredTooltip(null);
    setContactsPopover(null);
    onToggleCollapse?.();
  };

  const handleContactsClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

    if (isCollapsed && isDesktop) {
      const rect = e.currentTarget.getBoundingClientRect();
      const maxTop = typeof window !== 'undefined' ? Math.max(12, window.innerHeight - 172) : rect.top;
      const top = Math.min(rect.top, maxTop);
      setHoveredTooltip(null);
      setContactsPopover((prev) =>
        prev && prev.pathname === pathname ? null : { top, pathname }
      );
      return;
    }

    setContactsToggleOverride({ pathname, open: !contactsOpen });
  };

  const primaryLinksBeforeContacts: NavItemConfig[] = [
    {
      href: '/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      active: pathname === '/dashboard',
    },
    {
      href: '/inbox',
      label: 'Inbox',
      icon: MessageSquare,
      active: pathname.startsWith('/inbox'),
    },
  ];

  const primaryLinksAfterContacts: NavItemConfig[] = [
    ...(canUseCampaigns
      ? [
          {
            href: '/campaigns',
            label: 'Campaigns',
            icon: Megaphone,
            active: pathname.startsWith('/campaigns'),
          },
        ]
      : []),
    {
      href: '/templates',
      label: 'Templates',
      icon: FileCode,
      active: pathname.startsWith('/templates'),
    },
    ...(canManageTeam
      ? [
          {
            href: '/team',
            label: 'Team',
            icon: UserCheck,
            active: pathname.startsWith('/team'),
          },
        ]
      : []),
    {
      href: '/settings',
      label: canManageSettings ? 'Settings' : 'My Profile',
      icon: Settings,
      active: pathname.startsWith('/settings'),
    },
  ];

  const contactSubItems = [
    { href: '/contacts', label: 'Contact List', active: pathname === '/contacts' },
    ...(canUseGroups
      ? [
          {
            href: '/contacts/groups',
            label: 'Contact Groups',
            active: pathname.startsWith('/contacts/groups'),
          },
        ]
      : []),
    {
      href: '/contacts/opt-in-out',
      label: 'Opt-In / Opt-Out',
      active: pathname.startsWith('/contacts/opt-in-out'),
    },
  ];

  const renderNavLink = (item: NavItemConfig) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-label={item.label}
        onClick={() => {
          clearCollapsedTooltip();
          setContactsPopover(null);
          onMobileClose?.();
        }}
        onMouseEnter={(e) => showCollapsedTooltip(e, item.label)}
        onMouseLeave={clearCollapsedTooltip}
        onFocus={(e) => showCollapsedTooltip(e, item.label)}
        onBlur={clearCollapsedTooltip}
        className={`flex items-center rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap overflow-hidden border ${
          isCollapsed
            ? 'justify-between px-3 py-2 md:justify-center md:px-0 md:py-2.5'
            : 'justify-between px-3 py-2'
        } ${
          item.active
            ? 'bg-emerald-500/15 text-emerald-400 font-semibold border-emerald-500/20 shadow-sm'
            : 'border-transparent hover:bg-slate-800/80 hover:text-white'
        }`}
      >
        <div className={`flex items-center min-w-0 ${isCollapsed ? 'gap-2.5 md:gap-0' : 'gap-2.5'}`}>
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isCollapsed ? 'md:w-[18px] md:h-[18px]' : ''
            } ${item.active ? 'text-emerald-400' : 'text-slate-400'}`}
          />
          <span className={`truncate ${isCollapsed ? 'md:hidden' : ''}`}>{item.label}</span>
        </div>
      </Link>
    );
  };

  const brandName = tenant?.name || 'B2B Exports LLC';
  const workspaceRoleLabel = user?.role ? `${user.role} Workspace` : 'Organization Workspace';
  const showFloatingTooltip =
    Boolean(isCollapsed && hoveredTooltip) &&
    !(isContactsPopoverOpen && hoveredTooltip?.label === 'Contacts');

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
        aria-label="Primary navigation"
        className={`w-64 ${
          isCollapsed ? 'md:w-[4.5rem]' : 'md:w-64'
        } bg-slate-900 border-r border-slate-800 flex flex-col h-[100dvh] fixed left-0 top-0 z-50 md:z-30 select-none text-slate-300 transition-[width,transform] duration-200 ease-out pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Desktop Collapse / Expand Toggle */}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={handleToggleCollapseClick}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCollapsed}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:flex items-center justify-center w-6 h-6 rounded-full bg-slate-900 hover:bg-emerald-600 text-slate-300 hover:text-white border border-slate-700 hover:border-emerald-500 shadow-md absolute -right-3 top-[calc(1rem+env(safe-area-inset-top))] z-10 transition-colors"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
        )}

        {/* Brand Header */}
        <div
          onMouseEnter={(e) => showCollapsedTooltip(e, brandName)}
          onMouseLeave={clearCollapsedTooltip}
          className={`h-14 shrink-0 flex items-center border-b border-slate-800 overflow-hidden ${
            isCollapsed ? 'px-4 gap-2.5 md:px-0 md:justify-center md:gap-0' : 'px-4 gap-2.5'
          }`}
        >
          {showLogo ? (
            <img
              key={logoUrl}
              src={logoUrl}
              alt={tenant?.name || 'Company Logo'}
              onError={() => setFailedLogoUrl(logoUrl)}
              className="h-8 w-8 rounded-xl object-cover border border-slate-700 shadow-md shrink-0"
            />
          ) : (
            <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center text-white font-bold text-base shadow-lg shadow-emerald-500/20 shrink-0">
              {tenant?.name?.charAt(0) || 'B'}
            </div>
          )}
          <div className={`flex flex-col truncate flex-1 min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
            <span className="font-bold text-white text-sm tracking-tight leading-tight truncate">
              {brandName}
            </span>
            <span className="text-[10px] text-emerald-400 font-medium truncate">WhatsApp CRM</span>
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
          <div
            onMouseEnter={(e) =>
              showCollapsedTooltip(e, `${tenant.name} · ${workspaceRoleLabel}`)
            }
            onMouseLeave={clearCollapsedTooltip}
            className={`mt-3 bg-slate-800/60 rounded-xl border border-slate-700/60 flex items-center shrink-0 overflow-hidden ${
              isCollapsed
                ? 'mx-3 px-2.5 py-1.5 gap-2 md:mx-2.5 md:px-0 md:py-2 md:justify-center md:gap-0'
                : 'mx-3 px-2.5 py-1.5 gap-2'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <div className={`truncate flex-1 min-w-0 ${isCollapsed ? 'md:hidden' : ''}`}>
              <div className="text-[11px] font-semibold text-white truncate">{tenant.name}</div>
              <div className="text-[10px] text-slate-400 capitalize truncate">
                {workspaceRoleLabel}
              </div>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav
          onScroll={() => {
            clearCollapsedTooltip();
            setContactsPopover(null);
          }}
          className={`flex-1 py-3 space-y-0.5 overflow-y-auto overflow-x-hidden ${
            isCollapsed ? 'px-2.5 md:px-2' : 'px-2.5'
          }`}
        >
          {primaryLinksBeforeContacts.map(renderNavLink)}

          {/* Contacts Dropdown (inline accordion when expanded/mobile, floating popover when collapsed on desktop) */}
          <div>
            <button
              ref={contactsTriggerRef}
              type="button"
              onClick={handleContactsClick}
              aria-label="Contacts"
              aria-expanded={isCollapsed ? isContactsPopoverOpen : contactsOpen}
              onMouseEnter={(e) => showCollapsedTooltip(e, 'Contacts')}
              onMouseLeave={clearCollapsedTooltip}
              onFocus={(e) => showCollapsedTooltip(e, 'Contacts')}
              onBlur={clearCollapsedTooltip}
              className={`w-full flex items-center rounded-xl text-[13px] font-medium transition-colors whitespace-nowrap overflow-hidden border ${
                isCollapsed
                  ? 'justify-between px-3 py-2 md:justify-center md:px-0 md:py-2.5'
                  : 'justify-between px-3 py-2'
              } ${
                isContactsActive
                  ? isCollapsed
                    ? 'bg-slate-800/90 text-white font-semibold border-transparent md:bg-emerald-500/15 md:text-emerald-400 md:border-emerald-500/20 md:shadow-sm'
                    : 'bg-slate-800/90 text-white font-semibold border-transparent'
                  : 'border-transparent hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <div
                className={`flex items-center min-w-0 ${isCollapsed ? 'gap-2.5 md:gap-0' : 'gap-2.5'}`}
              >
                <Users
                  className={`w-4 h-4 shrink-0 ${
                    isCollapsed ? 'md:w-[18px] md:h-[18px]' : ''
                  } ${isContactsActive ? 'text-emerald-400' : 'text-slate-400'}`}
                />
                <span className={`truncate ${isCollapsed ? 'md:hidden' : ''}`}>Contacts</span>
              </div>
              <span className={`shrink-0 ${isCollapsed ? 'md:hidden' : ''}`}>
                {contactsOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                )}
              </span>
            </button>

            {/* Contacts Submenu (Expanded / Mobile Drawer) */}
            {contactsOpen && (
              <div
                className={`mt-1 ml-3.5 pl-2.5 border-l border-slate-800 space-y-0.5 ${
                  isCollapsed ? 'md:hidden' : ''
                }`}
              >
                {contactSubItems.map((subItem) => (
                  <Link
                    key={subItem.href}
                    href={subItem.href}
                    onClick={() => onMobileClose?.()}
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap truncate ${
                      subItem.active
                        ? 'text-emerald-400 font-bold bg-emerald-500/10'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                    <span className="truncate">{subItem.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {primaryLinksAfterContacts.map(renderNavLink)}
        </nav>

        {/* Footer Profile & Logout */}
        <div
          className={`shrink-0 border-t border-slate-800 bg-slate-900/50 overflow-hidden ${
            isCollapsed ? 'p-3 md:px-2 md:py-3' : 'p-3'
          }`}
        >
          <div
            className={
              isCollapsed
                ? 'md:[&_button]:px-0 md:[&_button]:justify-center md:[&_span]:hidden'
                : ''
            }
          >
            <InstallAppButton variant="sidebar" className="mb-2" />
          </div>
          <div
            className={`flex items-center rounded-xl transition ${
              isCollapsed
                ? 'justify-between p-2 hover:bg-slate-800/60 md:flex-col md:items-center md:gap-2 md:p-1 md:hover:bg-transparent'
                : 'justify-between p-2 hover:bg-slate-800/60'
            }`}
          >
            <Link
              href="/settings"
              aria-label={user?.name ? `${user.name} · Edit Profile` : 'Edit Profile'}
              title={isCollapsed ? undefined : 'Edit Profile'}
              onClick={() => {
                clearCollapsedTooltip();
                setContactsPopover(null);
                onMobileClose?.();
              }}
              onMouseEnter={(e) =>
                showCollapsedTooltip(
                  e,
                  user?.name ? `${user.name} · Edit Profile` : 'Edit Profile'
                )
              }
              onMouseLeave={clearCollapsedTooltip}
              onFocus={(e) =>
                showCollapsedTooltip(
                  e,
                  user?.name ? `${user.name} · Edit Profile` : 'Edit Profile'
                )
              }
              onBlur={clearCollapsedTooltip}
              className={`flex items-center gap-2.5 truncate hover:opacity-90 transition group ${
                isCollapsed
                  ? 'flex-1 mr-2 md:flex-none md:mr-0 md:justify-center md:p-1 md:rounded-xl md:hover:bg-slate-800/60'
                  : 'flex-1 mr-2'
              }`}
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
              <div className={`truncate ${isCollapsed ? 'md:hidden' : ''}`}>
                <div className="text-xs font-medium text-white truncate group-hover:text-emerald-400 transition">
                  {user?.name}
                </div>
                <div className="text-[10px] text-slate-400 capitalize truncate">
                  {user?.role?.replace('_', ' ')}
                </div>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => {
                clearCollapsedTooltip();
                setContactsPopover(null);
                logout();
              }}
              aria-label="Log out"
              title={isCollapsed ? undefined : 'Log out'}
              onMouseEnter={(e) => showCollapsedTooltip(e, 'Log out')}
              onMouseLeave={clearCollapsedTooltip}
              onFocus={(e) => showCollapsedTooltip(e, 'Log out')}
              onBlur={clearCollapsedTooltip}
              className={`p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition shrink-0 ${
                isCollapsed ? 'md:w-10 md:h-9 md:flex md:items-center md:justify-center md:rounded-xl' : ''
              }`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop Collapsed Floating Tooltip */}
        {showFloatingTooltip && hoveredTooltip && (
          <div
            role="tooltip"
            style={{ top: hoveredTooltip.top }}
            className="hidden md:block fixed left-[4.85rem] -translate-y-1/2 z-50 pointer-events-none px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium border border-slate-700 shadow-xl whitespace-nowrap"
          >
            {hoveredTooltip.label}
          </div>
        )}

        {/* Desktop Collapsed Contacts Flyout Menu */}
        {isContactsPopoverOpen && contactsPopover && (
          <div
            ref={contactsPopoverRef}
            role="menu"
            aria-label="Contacts submenu"
            style={{ top: contactsPopover.top }}
            className="hidden md:block fixed left-[4.85rem] z-50 min-w-[196px] bg-slate-900 border border-slate-700/90 rounded-xl shadow-2xl p-1.5 space-y-0.5"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1">
              Contacts
            </div>
            {contactSubItems.map((subItem) => (
              <Link
                key={subItem.href}
                href={subItem.href}
                role="menuitem"
                onClick={() => setContactsPopover(null)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  subItem.active
                    ? 'bg-emerald-500/15 text-emerald-400 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
                <span>{subItem.label}</span>
              </Link>
            ))}
          </div>
        )}
      </aside>
    </>
  );
}
