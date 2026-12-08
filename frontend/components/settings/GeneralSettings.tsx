'use client';

import React, { useState, useEffect, useRef } from 'react';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import { Tenant } from '@/lib/types';
import { APP_TIMEZONE, APP_TIMEZONE_LABEL } from '@/lib/timezone';
import {
  Building2,
  Image as ImageIcon,
  Globe,
  Mail,
  Phone,
  Clock,
  CheckCircle2,
  AlertCircle,
  Shield,
  Upload,
  Loader2,
} from 'lucide-react';

export default function GeneralSettings() {
  const { tenant, refreshProfile, updateTenant } = useAuth();

  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [timezone, setTimezone] = useState(APP_TIMEZONE);
  const [supportEmail, setSupportEmail] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('19:00');
  const [selectedDays, setSelectedDays] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ]);
  const [autoAssign, setAutoAssign] = useState<'manual' | 'round_robin'>('manual');
  const [allowPhoneSearch, setAllowPhoneSearch] = useState(true);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isRemovingLogo, setIsRemovingLogo] = useState(false);
  const [logoPreviewError, setLogoPreviewError] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const daysOfWeek = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  const presetLogos = [
    { label: 'Gradient Tech', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=128&auto=format&fit=crop&q=80' },
    { label: 'Cyber Indigo', url: 'https://images.unsplash.com/photo-1634017839464-5c339ebe3cb4?w=128&auto=format&fit=crop&q=80' },
    { label: 'Green Emerald', url: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=128&auto=format&fit=crop&q=80' },
    { label: 'Amber Sun', url: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=128&auto=format&fit=crop&q=80' },
  ];

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/tenant/settings');
      const t = res.tenant;
      if (t) {
        setCompanyName(t.name || '');
        setIndustry(t.industry || 'IT & Electronics');
        const s = t.settings || {};
        setLogoUrl(s.logo_url || '');
        setLogoPreviewError(false);
        setCurrency(s.currency || 'INR');
        setTimezone(APP_TIMEZONE);
        setSupportEmail(s.support_email || '');
        setSupportPhone(s.support_phone || '');
        setAutoAssign(s.auto_assign || 'manual');
        setAllowPhoneSearch(s.allow_phone_search !== false);
        if (s.business_hours) {
          setStartTime(s.business_hours.start || '09:00');
          setEndTime(s.business_hours.end || '19:00');
          if (s.business_hours.days) {
            setSelectedDays(s.business_hours.days);
          }
        }
      }
    } catch (err) {
      console.error('Failed to load settings:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDayToggle = (day: string) => {
    if (selectedDays.includes(day)) {
      if (selectedDays.length > 1) {
        setSelectedDays(selectedDays.filter((d) => d !== day));
      }
    } else {
      setSelectedDays([...selectedDays, day]);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const lowerName = file.name.toLowerCase();
    const hasAllowedExt = ['.png', '.jpg', '.jpeg', '.webp'].some((ext) => lowerName.endsWith(ext));
    if (!allowedTypes.includes(file.type.toLowerCase()) && !hasAllowedExt) {
      setMessage({ type: 'error', text: 'Please select a valid PNG, JPG, or WEBP logo image.' });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage({ type: 'error', text: 'Logo file is too large. Maximum allowed size is 5 MB.' });
      return;
    }

    setIsUploadingLogo(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.postFormData<{
        logo_url: string;
        message?: string;
        tenant?: Tenant;
      }>('/tenant/logo', formData);
      if (res?.logo_url) {
        setLogoUrl(res.logo_url);
        setLogoPreviewError(false);
      }
      if (res?.tenant) {
        updateTenant(res.tenant);
      } else if (res?.logo_url) {
        updateTenant((prev) =>
          prev
            ? { ...prev, settings: { ...(prev.settings || {}), logo_url: res.logo_url } }
            : prev
        );
      }
      setMessage({
        type: 'success',
        text: res?.message || 'Company logo uploaded and applied successfully!',
      });
      await refreshProfile();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload company logo.';
      setMessage({ type: 'error', text: msg });
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    if (isUploadingLogo || isRemovingLogo) return;
    setIsRemovingLogo(true);
    setMessage(null);
    try {
      const res = await api.delete<{
        logo_url: null;
        message?: string;
        tenant?: Tenant;
      }>('/tenant/logo');
      setLogoUrl('');
      setLogoPreviewError(false);
      if (res?.tenant) {
        updateTenant(res.tenant);
      } else {
        updateTenant((prev) =>
          prev ? { ...prev, settings: { ...(prev.settings || {}), logo_url: null } } : prev
        );
      }
      setMessage({
        type: 'success',
        text: res?.message || 'Company logo removed successfully.',
      });
      await refreshProfile();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to remove company logo.';
      setMessage({ type: 'error', text: msg });
    } finally {
      setIsRemovingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingLogo || isRemovingLogo) return;
    setIsSaving(true);
    setMessage(null);
    try {
      const res = await api.put<{ message?: string; tenant?: Tenant }>('/tenant/settings', {
        name: companyName,
        industry,
        logo_url: logoUrl.trim() || null,
        currency,
        timezone,
        support_email: supportEmail || null,
        support_phone: supportPhone || null,
        business_hours: {
          start: startTime,
          end: endTime,
          days: selectedDays,
        },
        auto_assign: autoAssign,
        allow_phone_search: allowPhoneSearch,
      });

      if (res?.tenant) {
        updateTenant(res.tenant);
        setLogoUrl(res.tenant.settings?.logo_url || '');
        setLogoPreviewError(false);
      }

      setMessage({ type: 'success', text: 'Workspace & branding settings saved successfully!' });
      await refreshProfile();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update settings.';
      setMessage({ type: 'error', text: msg });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-xs text-slate-400">
        Loading general workspace settings...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="max-w-4xl space-y-6">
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

      {/* 1. Company Branding Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Company Branding & Logo</h3>
            <p className="text-xs text-slate-500">
              Customize your workspace display name, logo icon, and business sector.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Company Workspace Name *
              </label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. B2B Exports LLC"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Industry Sector
              </label>
              <input
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="e.g. Retail, B2B SaaS, Real Estate"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Company Logo (Upload or URL)
            </label>
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-14 h-14 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                {logoUrl.trim() && !logoPreviewError ? (
                  <img
                    key={logoUrl.trim()}
                    src={logoUrl.trim()}
                    alt="Logo Preview"
                    onError={() => setLogoPreviewError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-6 h-6 text-slate-300" />
                )}
              </div>
              <div className="flex-1 space-y-2 min-w-0">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    placeholder="https://example.com/logo.png or upload image"
                    value={logoUrl}
                    onChange={(e) => {
                      setLogoUrl(e.target.value);
                      setLogoPreviewError(false);
                    }}
                    className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isUploadingLogo || isRemovingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition shrink-0 disabled:opacity-60"
                  >
                    {isUploadingLogo ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Uploading...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Logo</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-500 font-medium">Quick presets:</span>
                  {presetLogos.map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setLogoUrl(p.url);
                        setLogoPreviewError(false);
                      }}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                    >
                      {p.label}
                    </button>
                  ))}
                  {(logoUrl.trim() || tenant?.settings?.logo_url) && (
                    <button
                      type="button"
                      disabled={isUploadingLogo || isRemovingLogo}
                      onClick={handleRemoveLogo}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold disabled:opacity-60"
                    >
                      {isRemovingLogo ? 'Removing...' : 'Remove'}
                    </button>
                  )}
                  <span className="text-[10px] text-slate-400">
                    PNG, JPG, WEBP up to 5 MB
                  </span>
                </div>
                {logoPreviewError && logoUrl.trim() && (
                  <p className="text-[11px] text-amber-700 font-medium">
                    Preview failed to load from this URL. Upload an image file or enter a valid image URL.
                  </p>
                )}
                {logoUrl.trim() !== (tenant?.settings?.logo_url || '').trim() && (
                  <p className="text-[11px] text-emerald-700 font-medium">
                    Logo URL edited — click &ldquo;Save General Settings&rdquo; below to apply.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Currency & Timezone Card */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Currency & Localization</h3>
            <p className="text-xs text-slate-500">
              Configure default revenue currency and working timezone.
            </p>
          </div>
        </div>

        <div className="mt-5 grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              CRM Default Currency *
            </label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
            >
              <option value="INR">₹ INR (Indian Rupee)</option>
              <option value="USD">$ USD (US Dollar)</option>
              <option value="EUR">€ EUR (Euro)</option>
              <option value="GBP">£ GBP (British Pound)</option>
              <option value="AED">د.إ AED (UAE Dirham)</option>
              <option value="SGD">S$ SGD (Singapore Dollar)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Workspace Timezone (Fixed — Atlanta)
            </label>
            <select
              value={timezone}
              disabled
              className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-700 cursor-not-allowed font-semibold"
            >
              <option value={APP_TIMEZONE}>{APP_TIMEZONE_LABEL}</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. Support Contacts & Business Hours */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Customer Support & Operating Hours</h3>
            <p className="text-xs text-slate-500">
              Set customer contact channels and business shifts for response time SLAs.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Support Helpdesk Email
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  placeholder="support@company.com"
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Support Helpline Phone
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Active Working Days
            </label>
            <div className="flex flex-wrap gap-2">
              {daysOfWeek.map((day) => {
                const isSelected = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleDayToggle(day)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shift Start Time
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Shift End Time
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Inbound Chat Assignment Strategy
            </label>
            <div className="grid sm:grid-cols-2 gap-3">
              <label
                className={`p-3 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                  autoAssign === 'manual'
                    ? 'border-emerald-500 bg-emerald-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="assign"
                  value="manual"
                  checked={autoAssign === 'manual'}
                  onChange={() => setAutoAssign('manual')}
                  className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">Manual Assignment (Default)</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Admins and managers manually assign chats or agents pick from unassigned pool.
                  </div>
                </div>
              </label>

              <label
                className={`p-3 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                  autoAssign === 'round_robin'
                    ? 'border-emerald-500 bg-emerald-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="assign"
                  value="round_robin"
                  checked={autoAssign === 'round_robin'}
                  onChange={() => setAutoAssign('round_robin')}
                  className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900">Automated Round-Robin</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Evenly distributes incoming WhatsApp chats across available active agents.
                  </div>
                </div>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Privacy & Contact Lookup Controls */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Customer Privacy & Phone Lookup</h3>
            <p className="text-xs text-slate-500">
              Control whether sales agents can search and discover customer contacts by phone number.
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-200">
            <div>
              <div className="text-xs font-bold text-slate-900">
                Allow Contact Search by Phone Number
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 max-w-xl">
                When enabled, agents can search contacts and chats by phone number. When disabled, agents without administrative permissions can only search by customer name or company to protect customer phone privacy.
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0 ml-4">
              <input
                type="checkbox"
                checked={allowPhoneSearch}
                onChange={(e) => setAllowPhoneSearch(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={isSaving || isUploadingLogo || isRemovingLogo}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-60"
        >
          {isSaving ? 'Saving Changes...' : 'Save General Settings'}
        </button>
      </div>
    </form>
  );
}
