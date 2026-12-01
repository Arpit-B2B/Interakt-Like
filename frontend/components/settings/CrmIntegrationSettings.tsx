'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import {
  Link2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  Shield,
  Eye,
  EyeOff,
  Zap,
  ArrowRight,
  Database,
  Globe,
  Radio,
} from 'lucide-react';

export default function CrmIntegrationSettings() {
  const [enabled, setEnabled] = useState(false);
  const [crmName, setCrmName] = useState('');
  const [apiUrl, setApiUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [hasSavedApiKey, setHasSavedApiKey] = useState(false);
  const [maskedApiKey, setMaskedApiKey] = useState<string | null>(null);
  const [tenantId, setTenantId] = useState('');
  const [autoSync, setAutoSync] = useState(true);

  const [showToken, setShowToken] = useState(false);
  const [copied, setCopied] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [testResult, setTestResult] = useState<{
    success: boolean;
    status?: number;
    message: string;
    details?: any;
  } | null>(null);

  const [syncResult, setSyncResult] = useState<{
    success: boolean;
    synced?: number;
    message: string;
  } | null>(null);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/integrations/crm');
      const cfg = res?.config || res;
      if (cfg) {
        setEnabled(Boolean(cfg.enabled));
        setCrmName(cfg.crm_name || '');
        setApiUrl(cfg.api_url || '');
        setApiKey('');
        setHasSavedApiKey(Boolean(cfg.has_api_key));
        setMaskedApiKey(cfg.masked_api_key || null);
        setTenantId(cfg.tenant_id || '');
        setAutoSync(cfg.auto_sync !== false);
      }
    } catch (err: any) {
      console.error('Failed to load CRM integration settings:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);
    try {
      const res = await api.put('/integrations/crm', {
        enabled,
        crm_name: crmName,
        api_url: apiUrl,
        api_key: apiKey,
        tenant_id: tenantId,
        auto_sync: autoSync,
      });
      const saved = res?.config || res?.data;
      if (saved) {
        setHasSavedApiKey(Boolean(saved.has_api_key));
        setMaskedApiKey(saved.masked_api_key || null);
      }
      setApiKey('');
      setMessage({ type: 'success', text: 'CRM integration settings saved successfully.' });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to save CRM settings.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await api.post('/integrations/crm/test', {
        api_url: apiUrl,
        api_key: apiKey || undefined,
        tenant_id: tenantId,
      });
      setTestResult({
        success: res.success !== false,
        status: res.status_code || res.status || 200,
        message: res.message || 'Connection test completed.',
        details: res.preview || res.sample_leads || res.data || res.diagnostic || null,
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        status: err.status || 500,
        message: err.message || 'Failed to connect to external CRM endpoint.',
        details: err.data || null,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSyncLeads = async () => {
    setIsSyncing(true);
    setSyncResult(null);
    try {
      const res = await api.post('/integrations/crm/sync');
      setSyncResult({
        success: true,
        synced: res.synced_count ?? res.contacts_imported ?? 0,
        message: res.message || 'Leads synchronized into WhatsApp contacts successfully!',
      });
    } catch (err: any) {
      setSyncResult({
        success: false,
        message: err.message || 'Failed to synchronize leads from external CRM.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const sampleSnippet = `const response = await fetch("${apiUrl || '<YOUR_CRM_LEADS_API_URL>'}", {
  method: "GET",
  headers: {
    "Authorization": "Bearer ${apiKey ? apiKey.slice(0, 8) + '...' : maskedApiKey || '<YOUR_CRM_API_KEY>'}",
    "x-tenant-id": "${tenantId || '<YOUR_TENANT_ID>'}",
    "Content-Type": "application/json"
  }
});
const data = await response.json();
console.log(data);`;

  const copySnippet = () => {
    navigator.clipboard.writeText(sampleSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-xs text-slate-400">
        Loading CRM integration configuration...
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {message && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* 1. Integration Header & Toggle Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
              <Link2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 text-sm">External CRM & API Bridge</h3>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                    enabled
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {enabled ? 'Active Integration' : 'Disabled'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Connect external CRM systems (such as DealSync or custom REST APIs) to synchronize leads and chat contacts automatically.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        {/* 2. Configuration Form */}
        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                CRM Platform Name
              </label>
              <input
                type="text"
                value={crmName}
                onChange={(e) => setCrmName(e.target.value)}
                placeholder="e.g. DealSync, HubSpot, Custom REST"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tenant / Organization ID (<code className="font-mono text-emerald-700">x-tenant-id</code>)
              </label>
              <input
                type="text"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                placeholder="e.g. your-tenant-id"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              External CRM Leads API URL *
            </label>
            <div className="relative">
              <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
              <input
                type="url"
                required
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://crm.example.com/api/leads"
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              The REST endpoint returning leads/contacts array via HTTP GET.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                REST API Secret Key / Bearer Token {hasSavedApiKey ? '' : '*'}
              </label>
              {hasSavedApiKey && (
                <span className="text-[10px] text-emerald-600 font-semibold">
                  Key saved ({maskedApiKey})
                </span>
              )}
            </div>
            <div className="relative">
              <Shield className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
              <input
                type={showToken ? 'text' : 'password'}
                required={!hasSavedApiKey}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={hasSavedApiKey ? '•••••••••••••••• (Leave blank to keep existing key)' : 'Enter your CRM API key or Bearer token'}
                className="w-full pl-9 pr-10 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowToken(!showToken)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              This secret is transmitted as an HTTP <code className="font-mono text-slate-600">Authorization: Bearer &lt;TOKEN&gt;</code> header.
            </p>
          </div>

          <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl border border-slate-200">
            <div>
              <div className="text-xs font-bold text-slate-900">Background Auto-Sync</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Automatically import newly generated leads into your WhatsApp contacts database every 15 minutes.
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTesting || !apiUrl}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
              >
                <Radio className={`w-3.5 h-3.5 ${isTesting ? 'animate-pulse text-emerald-600' : 'text-slate-500'}`} />
                <span>{isTesting ? 'Testing Link...' : 'Test Connection'}</span>
              </button>

              <button
                type="button"
                onClick={handleSyncLeads}
                disabled={isSyncing || !enabled}
                className="px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-emerald-200 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing...' : 'Sync Leads Now'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              {isSaving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>

        {/* Test Connection Result Card */}
        {testResult && (
          <div
            className={`mt-4 p-4 rounded-xl border text-xs ${
              testResult.success
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                : 'bg-rose-50/80 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <div className="font-bold flex items-center gap-2">
                  <span>{testResult.success ? 'Connection Verified' : 'Connection Failed'}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded font-mono bg-white/70">
                    HTTP {testResult.status}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] opacity-90">{testResult.message}</p>
                {testResult.details && (
                  <pre className="mt-2 p-2 bg-black/5 rounded-lg text-[10px] font-mono overflow-x-auto max-h-32">
                    {typeof testResult.details === 'object'
                      ? JSON.stringify(testResult.details, null, 2)
                      : String(testResult.details)}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Sync Leads Result Card */}
        {syncResult && (
          <div
            className={`mt-4 p-4 rounded-xl border text-xs ${
              syncResult.success
                ? 'bg-blue-50/80 border-blue-200 text-blue-900'
                : 'bg-rose-50/80 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600 shrink-0" />
              <div className="font-bold">{syncResult.message}</div>
              {syncResult.synced !== undefined && (
                <span className="text-[10px] px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full font-bold ml-auto">
                  {syncResult.synced} contacts synced
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. Developer Integration Guide & Code Block Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h4 className="font-bold text-slate-900 text-xs">Third-Party CRM Request Specifications</h4>
            <p className="text-[11px] text-slate-500">
              Ensure your external CRM server or microservice accepts the following HTTP payload structure.
            </p>
          </div>
          <button
            onClick={copySnippet}
            className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Code'}</span>
          </button>
        </div>

        <div className="mt-4">
          <pre className="p-4 bg-slate-900 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{sampleSnippet}</code>
          </pre>
        </div>

        <div className="mt-4 grid sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-800 block text-[11px]">Authorization</span>
            <span className="text-[10px] text-slate-500 font-mono mt-0.5 block truncate">
              Bearer &lt;TOKEN&gt;
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-800 block text-[11px]">Tenant Scope</span>
            <span className="text-[10px] text-slate-500 font-mono mt-0.5 block truncate">
              x-tenant-id header
            </span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-800 block text-[11px]">Format</span>
            <span className="text-[10px] text-slate-500 font-mono mt-0.5 block">
              JSON Array: name, phone
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
