'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { Smartphone, CheckCircle2, Copy, Activity, ShieldCheck, AlertCircle } from 'lucide-react';

export default function WhatsAppSettings() {
  const [account, setAccount] = useState<any>(null);
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [displayNumber, setDisplayNumber] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [webhookVerifyToken, setWebhookVerifyToken] = useState('');
  const [appOrigin, setAppOrigin] = useState(
    (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);

  const fetchAccount = async () => {
    try {
      const res = await api.get('/whatsapp/account');
      if (res.account) {
        setAccount(res.account);
        setPhoneNumberId(res.account.phone_number_id || '');
        setWabaId(res.account.whatsapp_business_account_id || '');
        setDisplayNumber(res.account.display_phone_number || '');
        setWebhookVerifyToken(res.account.webhook_verify_token || '');
      }
    } catch (err) {
      console.error('Fetch account error:', err);
    }
  };

  useEffect(() => {
    fetchAccount();
    const configured = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
    if (configured) {
      setAppOrigin(configured);
    } else if (typeof window !== 'undefined') {
      setAppOrigin(window.location.origin.replace(/\/$/, ''));
    }
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setTestResult(null);
    try {
      const res = await api.post('/whatsapp/connect', {
        phone_number_id: phoneNumberId,
        whatsapp_business_account_id: wabaId,
        display_phone_number: displayNumber,
        access_token: accessToken || undefined,
        webhook_verify_token: webhookVerifyToken.trim() || undefined,
      });
      setAccount(res.data);
      if (res.data?.webhook_verify_token) {
        setWebhookVerifyToken(res.data.webhook_verify_token);
      }
      setAccessToken('');
      alert('WhatsApp Cloud API credentials saved successfully!');
      // Auto run test to verify with Meta
      handleTestConnection();
    } catch (err: any) {
      alert(err.message || 'Failed to save credentials');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await api.post('/whatsapp/test', {});
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'Failed to connect to Meta Graph API',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const callbackUrl = appOrigin ? `${appOrigin}/api/webhooks/whatsapp` : '/api/webhooks/whatsapp';
  const isHttpsCallback = callbackUrl.startsWith('https://');
  const displayVerifyToken = webhookVerifyToken || account?.webhook_verify_token || '';

  const copyText = (text: string, type: 'url' | 'token') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    if (type === 'url') {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    }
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

        {/* Live Test Results Banner */}
        {testResult && (
          <div
            className={`mt-4 p-4 rounded-xl border text-xs flex items-start gap-3 ${
              testResult.success
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {testResult.success ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold">
                {testResult.success ? 'Meta API Connection Verified!' : 'Meta API Connection Error'}
              </div>
              <p>{testResult.message}</p>
              {testResult.data && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[11px] font-mono">
                  <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Verified Name</span>
                    <strong className="text-slate-900">{testResult.data.verified_name || 'N/A'}</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Display Number</span>
                    <strong className="text-slate-900">{testResult.data.display_phone_number}</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Status</span>
                    <strong className="text-emerald-700">{testResult.data.code_verification_status}</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Quality</span>
                    <strong className="text-emerald-700">{testResult.data.quality_rating}</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number ID *</label>
              <input
                type="text"
                required
                placeholder="e.g. 1500799849779380"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WhatsApp Business Account ID (WABA ID) *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 1139128798923723"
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
                placeholder="+91 98XXXXXXXX"
                value={displayNumber}
                onChange={(e) => setDisplayNumber(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Permanent System Access Token</label>
                {account?.has_token && (
                  <span className="text-[10px] text-emerald-600 font-medium flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Token saved ({account.masked_token})</span>
                  </span>
                )}
              </div>
              <input
                type="password"
                placeholder={account?.has_token ? '•••••••••••••••• (Leave blank to keep existing)' : 'EAAG...'}
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Webhook Verify Token
            </label>
            <input
              type="text"
              placeholder="Leave blank to auto-generate or use server WHATSAPP_WEBHOOK_VERIFY_TOKEN"
              value={webhookVerifyToken}
              onChange={(e) => setWebhookVerifyToken(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
            >
              <Activity className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : 'text-emerald-600'}`} />
              <span>{isTesting ? 'Testing Meta Connection...' : 'Test Meta Connection'}</span>
            </button>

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
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-bold text-slate-900 text-sm">Meta Webhook Configuration</h3>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
              isHttpsCallback
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {isHttpsCallback ? 'HTTPS Endpoint Ready' : 'HTTPS Required in Production'}
          </span>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Copy these values into your Meta Developer Portal under{' '}
          <strong>WhatsApp &gt; Configuration &gt; Webhook</strong> and subscribe to <strong>messages</strong>.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Callback URL (Paste in Meta Developer Portal)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={callbackUrl}
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-mono font-bold"
              />
              <button
                type="button"
                onClick={() => copyText(callbackUrl, 'url')}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedUrl ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              * Meta requires a live public HTTPS URL with a valid SSL certificate. Configure{' '}
              <code>NEXT_PUBLIC_APP_URL</code> in your server environment file.
            </p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">Verify Token</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={displayVerifyToken}
                placeholder="Save a Webhook Verify Token above or set WHATSAPP_WEBHOOK_VERIFY_TOKEN"
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 font-mono font-bold"
              />
              <button
                type="button"
                disabled={!displayVerifyToken}
                onClick={() => copyText(displayVerifyToken, 'token')}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedToken ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
