'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import GeneralSettings from '@/components/settings/GeneralSettings';
import WhatsAppSettings from '@/components/settings/WhatsAppSettings';
import RolesPermissionsSettings from '@/components/settings/RolesPermissionsSettings';
import SubscriptionSettings from '@/components/settings/SubscriptionSettings';
import ProfileSettings from '@/components/settings/ProfileSettings';
import CrmIntegrationSettings from '@/components/settings/CrmIntegrationSettings';
import CampaignAccessSettings from '@/components/settings/CampaignAccessSettings';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser, canUserManageCampaignAccess } from '@/lib/department';
import {
  Building2,
  Smartphone,
  ShieldCheck,
  CreditCard,
  User,
  ShieldAlert,
  ArrowRight,
  Link2,
  Megaphone,
} from 'lucide-react';

export default function SettingsPage() {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const canManageCampaignAccess = canUserManageCampaignAccess(user);

  const canManageSettings =
    !isScoped &&
    (user?.role === 'System Admin' || user?.permissions?.includes('manage_settings'));
  const canManageRoles =
    !isScoped &&
    (user?.role === 'System Admin' || user?.permissions?.includes('manage_roles'));

  // Define full tab catalog based on dynamic permissions
  const allTabs = [
    {
      id: 'profile',
      label: 'My Profile',
      icon: User,
      visible: true,
    },
    {
      id: 'general',
      label: 'General & Branding',
      icon: Building2,
      visible: Boolean(canManageSettings),
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp Cloud API',
      icon: Smartphone,
      visible: Boolean(canManageSettings),
    },
    {
      id: 'roles',
      label: 'Roles & Permissions',
      icon: ShieldCheck,
      visible: Boolean(canManageRoles),
    },
    {
      id: 'campaign_access',
      label: 'Campaign Access',
      icon: Megaphone,
      visible: Boolean(canManageCampaignAccess),
    },
    {
      id: 'crm',
      label: 'CRM & API Integration',
      icon: Link2,
      visible: Boolean(canManageSettings),
    },
  ];

  // Filter tabs for the authenticated user
  const allowedTabs = allTabs.filter((tab) => tab.visible);

  const [activeTab, setActiveTab] = useState<string>('profile');

  // Set default active tab based on permissions
  useEffect(() => {
    if (canManageSettings) {
      setActiveTab('general');
    } else {
      setActiveTab('profile');
    }
  }, [canManageSettings]);

  // Page title & subtitle based on permissions
  const pageTitle =
    canManageSettings || canManageRoles
      ? 'Company Workspace & Settings'
      : 'My Account & Profile';

  const pageSubtitle =
    canManageSettings || canManageRoles
      ? 'Manage company branding, WhatsApp Cloud credentials, team permissions, and CRM integration'
      : 'Manage your personal profile, credentials, and notification preferences';

  return (
    <AppLayout title={pageTitle} subtitle={pageSubtitle}>
      <div className="space-y-6">
        {/* Role Notice for Agents / Non-Admins */}
        {!canManageSettings && !canManageRoles && (
          <div className="p-3 bg-emerald-50 border border-emerald-200/80 rounded-2xl flex items-center justify-between text-xs text-emerald-800">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>
                <strong>Profile Workspace:</strong> You can update your display name, contact email,
                avatar, and password below.
              </span>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
              {user?.role || 'Team Member'}
            </span>
          </div>
        )}

        {/* Navigation Tabs */}
        {allowedTabs.length > 0 && (
          <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto pb-px">
            {allowedTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;

              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-3 px-4 font-bold text-xs flex items-center gap-2 border-b-2 whitespace-nowrap transition ${
                    isActive
                      ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50 rounded-t-xl'
                      : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Tab Content Panes */}
        <div>
          {activeTab === 'general' && canManageSettings && <GeneralSettings />}
          {activeTab === 'whatsapp' && canManageSettings && <WhatsAppSettings />}
          {activeTab === 'roles' && canManageRoles && <RolesPermissionsSettings />}
          {activeTab === 'campaign_access' && canManageCampaignAccess && (
            <CampaignAccessSettings onOpenRolesTab={() => setActiveTab('roles')} />
          )}
          {activeTab === 'crm' && canManageSettings && <CrmIntegrationSettings />}
          {activeTab === 'profile' && <ProfileSettings />}
        </div>
      </div>
    </AppLayout>
  );
}
