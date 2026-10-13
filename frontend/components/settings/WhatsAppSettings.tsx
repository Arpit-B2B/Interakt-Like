'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { Smartphone, Key, ShieldCheck, CheckCircle2, Copy } from 'lucide-react';

export default function WhatsAppSettings() {
  const [account, setAccount] = useState<any>(null);
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [displayNumber, setDisplayNumber] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api.get('/whatsapp/account').then((res) => {
      if (res.account) {
        setAccount(res.account);
        setPhoneNumberId(res.account.phone_number_id || '');
        setWabaId(res.account.whatsapp_business_account_id || '');
        setDisplayNumber(res.account.display_phone_number || '');
      }
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await api.post('/whatsapp/connect', {
        phone_number_id: phoneNumberId,
        whatsapp_business_account_id: wabaId,
        display_phone_number: displayNumber,
        access_token: accessToken || 'sample_token',
      });
      setAccount(res.data);
      alert('WhatsApp Cloud API credentials saved successfully!');
    } catch (err: any) {
      alert(err.message || 'Failed to save credentials');
    } finally {
      setIsSaving(false);
    }
  };

  const webhookUrl = 'http://127.0.0.1:8000/api/webhooks/whatsapp';

  const copyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* 1. Connection Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Meta WhatsApp Cloud API Integration</h3>
              <p className="text-xs text-slate-500">
                Connect your Meta Developer app credentials to send and receive WhatsApp messages.
              </p>
            </div>
          </div>
          {account?.status === 'connected' ? (
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Connected</span>
            </span>
          ) : (
            <span className="px-3 py-1 bg-slate-100 text-slate-600 rounded-full text-xs font-bold">
              Not Connected
            </span>
          )}
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number ID *</label>
              <input
                type="text"
                required
                placeholder="e.g. 1092837465"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">WhatsApp Business Account ID (WABA ID) *</label>
              <input
                type="text"
                required
                placeholder="e.g. 9988776655"
                value={wabaId}
                onChange={(e) => setWabaId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Display WhatsApp Number *</label>
              <input
                type="text"
                required
                placeholder="+91 98765 00000"
                value={displayNumber}
                onChange={(e) => setDisplayNumber(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Permanent System Access Token</label>
              <input
                type="password"
                placeholder="EAAG..."
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              {isSaving ? 'Connecting...' : 'Save & Connect Account'}
            </button>
          </div>
        </form>
      </div>

      {/* 2. Webhook Instructions Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <h3 className="font-bold text-slate-900 text-sm mb-1">Meta Webhook Configuration</h3>
        <p className="text-xs text-slate-500 mb-4">
          Add these endpoints into your Meta App Dashboard under WhatsApp &gt; Configuration &gt; Webhook.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Callback URL</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-mono"
              />
              <button
                type="button"
                onClick={copyWebhook}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Verify Token</label>
            <input
              type="text"
              readOnly
              value="inerakt_webhook_secret_token"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-mono"
            />
          </div>
        </div>
      </div>
    </div>
  );
}