'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import {
  Smartphone,
  CheckCircle2,
  Copy,
  Activity,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  Link2,
  Radio,
  RefreshCw,
  Trash2,
} from 'lucide-react';

interface WebhookConfigState {
  callback_url: string;
  configured_app_url: string | null;
  configured_callback_url: string | null;
  active_tunnel_url: string | null;
  tunnel_callback_url: string | null;
  request_origin: string | null;
  local_callback_url: string | null;
  tunnel_mismatch: boolean;
  is_https: boolean;
  verify_token_configured: boolean;
  app_secret_status: {
    env_configured: boolean;
    env_count: number;
    env_masked: string | null;
    account_configured: boolean;
    account_masked: string | null;
    ready: boolean;
  };
}

interface WhatsAppAccountState {
  id: number;
  phone_number_id: string;
  whatsapp_business_account_id: string | null;
  display_phone_number: string | null;
  status: string;
  has_token: boolean;
  masked_token: string | null;
  has_app_secret?: boolean;
  masked_app_secret?: string | null;
  webhook_verify_token?: string;
  connected_at?: string | null;
}

interface SubscribedAppInfo {
  id: string;
  name: string | null;
  category: string | null;
  link: string | null;
  override_callback_uri: string | null;
}

interface EligibilityBlocker {
  entity_type: string;
  code?: number;
  description: string;
  solution?: string;
}

interface WebhookCheckState {
  verify_token_present: boolean;
  local_handshake: { checked: boolean; ok: boolean; status?: number; detail: string };
  public_handshake: { checked: boolean; ok: boolean; status?: number; url?: string; detail: string };
  signature_check: { ok: boolean; status: number; detail: string };
}

interface MetaTestResultState {
  success: boolean;
  message: string;
  is_preflight?: boolean;
  using_saved_token?: boolean;
  webhook_only?: boolean;
  webhook_config?: WebhookConfigState;
  webhook_check?: WebhookCheckState | null;
  data?: {
    id: string;
    verified_name: string | null;
    display_phone_number: string | null;
    code_verification_status: string | null;
    quality_rating: string | null;
    platform_type: string | null;
    name_status: string | null;
    status: string | null;
    messaging_limit_tier: string | null;
    meta_app: { id: string; name: string | null; link?: string | null } | null;
    waba: {
      id: string;
      name: string | null;
      account_review_status: string | null;
      business_verification_status: string | null;
      phone_belongs_to_waba: boolean | null;
    } | null;
    subscriptions: {
      checked: boolean;
      error: string | null;
      current_app_subscribed: boolean | null;
      apps: SubscribedAppInfo[];
    };
    eligibility: {
      can_send_message: string | null;
      blockers: EligibilityBlocker[];
      warnings: string[];
    };
  };
}

function getErrorPayload(err: unknown): { message: string; data?: Record<string, unknown> } {
  if (err && typeof err === 'object') {
    const rec = err as { message?: unknown; data?: unknown };
    return {
      message: typeof rec.message === 'string' ? rec.message : 'Request failed',
      data:
        rec.data && typeof rec.data === 'object'
          ? (rec.data as Record<string, unknown>)
          : undefined,
    };
  }
  return { message: 'Request failed' };
}

export default function WhatsAppSettings() {
  const [account, setAccount] = useState<WhatsAppAccountState | null>(null);
  const [webhookConfig, setWebhookConfig] = useState<WebhookConfigState | null>(null);

  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [displayNumber, setDisplayNumber] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');
  const [clearSavedAppSecret, setClearSavedAppSecret] = useState(false);
  const [webhookVerifyToken, setWebhookVerifyToken] = useState('');

  const [showAccessToken, setShowAccessToken] = useState(false);
  const [showAppSecret, setShowAppSecret] = useState(false);

  const [browserOrigin, setBrowserOrigin] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isCheckingWebhook, setIsCheckingWebhook] = useState(false);

  const [saveNotice, setSaveNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [testResult, setTestResult] = useState<MetaTestResultState | null>(null);
  const [subscribeNotice, setSubscribeNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [webhookCheckResult, setWebhookCheckResult] = useState<WebhookCheckState | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchAccount = async () => {
    try {
      const res = await api.get('/whatsapp/account');
      if (res.webhook_config) {
        setWebhookConfig(res.webhook_config);
      }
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
    if (typeof window !== 'undefined') {
      setBrowserOrigin(window.location.origin.replace(/\/$/, ''));
    }
  }, []);

  const credentialsModifiedFromSaved = Boolean(
    account &&
      ((phoneNumberId.trim() && phoneNumberId.trim() !== String(account.phone_number_id || '').trim()) ||
        (wabaId.trim() && wabaId.trim() !== String(account.whatsapp_business_account_id || '').trim()))
  );

  const runMetaTest = async (useFormOverrides: boolean) => {
    setIsTesting(true);
    setTestResult(null);
    setSubscribeNotice(null);
    try {
      const payload = useFormOverrides
        ? {
            phone_number_id: phoneNumberId.trim() || undefined,
            whatsapp_business_account_id: wabaId.trim() || undefined,
            display_phone_number: displayNumber.trim() || undefined,
            access_token: accessToken.trim() || undefined,
            webhook_verify_token: webhookVerifyToken.trim() || undefined,
          }
        : {};
      const res = await api.post('/whatsapp/test', payload);
      setTestResult(res);
      if (res.webhook_config) setWebhookConfig(res.webhook_config);
      if (res.webhook_check) setWebhookCheckResult(res.webhook_check);
    } catch (err: unknown) {
      const parsed = getErrorPayload(err);
      const errData = parsed.data as MetaTestResultState | undefined;
      if (errData?.webhook_config) setWebhookConfig(errData.webhook_config);
      if (errData?.webhook_check) setWebhookCheckResult(errData.webhook_check);
      setTestResult(
        errData || {
          success: false,
          message: parsed.message || 'Failed to connect to Meta Graph API',
        }
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveNotice(null);
    setTestResult(null);
    setSubscribeNotice(null);
    try {
      const res = await api.post('/whatsapp/connect', {
        phone_number_id: phoneNumberId.trim(),
        whatsapp_business_account_id: wabaId.trim(),
        display_phone_number: displayNumber.trim(),
        access_token: accessToken.trim() || undefined,
        meta_app_secret: metaAppSecret.trim() || undefined,
        clear_app_secret: clearSavedAppSecret || undefined,
        webhook_verify_token: webhookVerifyToken.trim() || undefined,
      });
      setAccount(res.data);
      if (res.webhook_config) {
        setWebhookConfig(res.webhook_config);
      }
      if (res.data?.webhook_verify_token) {
        setWebhookVerifyToken(res.data.webhook_verify_token);
      }
      setAccessToken('');
      setMetaAppSecret('');
      setClearSavedAppSecret(false);
      setSaveNotice({
        type: 'success',
        text:
          res.credentials_changed && res.reused_existing_token
            ? 'WhatsApp credentials saved (reusing previous Access Token — verify Meta connection below).'
            : 'WhatsApp Cloud API credentials saved and encrypted.',
      });
      await runMetaTest(false);
    } catch (err: unknown) {
      const parsed = getErrorPayload(err);
      setSaveNotice({
        type: 'error',
        text: parsed.message || 'Failed to save credentials',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubscribeAppToWaba = async () => {
    setIsSubscribing(true);
    setSubscribeNotice(null);
    try {
      const res = await api.post('/whatsapp/subscribe', {
        whatsapp_business_account_id: wabaId.trim() || undefined,
        access_token: accessToken.trim() || undefined,
      });
      setSubscribeNotice({
        type: 'success',
        text:
          res.message ||
          'Meta App subscribed to WABA webhooks successfully! Re-checking status...',
      });
      await runMetaTest(true);
    } catch (err: unknown) {
      const parsed = getErrorPayload(err);
      setSubscribeNotice({
        type: 'error',
        text: parsed.message || 'Failed to subscribe Meta App to WABA.',
      });
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleWebhookOnlyCheck = async () => {
    setIsCheckingWebhook(true);
    setWebhookCheckResult(null);
    try {
      const res = await api.post('/whatsapp/test', {
        webhook_only: true,
        webhook_verify_token: webhookVerifyToken.trim() || undefined,
      });
      if (res.webhook_config) setWebhookConfig(res.webhook_config);
      if (res.webhook_check) setWebhookCheckResult(res.webhook_check);
    } catch (err: unknown) {
      const parsed = getErrorPayload(err);
      const errData = parsed.data as MetaTestResultState | undefined;
      if (errData?.webhook_check) setWebhookCheckResult(errData.webhook_check);
    } finally {
      setIsCheckingWebhook(false);
    }
  };

  const fallbackConfiguredOrigin = (process.env.NEXT_PUBLIC_APP_URL || '')
    .trim()
    .replace(/\/$/, '');
  const callbackUrl =
    webhookConfig?.callback_url ||
    (fallbackConfiguredOrigin
      ? `${fallbackConfiguredOrigin}/api/webhooks/whatsapp`
      : browserOrigin
      ? `${browserOrigin}/api/webhooks/whatsapp`
      : '/api/webhooks/whatsapp');
  const isHttpsCallback = webhookConfig?.is_https ?? callbackUrl.startsWith('https://');
  const displayVerifyToken = webhookVerifyToken || account?.webhook_verify_token || '';
  const appSecretReady = webhookConfig?.app_secret_status?.ready ?? false;

  const copyText = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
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
                Connect or migrate your Meta Developer app credentials, validate WABA eligibility, and subscribe webhooks.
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

        {saveNotice && (
          <div
            className={`mt-4 p-3.5 rounded-xl border text-xs flex items-center gap-2.5 font-medium ${
              saveNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {saveNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{saveNotice.text}</span>
          </div>
        )}

        {credentialsModifiedFromSaved && !accessToken.trim() && (
          <div className="mt-4 p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block">Switching Phone Number / WABA ID</strong>
              <span>
                If you are shifting to a different Meta Developer App or Business Portfolio, paste the new{' '}
                <strong>Permanent System Access Token</strong> and <strong>Meta App Secret</strong> before running{' '}
                <em>Pre-flight Validate</em> or saving.
              </span>
            </div>
          </div>
        )}

        {/* Live Test / Pre-flight Results Banner */}
        {testResult && (
          <div
            className={`mt-4 p-4 rounded-xl border text-xs space-y-3 ${
              testResult.success
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                {testResult.success ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">
                      {testResult.success ? 'Meta API Validation Passed' : 'Meta API Validation Failed'}
                    </span>
                    {testResult.is_preflight && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200">
                        Pre-flight Preview (Not Saved Yet)
                      </span>
                    )}
                    {testResult.using_saved_token && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white/80 text-slate-700 border border-slate-200">
                        Used Saved Access Token
                      </span>
                    )}
                  </div>
                  <p>{testResult.message}</p>
                </div>
              </div>
            </div>

            {testResult.data && (
              <div className="space-y-3 pt-1">
                {/* Phone Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px] font-mono">
                  <div className="bg-white/90 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Verified Name</span>
                    <strong className="text-slate-900 break-words">
                      {testResult.data.verified_name || 'N/A'}
                    </strong>
                  </div>
                  <div className="bg-white/90 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Display Number</span>
                    <strong className="text-slate-900">
                      {testResult.data.display_phone_number || 'N/A'}
                    </strong>
                  </div>
                  <div className="bg-white/90 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Number Status</span>
                    <strong
                      className={
                        testResult.data.status === 'CONNECTED'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }
                    >
                      {testResult.data.status || 'UNKNOWN'}
                    </strong>
                  </div>
                  <div className="bg-white/90 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Verification</span>
                    <strong
                      className={
                        testResult.data.code_verification_status === 'VERIFIED'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                      }
                    >
                      {testResult.data.code_verification_status || 'N/A'}
                    </strong>
                  </div>
                  <div className="bg-white/90 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Quality</span>
                    <strong className="text-emerald-700">
                      {testResult.data.quality_rating || 'N/A'}
                    </strong>
                  </div>
                  <div className="bg-white/90 p-2 rounded-lg border border-emerald-100">
                    <span className="text-slate-400 block text-[9px] uppercase">Daily Tier</span>
                    <strong className="text-slate-900">
                      {testResult.data.messaging_limit_tier || 'N/A'}
                    </strong>
                  </div>
                </div>

                {/* Meta App & WABA Details */}
                <div className="grid sm:grid-cols-2 gap-2.5 text-[11px]">
                  <div className="bg-white/90 p-3 rounded-xl border border-emerald-100 space-y-1">
                    <div className="font-bold text-slate-700 uppercase text-[10px]">
                      Token Meta App &amp; WABA Ownership
                    </div>
                    <div>
                      Token App:{' '}
                      <strong className="font-mono text-slate-900">
                        {testResult.data.meta_app
                          ? `${testResult.data.meta_app.name || 'App'} (${testResult.data.meta_app.id})`
                          : 'Unavailable'}
                      </strong>
                    </div>
                    {testResult.data.waba && (
                      <>
                        <div>
                          WABA:{' '}
                          <strong className="font-mono text-slate-900">
                            {testResult.data.waba.name || 'WABA'} ({testResult.data.waba.id})
                          </strong>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-0.5 text-[10px]">
                          <span className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700">
                            Review: <strong>{testResult.data.waba.account_review_status || 'N/A'}</strong>
                          </span>
                          <span className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700">
                            Business:{' '}
                            <strong>{testResult.data.waba.business_verification_status || 'N/A'}</strong>
                          </span>
                          {testResult.data.waba.phone_belongs_to_waba !== null && (
                            <span
                              className={`px-1.5 py-0.5 rounded font-semibold ${
                                testResult.data.waba.phone_belongs_to_waba
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {testResult.data.waba.phone_belongs_to_waba
                                ? 'Phone belongs to WABA'
                                : 'Phone NOT in this WABA'}
                            </span>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  {/* WABA Subscribed Apps */}
                  <div className="bg-white/90 p-3 rounded-xl border border-emerald-100 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700 uppercase text-[10px]">
                        WABA Subscribed Webhook Apps
                      </span>
                      {testResult.data.subscriptions?.current_app_subscribed === true ? (
                        <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-bold">
                          Current App Subscribed
                        </span>
                      ) : testResult.data.subscriptions?.current_app_subscribed === false ? (
                        <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[10px] font-bold">
                          Not Subscribed
                        </span>
                      ) : null}
                    </div>

                    {testResult.data.subscriptions?.apps?.length > 0 ? (
                      <ul className="space-y-1">
                        {testResult.data.subscriptions.apps.map((appItem: SubscribedAppInfo) => {
                          const isCurrent =
                            Boolean(testResult.data?.meta_app?.id) &&
                            appItem.id === testResult.data?.meta_app?.id;
                          return (
                            <li
                              key={appItem.id}
                              className="flex items-center justify-between text-[11px] font-mono bg-slate-50 px-2 py-1 rounded border border-slate-100"
                            >
                              <span className="truncate">
                                {appItem.name || 'Meta App'} ({appItem.id})
                              </span>
                              {isCurrent && (
                                <span className="text-[10px] font-sans font-bold text-emerald-700 ml-2 shrink-0">
                                  Active Token App
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="text-slate-500 text-[11px]">
                        {testResult.data.subscriptions?.error || 'No apps subscribed to this WABA yet.'}
                      </p>
                    )}

                    <div className="pt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSubscribeAppToWaba}
                        disabled={isSubscribing || !wabaId.trim()}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition"
                      >
                        <Link2 className={`w-3 h-3 ${isSubscribing ? 'animate-spin' : ''}`} />
                        <span>
                          {isSubscribing ? 'Subscribing...' : 'Subscribe App to WABA'}
                        </span>
                      </button>
                      {subscribeNotice && (
                        <span
                          className={`text-[11px] font-medium ${
                            subscribeNotice.type === 'success'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {subscribeNotice.text}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Payment / Health Blockers */}
                {testResult.data.eligibility?.blockers?.length > 0 && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-amber-950 space-y-1.5">
                    <div className="font-bold flex items-center gap-1.5 text-xs">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        Meta Messaging / Billing Eligibility Blockers (
                        {testResult.data.eligibility.can_send_message || 'BLOCKED'})
                      </span>
                    </div>
                    {testResult.data.eligibility.blockers.map((b: EligibilityBlocker, idx: number) => (
                      <div key={idx} className="text-[11px] bg-white/80 p-2 rounded-lg border border-amber-200">
                        <div className="font-semibold">
                          [{b.entity_type}
                          {b.code ? ` #${b.code}` : ''}] {b.description}
                        </div>
                        {b.solution && (
                          <div className="text-amber-800 mt-0.5">Fix: {b.solution}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Warnings */}
                {testResult.data.eligibility?.warnings?.length > 0 && (
                  <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-3 text-amber-900 space-y-1">
                    <div className="font-bold text-[11px] uppercase tracking-wide">
                      Cutover Warnings
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                      {testResult.data.eligibility.warnings.map((w: string, i: number) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone Number ID *
              </label>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display WhatsApp Number *
              </label>
              <input
                type="text"
                required
                placeholder="+1 404 600 9082"
                value={displayNumber}
                onChange={(e) => setDisplayNumber(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Permanent System Access Token
                </label>
                {account?.has_token && (
                  <span className="text-[10px] text-emerald-600 font-medium flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Saved ({account.masked_token})</span>
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type={showAccessToken ? 'text' : 'password'}
                  placeholder={
                    account?.has_token
                      ? '•••••••••••••••• (Leave blank to keep existing)'
                      : 'EAAG...'
                  }
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  className="w-full px-3 py-2 pr-9 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowAccessToken((v) => !v)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                  title={showAccessToken ? 'Hide token' : 'Show token'}
                >
                  {showAccessToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Meta App Secret (Webhook Signature)
                </label>
                {account?.has_app_secret && !clearSavedAppSecret ? (
                  <span className="text-[10px] text-emerald-600 font-medium flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Saved ({account.masked_app_secret})</span>
                    <button
                      type="button"
                      onClick={() => setClearSavedAppSecret(true)}
                      className="ml-1 text-rose-600 hover:text-rose-700 inline-flex items-center gap-0.5"
                      title="Remove saved account App Secret and use server META_APP_SECRET only"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ) : clearSavedAppSecret ? (
                  <span className="text-[10px] text-amber-700 font-medium">
                    Will clear on save{' '}
                    <button
                      type="button"
                      onClick={() => setClearSavedAppSecret(false)}
                      className="underline ml-1"
                    >
                      Undo
                    </button>
                  </span>
                ) : webhookConfig?.app_secret_status?.env_configured ? (
                  <span className="text-[10px] text-slate-500 font-medium">
                    Using server env ({webhookConfig.app_secret_status.env_masked})
                  </span>
                ) : null}
              </div>
              <div className="relative">
                <input
                  type={showAppSecret ? 'text' : 'password'}
                  placeholder={
                    account?.has_app_secret && !clearSavedAppSecret
                      ? '•••••••• (Saved — enter new App Secret to replace)'
                      : 'Meta App > App Settings > Basic > App Secret'
                  }
                  value={metaAppSecret}
                  onChange={(e) => {
                    setMetaAppSecret(e.target.value);
                    if (e.target.value.trim()) setClearSavedAppSecret(false);
                  }}
                  className="w-full px-3 py-2 pr-9 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowAppSecret((v) => !v)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                  title={showAppSecret ? 'Hide secret' : 'Show secret'}
                >
                  {showAppSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Required when migrating to a new Meta Developer App so{' '}
                <code>X-Hub-Signature-256</code> webhooks are accepted without editing <code>.env.local</code>.
              </p>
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
              <p className="text-[10px] text-slate-400 mt-1">
                Must match the Verify Token entered in Meta Developer Portal &gt; WhatsApp &gt; Configuration.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => runMetaTest(true)}
              disabled={isTesting}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
            >
              <Activity className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : 'text-emerald-600'}`} />
              <span>
                {isTesting
                  ? 'Validating with Meta...'
                  : credentialsModifiedFromSaved || accessToken.trim()
                  ? 'Pre-flight Validate (Before Save)'
                  : 'Test Meta Connection'}
              </span>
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

      {/* 2. Webhook Configuration & Runtime Tunnel Readiness Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Meta Webhook Configuration &amp; Readiness</h3>
            <p className="text-xs text-slate-500">
              Copy these values into your Meta Developer Portal under{' '}
              <strong>WhatsApp &gt; Configuration &gt; Webhook</strong> and subscribe to{' '}
              <strong>messages</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                isHttpsCallback
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {isHttpsCallback ? 'HTTPS Callback Ready' : 'HTTPS Required for Meta'}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                appSecretReady
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {appSecretReady ? 'App Secret Ready' : 'App Secret Missing'}
            </span>
          </div>
        </div>

        {webhookConfig?.tunnel_mismatch && (
          <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block">Tunnel URL Mismatch Detected</strong>
              <span>
                Active ngrok tunnel is{' '}
                <code className="font-mono font-bold">{webhookConfig.active_tunnel_url}</code>, while{' '}
                <code>NEXT_PUBLIC_APP_URL</code> in server env is{' '}
                <code className="font-mono font-bold">{webhookConfig.configured_app_url}</code>. Update{' '}
                <code>frontend/.env.local</code> and restart Next.js so media URLs and webhooks match.
              </span>
            </div>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Recommended Public Callback URL (Paste in Meta Developer Portal)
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
                <span>{copiedKey === 'url' ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Runtime URLs & App Secret breakdown */}
          <div className="grid sm:grid-cols-3 gap-2.5 text-[11px]">
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                Server NEXT_PUBLIC_APP_URL
              </span>
              <span className="font-mono text-slate-800 break-all block mt-0.5">
                {webhookConfig?.configured_app_url || 'Not configured'}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                Active ngrok Tunnel
              </span>
              <span className="font-mono text-slate-800 break-all block mt-0.5">
                {webhookConfig?.active_tunnel_url || 'Not detected on :4040'}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-[10px] font-semibold text-slate-400 uppercase block">
                Active Browser / Local Origin
              </span>
              <span className="font-mono text-slate-800 break-all block mt-0.5">
                {webhookConfig?.request_origin || browserOrigin || 'Unknown'}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Verify Token
            </label>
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
                <span>{copiedKey === 'token' ? 'Copied!' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-slate-500">
              App Secret Source:{' '}
              <strong className="text-slate-700">
                {webhookConfig?.app_secret_status?.account_configured &&
                webhookConfig?.app_secret_status?.env_configured
                  ? `Account Secret (${webhookConfig.app_secret_status.account_masked}) + Server Env (${webhookConfig.app_secret_status.env_count} secret${webhookConfig.app_secret_status.env_count > 1 ? 's' : ''})`
                  : webhookConfig?.app_secret_status?.account_configured
                  ? `Account Secret (${webhookConfig.app_secret_status.account_masked})`
                  : webhookConfig?.app_secret_status?.env_configured
                  ? `Server META_APP_SECRET (${webhookConfig.app_secret_status.env_masked})`
                  : 'Not configured'}
              </strong>
            </p>
            <button
              type="button"
              onClick={handleWebhookOnlyCheck}
              disabled={isCheckingWebhook}
              className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
            >
              {isCheckingWebhook ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
              ) : (
                <Radio className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>{isCheckingWebhook ? 'Probing Webhook...' : 'Verify Webhook Readiness'}</span>
            </button>
          </div>

          {webhookCheckResult && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1.5">
              <div className="font-bold text-slate-800">Webhook Endpoint &amp; Signature Probe</div>
              <div className="grid sm:grid-cols-3 gap-2">
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="font-semibold text-slate-700">Local Handshake</div>
                  <div
                    className={
                      webhookCheckResult.local_handshake?.ok
                        ? 'text-emerald-700 font-medium'
                        : 'text-rose-700 font-medium'
                    }
                  >
                    {webhookCheckResult.local_handshake?.detail}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="font-semibold text-slate-700">Public HTTPS Tunnel</div>
                  <div
                    className={
                      webhookCheckResult.public_handshake?.ok
                        ? 'text-emerald-700 font-medium'
                        : webhookCheckResult.public_handshake?.checked
                        ? 'text-rose-700 font-medium'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    {webhookCheckResult.public_handshake?.detail}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-slate-200">
                  <div className="font-semibold text-slate-700">X-Hub-Signature-256</div>
                  <div
                    className={
                      webhookCheckResult.signature_check?.ok
                        ? 'text-emerald-700 font-medium'
                        : 'text-rose-700 font-medium'
                    }
                  >
                    {webhookCheckResult.signature_check?.detail}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Cutover Guide */}
      <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 text-xs text-slate-700 space-y-2">
        <div className="font-bold text-slate-900">
          Zero-Breakage Cutover Steps (Migrating Number to New Meta App)
        </div>
        <ol className="list-decimal pl-5 space-y-1 text-[11px] text-slate-600">
          <li>
            In the new Meta Developer App, attach your WABA / Phone Number, generate a{' '}
            <strong>Permanent System User Access Token</strong> (with{' '}
            <code>whatsapp_business_management</code> &amp; <code>whatsapp_business_messaging</code>),
            and copy the new App&apos;s <strong>App Secret</strong>.
          </li>
          <li>
            Paste the new <strong>Phone Number ID</strong>, <strong>WABA ID</strong>,{' '}
            <strong>Display Number</strong>, <strong>Access Token</strong>, and{' '}
            <strong>Meta App Secret</strong> above, then click{' '}
            <strong>Pre-flight Validate (Before Save)</strong> to verify number status, payment health, and app subscription.
          </li>
          <li>
            Click <strong>Save &amp; Connect Account</strong>, then click{' '}
            <strong>Subscribe App to WABA</strong> if your new Meta App is not listed as subscribed yet.
          </li>
          <li>
            In Meta Developer Portal &gt; <strong>WhatsApp &gt; Configuration &gt; Webhook</strong>, set the{' '}
            <strong>Callback URL</strong> and <strong>Verify Token</strong> shown above, click{' '}
            <em>Verify and Save</em>, and subscribe to the <code>messages</code> field.
          </li>
          <li>
            Once inbound messages and status receipts arrive here cleanly, remove or unsubscribe the old BSP/Salesforce app from the WABA.
          </li>
        </ol>
      </div>
    </div>
  );
}
