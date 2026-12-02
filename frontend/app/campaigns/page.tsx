'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import CampaignList from '@/components/campaigns/CampaignList';
import CampaignAccessRestricted from '@/components/campaigns/CampaignAccessRestricted';
import { api } from '@/lib/apiClient';
import { Campaign } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { canUserSendCampaigns } from '@/lib/department';

export default function CampaignsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const canUseCampaigns = canUserSendCampaigns(user);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [metrics, setMetrics] = useState({
    total_campaigns: 0,
    total_recipients: 0,
    total_sent: 0,
    total_delivered: 0,
    total_read: 0,
    total_failed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchCampaigns = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set('search', searchTerm);
      if (statusFilter && statusFilter !== 'all') params.set('status', statusFilter);

      const res = await api.get(`/campaigns?${params.toString()}`);
      setCampaigns(res.campaigns || []);
      if (res.metrics) {
        setMetrics(res.metrics);
      }
    } catch (err) {
      console.error('Failed to load campaigns:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading || !user) return;
    if (!canUseCampaigns) {
      setLoading(false);
      return;
    }
    fetchCampaigns();
  }, [searchTerm, statusFilter, authLoading, canUseCampaigns]);

  const handleDeleteCampaign = async (campaign: Campaign) => {
    if (!confirm(`Are you sure you want to delete campaign "${campaign.name}"?`)) return;
    try {
      await api.delete(`/campaigns/${campaign.id}`);
      fetchCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to delete campaign');
    }
  };

  const handleSendNow = async (campaign: Campaign) => {
    if (!confirm(`Are you sure you want to dispatch campaign "${campaign.name}" now?`)) return;
    try {
      await api.post(`/campaigns/${campaign.id}/send`);
      fetchCampaigns();
    } catch (err: any) {
      alert(err.message || 'Failed to dispatch campaign');
    }
  };

  return (
    <AppLayout
      title="WhatsApp Campaign Management"
      subtitle="Broadcast marketing & utility messages to segmented audiences using approved WhatsApp templates"
    >
      {!canUseCampaigns ? (
        <CampaignAccessRestricted featureName="WhatsApp Campaigns" />
      ) : (
        <CampaignList
          campaigns={campaigns}
          metrics={metrics}
          loading={loading}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          onDeleteCampaign={handleDeleteCampaign}
          onSendNow={handleSendNow}
        />
      )}
    </AppLayout>
  );
}
