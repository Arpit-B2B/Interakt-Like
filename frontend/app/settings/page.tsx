'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import GeneralSettings from '@/components/settings/GeneralSettings';
import WhatsAppSettings from '@/components/settings/WhatsAppSettings';
import RolesPermissionsSettings from '@/components/settings/RolesPermissionsSettings';
import ProfileSettings from '@/components/settings/ProfileSettings';
import CompanyProfileReadOnly from '@/components/settings/CompanyProfileReadOnly';
import CrmIntegrationSettings from '@/components/settings/CrmIntegrationSettings';
import CampaignAccessSettings from '@/components/settings/CampaignAccessSettings';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser, canUserManageCampaignAccess } from '@/lib/department';
import {
  Building2,
  Smartphone,
  ShieldCheck,
  User,
  Link2,
  Megaphone,
} from 'lucide-react';

export default function SettingsPage() {
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const canManageCampaignAccess = canUserManageCampaignAccess(user);

  const canManageSettings = isAdmin;
  const canManageRoles = isAdmin;

  // Admin gets full workspace & Meta configuration tabs; all non-admins see My Profile + read-only Company Profile (2nd tab)
  const allTabs = isAdmin
    ? [
        {
          id: 'general',
          label: 'General & Branding',
          icon: Building2,
          visible: true,
        },
        {
          id: 'whatsapp',
          label: 'WhatsApp Cloud API',
          icon: Smartphone,
          visible: true,
        },
        {
          id: 'roles',
          label: 'Roles & Permissions',
          icon: ShieldCheck,
          visible: canManageRoles,
        },
        {
          id: 'campaign_access',
          label: 'Campaign Access',
          icon: Megaphone,
          visible: canManageCampaignAccess,
        },
        {
          id: 'crm',
          label: 'CRM & API Integration',
          icon: Link2,
          visible: true,
        },
        {
          id: 'profile',
          label: 'My Profile',
          icon: User,
          visible: true,
        },
      ]
    : [
        {
          id: 'profile',
          label: 'My Profile',
          icon: User,
          visible: true,
        },
        {
          id: 'company_profile',
          label: 'Company Profile',
          icon: Building2,
          visible: true,
        },
      ];

  // Filter tabs for the authenticated user
  const allowedTabs = allTabs.filter((tab) => tab.visible);

  const [activeTab, setActiveTab] = useState<string>('profile');

  // Set default active tab based on Admin vs non-Admin role
  useEffect(() => {
    if (isAdmin) {
      setActiveTab('general');
    } else {
      setActiveTab('profile');
    }
  }, [isAdmin]);

  // Page title & subtitle based on role
  const pageTitle = isAdmin
    ? 'Company Workspace & Settings'
    : 'My Account & Company Profile';

  const pageSubtitle = isAdmin
    ? 'Manage company branding, WhatsApp Cloud credentials, team permissions, and CRM integration'
    : 'Manage your personal profile and view read-only company details with attached Meta number';

  return (
    <AppLayout title={pageTitle} subtitle={pageSubtitle}>
      <div className="space-y-6">
        {/* Role Notice for Non-Admins */}
        {!isAdmin && (
          <div className="p-3 bg-emerald-50 border border-emerald-200/80 rounded-2xl flex items-center justify-between text-xs text-emerald-800 gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>
                <strong>Workspace View:</strong> Update your personal details in My Profile or view Company Profile &amp; attached WhatsApp number in the second tab.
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
          {activeTab === 'company_profile' && !isAdmin && <CompanyProfileReadOnly />}
          {activeTab === 'profile' && <ProfileSettings />}
        </div>
      </div>
    </AppLayout>
  );
}
