'use client';

import { META_MEDIA_GUIDELINES, type MetaMediaType } from '@/lib/metaMediaGuidelines';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/apiClient';
import { WhatsAppTemplate } from '@/lib/types';
import EmojiPicker from './EmojiPicker';
import {
  ArrowLeft,
  FileCode,
  Sparkles,
  Send,
  Save,
  Smile,
  Plus,
  Trash2,
  MoveUp,
  MoveDown,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Phone,
  Copy,
  Image as ImageIcon,
  Video,
  FileText,
  Check,
  CheckCheck,
  HelpCircle,
  Smartphone,
  ShieldCheck,
  Info,
} from 'lucide-react';

interface Props {
  mode: 'create' | 'edit';
  templateId?: string | number;
}

interface TemplateButton {
  type: 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'COPY_CODE';
  text: string;
  url?: string;
  url_type?: 'static' | 'dynamic';
  url_sample?: string;
  phone_number?: string;
  code?: string;
  example?: string | string[];
}

export default function TemplateEditor({ mode, templateId }: Props) {
  const router = useRouter();

  // Basic settings
  const [name, setName] = useState('');
  const [category, setCategory] = useState<'utility' | 'marketing' | 'authentication'>('utility');
  const [language, setLanguage] = useState('en_US');

  // Header settings
  const [headerType, setHeaderType] = useState<'NONE' | 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT'>('NONE');
  const [headerText, setHeaderText] = useState('');
  const [headerSample, setHeaderSample] = useState('');
  const [headerMediaPath, setHeaderMediaPath] = useState('');
  const [headerMediaName, setHeaderMediaName] = useState('');
  const [headerMediaMime, setHeaderMediaMime] = useState('');
  const [headerMediaSize, setHeaderMediaSize] = useState<number | undefined>(undefined);
  const [headerMediaForType, setHeaderMediaForType] = useState<MetaMediaType | ''>('');
  const [headerSampleUrl, setHeaderSampleUrl] = useState('');
  const [headerExistingHandle, setHeaderExistingHandle] = useState('');
  const [isUploadingHeaderMedia, setIsUploadingHeaderMedia] = useState(false);
  const [headerMediaError, setHeaderMediaError] = useState<string | null>(null);
  const [headerMediaNotice, setHeaderMediaNotice] = useState<string | null>(null);

  // Body settings
  const [body, setBody] = useState(
    'Hi {{1}}, your order #{{2}} has been confirmed and is scheduled for dispatch. Track your package: {{3}}.'
  );

  // Footer settings
  const [footer, setFooter] = useState('Thank you for choosing our service.');

  // Buttons settings
  const [buttons, setButtons] = useState<TemplateButton[]>([
    { type: 'URL', text: 'Track Order', url: 'https://example.com/track/{{1}}', url_type: 'dynamic', url_sample: 'ORD-9841' },
    { type: 'QUICK_REPLY', text: 'Speak to Agent' },
  ]);

  // Dynamic sample values for body variables: { '1': 'John Doe', '2': 'ORD-9841', '3': 'https://track.io/9841' }
  const [sampleValues, setSampleValues] = useState<Record<string, string>>({
    '1': 'John Doe',
    '2': 'ORD-9841',
    '3': 'https://track.io/9841',
  });

  // State flags
  const [status, setStatus] = useState<'draft' | 'submitted' | 'approved' | 'rejected'>('draft');
  const [metaTemplateId, setMetaTemplateId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(mode === 'edit');
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]> | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Track unsaved changes for browser unload
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Load existing template if editing
  useEffect(() => {
    if (mode === 'edit' && templateId) {
      loadTemplate(templateId);
    }
  }, [mode, templateId]);

  const loadTemplate = async (id: string | number) => {
    setIsLoading(true);
    setGeneralError(null);
    try {
      const res = await api.get(`/templates/${id}`);
      const tpl: WhatsAppTemplate = res.data || res;
      setName(tpl.name || '');
      setCategory(tpl.category || 'utility');
      setLanguage(tpl.language || 'en_US');
      setBody(tpl.body || '');
      setFooter(tpl.footer || '');
      setStatus(tpl.status || 'draft');
      setMetaTemplateId(tpl.meta_template_id || null);

      if (tpl.header) {
        const hType = tpl.header.type || 'TEXT';
        setHeaderType(hType);
        setHeaderText(tpl.header.text || '');
        setHeaderSample(tpl.header.sample_value || tpl.header.example?.header_text?.[0] || '');
        const loadedPath = tpl.header.sample_media_path || tpl.header.file_path || '';
        setHeaderMediaPath(loadedPath);
        setHeaderMediaName(tpl.header.sample_media_name || tpl.header.file_name || '');
        setHeaderMediaMime(tpl.header.sample_media_mime || tpl.header.mime_type || '');
        setHeaderMediaSize(tpl.header.sample_media_size || tpl.header.file_size || undefined);
        setHeaderMediaForType(
          loadedPath && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(hType)
            ? (hType as MetaMediaType)
            : ''
        );
        setHeaderSampleUrl(tpl.header.sample_url || tpl.header.url || '');
        setHeaderExistingHandle(
          Array.isArray(tpl.header.example?.header_handle)
            ? tpl.header.example.header_handle[0] || ''
            : ''
        );
      } else {
        setHeaderType('NONE');
        setHeaderText('');
        setHeaderSample('');
        setHeaderMediaPath('');
        setHeaderMediaName('');
        setHeaderMediaMime('');
        setHeaderMediaSize(undefined);
        setHeaderMediaForType('');
        setHeaderSampleUrl('');
        setHeaderExistingHandle('');
      }

      if (tpl.buttons && Array.isArray(tpl.buttons)) {
        setButtons(tpl.buttons as TemplateButton[]);
      } else {
        setButtons([]);
      }

      setIsDirty(false);
    } catch (err: any) {
      setGeneralError(err.message || 'Failed to load template data.');
    } finally {
      setIsLoading(false);
    }
  };

  // Extract all distinct variables from body: {{1}}, {{2}}, etc.
  const bodyVarMatches = Array.from(new Set(body.match(/{{(\d+)}}/g) || [])).map((m) =>
    m.replace(/[{}]/g, '')
  );

  // Header variable if any
  const headerVarMatches =
    headerType === 'TEXT'
      ? Array.from(new Set(headerText.match(/{{(\d+)}}/g) || [])).map((m) => m.replace(/[{}]/g, ''))
      : [];

  const handleNameChange = (val: string) => {
    setIsDirty(true);
    const sanitized = val.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    setName(sanitized);
  };

  const handleInsertEmoji = (emoji: string) => {
    setIsDirty(true);
    if (!textareaRef.current) {
      setBody((prev) => prev + emoji);
      return;
    }
    const textarea = textareaRef.current;
    const start = textarea.selectionStart ?? body.length;
    const end = textarea.selectionEnd ?? body.length;
    const newBody = body.substring(0, start) + emoji + body.substring(end);
    setBody(newBody);

    // Reposition cursor right after inserted emoji
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + emoji.length, start + emoji.length);
    }, 10);
  };

  const handleInsertVariable = () => {
    setIsDirty(true);
    // Find next sequence number
    const numbers = (body.match(/{{(\d+)}}/g) || [])
      .map((m) => parseInt(m.replace(/[{}]/g, ''), 10))
      .filter((n) => !isNaN(n));
    const nextNum = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
    const varTag = `{{${nextNum}}}`;

    if (!textareaRef.current) {
      setBody((prev) => `${prev} ${varTag}`);
      return;
    }

    const textarea = textareaRef.current;
    const start = textarea.selectionStart ?? body.length;
    const end = textarea.selectionEnd ?? body.length;
    const newBody = body.substring(0, start) + varTag + body.substring(end);
    setBody(newBody);

    // Initialize sample value if not existing
    if (!sampleValues[String(nextNum)]) {
      setSampleValues((prev) => ({ ...prev, [String(nextNum)]: `Sample_${nextNum}` }));
    }

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + varTag.length, start + varTag.length);
    }, 10);
  };

  const handleAddButton = () => {
    if (buttons.length >= 3) return;
    setIsDirty(true);
    setButtons([
      ...buttons,
      {
        type: 'QUICK_REPLY',
        text: `Button ${buttons.length + 1}`,
      },
    ]);
  };

  const handleRemoveButton = (index: number) => {
    setIsDirty(true);
    setButtons(buttons.filter((_, i) => i !== index));
  };

  const handleMoveButton = (index: number, direction: 'up' | 'down') => {
    setIsDirty(true);
    const newButtons = [...buttons];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= newButtons.length) return;
    const temp = newButtons[index];
    newButtons[index] = newButtons[targetIndex];
    newButtons[targetIndex] = temp;
    setButtons(newButtons);
  };

  const handleHeaderMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType)) return;

    const expectedMediaType = headerType as MetaMediaType;
    setIsUploadingHeaderMedia(true);
    setHeaderMediaError(null);
    setHeaderMediaNotice(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('expected_type', expectedMediaType);
      const res = await api.postFormData('/inbox/upload-media', formData);

      setIsDirty(true);
      setHeaderMediaPath(res.file_path || '');
      setHeaderMediaName(res.file_name || file.name);
      setHeaderMediaMime(res.file_type || file.type);
      setHeaderMediaSize(typeof res.file_size === 'number' ? res.file_size : file.size);
      setHeaderMediaForType(expectedMediaType);
      setHeaderSampleUrl('');
      setHeaderMediaNotice(
        res.notice ||
          res.warning ||
          `Sample ${expectedMediaType.toLowerCase()} uploaded and ready for Meta review.`
      );
    } catch (err: unknown) {
      setHeaderMediaError(err instanceof Error ? err.message : 'Failed to upload sample media file.');
    } finally {
      setIsUploadingHeaderMedia(false);
    }
  };

  const handleUseBuiltInHeaderSample = () => {
    if (!['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType)) return;
    const expectedMediaType = headerType as MetaMediaType;
    const guideline = META_MEDIA_GUIDELINES[expectedMediaType];
    setIsDirty(true);
    setHeaderMediaError(null);
    setHeaderMediaPath(guideline.samplePath);
    setHeaderMediaName(guideline.sampleFileName);
    setHeaderMediaMime(guideline.sampleMimeType);
    setHeaderMediaSize(undefined);
    setHeaderMediaForType(expectedMediaType);
    setHeaderSampleUrl('');
    setHeaderMediaNotice(`Using built-in Meta-compliant sample (${guideline.sampleFileName}).`);
  };

  const handleClearHeaderMedia = () => {
    setIsDirty(true);
    setHeaderMediaPath('');
    setHeaderMediaName('');
    setHeaderMediaMime('');
    setHeaderMediaSize(undefined);
    setHeaderMediaForType('');
    setHeaderSampleUrl('');
    setHeaderExistingHandle('');
    setHeaderMediaError(null);
    setHeaderMediaNotice(null);
  };

  const handleUpdateButton = (index: number, updates: Partial<TemplateButton>) => {
    setIsDirty(true);
    setButtons(
      buttons.map((b, i) => {
        if (i === index) {
          return { ...b, ...updates };
        }
        return b;
      })
    );
  };

  // Perform client validation before submitting to Meta
  const validateTemplate = (forMetaSubmission: boolean = false) => {
    const newErrors: Record<string, string[]> = {};

    if (!name.trim()) {
      newErrors.name = ['Template name is required.'];
    } else if (!/^[a-z0-9_]+$/.test(name)) {
      newErrors.name = ['Template name must only contain lowercase letters, numbers, and underscores.'];
    } else if (name.length > 512) {
      newErrors.name = ['Template name cannot exceed 512 characters.'];
    }

    if (!body.trim()) {
      newErrors.body = ['Message body is required.'];
    } else if (body.length > 1024) {
      newErrors.body = [`Message body cannot exceed 1024 characters (current: ${body.length}).`];
    }

    if (footer && footer.length > 60) {
      newErrors.footer = ['Footer text cannot exceed 60 characters.'];
    }

    if (footer && /{{[0-9]+}}/.test(footer)) {
      newErrors.footer = ['Variables are not allowed in the footer according to Meta guidelines.'];
    }

    if (headerType === 'TEXT') {
      if (headerText && headerText.length > 60) {
        newErrors.header = ['Header text cannot exceed 60 characters.'];
      }
      const headerVars = headerText.match(/{{[0-9]+}}/g) || [];
      if (headerVars.length > 1) {
        newErrors.header = ['Header text can contain at most one variable {{1}}.'];
      }
      if (forMetaSubmission && headerVars.length > 0 && !headerSample.trim()) {
        newErrors.header_sample = ['Sample content is required for the header variable.'];
      }
    }

    // When submitting to Meta, check that media headers, body variables, and dynamic URL buttons have samples
    if (forMetaSubmission) {
      if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType)) {
        const hasUploadedForType = Boolean(headerMediaPath && headerMediaForType === headerType);
        const hasValidUrl = /^https?:\/\//i.test(headerSampleUrl.trim());
        const hasExistingHandle = headerExistingHandle.startsWith('4:');
        if (!hasUploadedForType && !hasValidUrl && !hasExistingHandle) {
          newErrors.header_sample = [
            `A sample ${headerType.toLowerCase()} file or HTTPS URL is required by Meta to approve this template.`,
          ];
        }
      }

      bodyVarMatches.forEach((varNum) => {
        if (!sampleValues[varNum] || !sampleValues[varNum].trim()) {
          newErrors[`sample_${varNum}`] = [`Sample value is required for variable {{${varNum}}}.`];
        }
      });

      buttons.forEach((btn, idx) => {
        if (btn.type === 'URL' && btn.url && /{{\d+}}/.test(btn.url)) {
          if (!btn.url_sample?.trim() && !btn.example) {
            newErrors[`button_${idx}_url_sample`] = [
              `Button #${idx + 1} dynamic URL requires a sample value (e.g. ORD-9841) for Meta review.`,
            ];
          }
        }
      });
    }

    buttons.forEach((btn, idx) => {
      if (!btn.text.trim()) {
        newErrors[`button_${idx}`] = [`Button #${idx + 1} requires a label text.`];
      } else if (btn.text.length > 25) {
        newErrors[`button_${idx}`] = [`Button #${idx + 1} text cannot exceed 25 characters.`];
      }

      if (btn.type === 'URL' && !btn.url?.trim()) {
        newErrors[`button_${idx}_url`] = [`Button #${idx + 1} requires a valid destination URL.`];
      }
      if (btn.type === 'PHONE_NUMBER' && !btn.phone_number?.trim()) {
        newErrors[`button_${idx}_phone`] = [`Button #${idx + 1} requires a phone number with country code.`];
      }
      if (btn.type === 'COPY_CODE' && !btn.code?.trim()) {
        newErrors[`button_${idx}_code`] = [`Button #${idx + 1} requires an offer/coupon code.`];
      }
    });

    setErrors(Object.keys(newErrors).length > 0 ? newErrors : null);
    return Object.keys(newErrors).length === 0;
  };

  const handleSave = async (submitToMeta: boolean = false) => {
    setGeneralError(null);
    setSuccessMessage(null);

    const isValid = validateTemplate(submitToMeta);
    if (!isValid) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (submitToMeta) {
      setIsSubmitting(true);
    } else {
      setIsSaving(true);
    }

    try {
      const payload: any = {
        name,
        category,
        language,
        body,
        footer: footer.trim() || null,
        submit_to_meta: submitToMeta,
      };

      if (headerType !== 'NONE') {
        const isMediaHeader = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType);
        const hasMediaForCurrentType =
          isMediaHeader && headerMediaPath && (!headerMediaForType || headerMediaForType === headerType);
        payload.header = {
          type: headerType,
          text: headerType === 'TEXT' ? headerText.trim() : undefined,
          sample_value: headerType === 'TEXT' && headerSample ? headerSample : undefined,
          ...(hasMediaForCurrentType
            ? {
                sample_media_path: headerMediaPath,
                sample_media_name: headerMediaName || undefined,
                sample_media_mime: headerMediaMime || undefined,
                sample_media_size: headerMediaSize,
              }
            : {}),
          ...(isMediaHeader && headerSampleUrl.trim()
            ? { sample_url: headerSampleUrl.trim() }
            : {}),
          ...(isMediaHeader && headerExistingHandle
            ? { example: { header_handle: [headerExistingHandle] } }
            : {}),
        };
      } else {
        payload.header = null;
      }

      if (bodyVarMatches.length > 0) {
        payload.sample_values = sampleValues;
      }

      if (buttons.length > 0) {
        payload.buttons = buttons.map((b) => ({
          type: b.type,
          text: b.text.trim(),
          url: b.type === 'URL' ? b.url?.trim() : undefined,
          url_sample: b.type === 'URL' && b.url_sample?.trim() ? b.url_sample.trim() : undefined,
          phone_number: b.type === 'PHONE_NUMBER' ? b.phone_number?.trim() : undefined,
          code: b.type === 'COPY_CODE' ? b.code?.trim() : undefined,
          ...(b.example ? { example: b.example } : {}),
        }));
      } else {
        payload.buttons = null;
      }

      let res;
      if (mode === 'create') {
        res = await api.post('/templates', payload);
      } else {
        res = await api.put(`/templates/${templateId}`, payload);
      }

      setIsDirty(false);
      setSuccessMessage(
        submitToMeta
          ? 'Template successfully submitted to Meta Cloud API for review! Review typically completes within 1-24 hours.'
          : 'Template draft saved successfully.'
      );

      if (submitToMeta) {
        setStatus('submitted');
        setTimeout(() => {
          router.push('/templates');
        }, 1500);
      } else if (mode === 'create' && res?.data?.id) {
        router.replace(`/templates/${res.data.id}/edit`);
      }
    } catch (err: any) {
      if (err.errors) {
        setErrors(err.errors);
      } else {
        setGeneralError(err.message || 'Failed to save template. Please review the highlighted issues.');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSaving(false);
      setIsSubmitting(false);
    }
  };

  const handleBackToTemplates = (e: React.MouseEvent) => {
    if (isDirty) {
      if (!confirm('You have unsaved changes in this template. Are you sure you want to leave?')) {
        e.preventDefault();
      }
    }
  };

  // Generate real-time live preview body with substituted sample values and WhatsApp formatting
  const getRenderedPreviewBody = () => {
    let result = body;
    bodyVarMatches.forEach((varNum) => {
      const sample = sampleValues[varNum] || `{{${varNum}}}`;
      result = result.replace(new RegExp(`{{${varNum}}}`, 'g'), sample);
    });
    return result;
  };

  // Convert WhatsApp markdown (*bold*, _italic_, ~strike~) into styled preview spans
  const formatWhatsAppText = (text: string) => {
    // Escape HTML first
    const lines = text.split('\n');
    return lines.map((line, lineIdx) => {
      // Simple regex replacement for bold, italic, strikethrough
      let formatted = line
        .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
        .replace(/_(.*?)_/g, '<em>$1</em>')
        .replace(/~(.*?)~/g, '<del>$1</del>')
        .replace(/```(.*?)```/g, '<code class="bg-slate-100 px-1 py-0.5 rounded text-[11px] font-mono">$1</code>');

      return (
        <span
          key={lineIdx}
          className="block min-h-[1.2em]"
          dangerouslySetInnerHTML={{ __html: formatted }}
        />
      );
    });
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-16 text-center border border-slate-200 shadow-sm max-w-4xl mx-auto">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500 font-semibold">Loading template configuration...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Breadcrumb & Actions Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/templates"
            onClick={handleBackToTemplates}
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition"
            title="Back to Templates"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-extrabold text-slate-900 text-sm sm:text-base">
                {mode === 'create' ? 'Create WhatsApp Message Template' : `Edit Template: ${name}`}
              </h1>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {mode === 'create' ? 'New' : status}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Design pre-approved Highly Structured Messages (HSM) following Meta’s WhatsApp Cloud API policies.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={isSaving || isSubmitting}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-slate-500" />
            <span>{isSaving ? 'Saving Draft...' : 'Save as Draft'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={isSaving || isSubmitting}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isSubmitting ? 'Submitting to Meta...' : 'Submit to Meta'}</span>
          </button>
        </div>
      </div>

      {/* Alert Banners */}
      {generalError && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5 shadow-sm">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold block mb-0.5">Submission Error</span>
            <span>{generalError}</span>
          </div>
        </div>
      )}

      {errors && (
        <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs font-semibold shadow-sm">
          <div className="flex items-center gap-2 text-amber-800 font-bold mb-1">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Please resolve the following Meta validation requirements:</span>
          </div>
          <ul className="list-disc list-inside space-y-0.5 ml-6 text-amber-700">
            {Object.entries(errors).map(([k, errList]) => (
              <li key={k}>{errList.join(' ')}</li>
            ))}
          </ul>
        </div>
      )}

      {successMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-center gap-2.5 shadow-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Main 2-Column Grid: Form (7 cols) + Sticky WhatsApp Preview (5 cols) */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Form: 7 cols */}
        <div className="lg:col-span-7 space-y-6">
          {/* Card 1: Template Settings */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                <FileCode className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                1. Template Settings
              </h2>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Template Name (snake_case) *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="order_confirmation_v1"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
              />
              <span className="text-[10px] text-slate-400 mt-1 block">
                Lowercase letters, numbers, and underscores only. Cannot contain spaces or special characters.
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Category *
                </label>
                <select
                  value={category}
                  onChange={(e: any) => {
                    setIsDirty(true);
                    setCategory(e.target.value);
                    if (e.target.value === 'authentication') {
                      setHeaderType('NONE');
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                >
                  <option value="utility">Utility (Order, Account, Alerts)</option>
                  <option value="marketing">Marketing (Promotions, Offers)</option>
                  <option value="authentication">Authentication (OTPs, Security)</option>
                </select>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {category === 'marketing' && 'Used for product promotions, discount codes, or cart recovery.'}
                  {category === 'utility' && 'Used for transaction receipts, order updates, or billing alerts.'}
                  {category === 'authentication' && 'Used strictly for one-time passcodes and login security codes.'}
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Language *
                </label>
                <select
                  value={language}
                  onChange={(e) => {
                    setIsDirty(true);
                    setLanguage(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                >
                  <option value="en_US">English (US) - en_US</option>
                  <option value="en_GB">English (UK) - en_GB</option>
                  <option value="hi_IN">Hindi (India) - hi_IN</option>
                  <option value="es_ES">Spanish (Spain) - es_ES</option>
                  <option value="pt_BR">Portuguese (Brazil) - pt_BR</option>
                  <option value="fr_FR">French - fr_FR</option>
                  <option value="de_DE">German - de_DE</option>
                  <option value="ar">Arabic - ar</option>
                  <option value="id_ID">Indonesian - id_ID</option>
                </select>
              </div>
            </div>
          </div>

          {/* Card 2: Message Composer */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-5">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                <Sparkles className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                2. Message Composer
              </h2>
            </div>

            {/* Optional Header Section */}
            {category !== 'authentication' ? (
              <div className="space-y-3 pb-4 border-b border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">
                    Header (Optional)
                  </label>
                  <span className="text-[10px] text-slate-400">
                    Add a headline or media banner to your message
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-2">
                  {[
                    { id: 'NONE', label: 'None', icon: null },
                    { id: 'TEXT', label: 'Text', icon: null },
                    { id: 'IMAGE', label: 'Image', icon: ImageIcon },
                    { id: 'VIDEO', label: 'Video', icon: Video },
                    { id: 'DOCUMENT', label: 'Document', icon: FileText },
                  ].map((h) => {
                    const Icon = h.icon;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          setIsDirty(true);
                          setHeaderType(h.id as any);
                        }}
                        className={`py-2 px-1 text-center rounded-xl text-xs font-bold border transition flex flex-col items-center justify-center gap-1 ${
                          headerType === h.id
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-sm'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {Icon && <Icon className="w-3.5 h-3.5" />}
                        <span>{h.label}</span>
                      </button>
                    );
                  })}
                </div>

                {headerType === 'TEXT' && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      maxLength={60}
                      value={headerText}
                      onChange={(e) => {
                        setIsDirty(true);
                        setHeaderText(e.target.value);
                      }}
                      placeholder="e.g. Order Confirmation #{{1}}"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Supports at most one variable `{"{{1}}"}`</span>
                      <span>{headerText.length}/60 characters</span>
                    </div>

                    {headerVarMatches.length > 0 && (
                      <div className="pt-1">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Sample content for Header `{"{{1}}"}`
                        </label>
                        <input
                          type="text"
                          value={headerSample}
                          onChange={(e) => {
                            setIsDirty(true);
                            setHeaderSample(e.target.value);
                          }}
                          placeholder="e.g. 98412"
                          className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    )}
                  </div>
                )}

                {['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerType) && (() => {
                  const mediaKind = headerType as MetaMediaType;
                  const guideline = META_MEDIA_GUIDELINES[mediaKind];
                  const activeLocalPath =
                    headerMediaForType === mediaKind ? headerMediaPath : '';
                  const activeFileName =
                    headerMediaForType === mediaKind ? headerMediaName : '';

                  return (
                    <div className="p-3.5 bg-emerald-50/40 border border-emerald-200 rounded-xl space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-slate-900 block">
                            Sample {headerType.toLowerCase()} for Meta Review *
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {guideline.acceptedFormats} • {guideline.maxSizeLabel}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-2xs">
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {isUploadingHeaderMedia
                                ? 'Uploading...'
                                : activeLocalPath
                                ? 'Replace File'
                                : `Upload ${headerType.toLowerCase()}`}
                            </span>
                            <input
                              type="file"
                              accept={guideline.acceptAttr}
                              onChange={handleHeaderMediaUpload}
                              disabled={isUploadingHeaderMedia}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={handleUseBuiltInHeaderSample}
                            disabled={isUploadingHeaderMedia}
                            className="px-2.5 py-1.5 bg-white border border-slate-200 hover:border-emerald-400 hover:text-emerald-700 text-slate-700 rounded-lg text-xs font-bold transition"
                          >
                            Use Sample
                          </button>
                        </div>
                      </div>

                      {activeLocalPath && (
                        <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-emerald-200 rounded-lg">
                          <div className="flex items-center gap-2 min-w-0">
                            {mediaKind === 'IMAGE' && (
                              <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            {mediaKind === 'VIDEO' && (
                              <Video className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            {mediaKind === 'DOCUMENT' && (
                              <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-slate-800 block truncate">
                                {activeFileName || activeLocalPath.split('/').pop()}
                              </span>
                              <span className="text-[10px] text-slate-400 block truncate">
                                {headerMediaSize
                                  ? `${Math.max(1, Math.round(headerMediaSize / 1024))} KB`
                                  : 'Attached sample'}{' '}
                                • Uploaded automatically to Meta during template submission
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleClearHeaderMedia}
                            title="Remove sample media"
                            className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {!activeLocalPath && headerExistingHandle && (
                        <div className="flex items-center justify-between gap-2 p-2.5 bg-white border border-slate-200 rounded-lg">
                          <span className="text-[11px] font-semibold text-slate-700">
                            Existing Meta sample handle attached (upload a new file above to replace it).
                          </span>
                          <button
                            type="button"
                            onClick={handleClearHeaderMedia}
                            className="text-[11px] font-bold text-rose-600 hover:text-rose-700"
                          >
                            Clear
                          </button>
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Or Paste Public HTTPS Sample URL
                        </label>
                        <input
                          type="url"
                          value={headerSampleUrl}
                          onChange={(e) => {
                            setIsDirty(true);
                            setHeaderSampleUrl(e.target.value);
                            if (e.target.value.trim()) {
                              setHeaderMediaPath('');
                              setHeaderMediaName('');
                              setHeaderMediaMime('');
                              setHeaderMediaSize(undefined);
                              setHeaderMediaForType('');
                            }
                          }}
                          placeholder={`https://example.com/sample.${mediaKind === 'IMAGE' ? 'jpg' : mediaKind === 'VIDEO' ? 'mp4' : 'pdf'}`}
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                        />
                      </div>

                      {headerMediaError && (
                        <p className="text-[11px] font-semibold text-rose-600">
                          {headerMediaError}
                        </p>
                      )}
                      {headerMediaNotice && (
                        <p className="text-[11px] font-semibold text-emerald-700">
                          {headerMediaNotice}
                        </p>
                      )}

                      <div className="flex items-start gap-2 text-[11px] text-slate-500 pt-1">
                        <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          Meta requires a valid sample handle when approving media headers. Later when sending broadcasts or inbox chats, you can attach a customer-specific {headerType.toLowerCase()} or use this sample.
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Authentication templates do not support media headers according to Meta security rules.</span>
              </div>
            )}

            {/* Message Body Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  Message Body *
                </label>
                <span className="text-[10px] text-slate-400">
                  {body.length}/1024 characters
                </span>
              </div>

              {/* Body Textarea with Toolbar */}
              <div className="border border-slate-200 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500 bg-white">
                <textarea
                  ref={textareaRef}
                  required
                  rows={6}
                  value={body}
                  onChange={(e) => {
                    setIsDirty(true);
                    setBody(e.target.value);
                  }}
                  placeholder="Enter message text... Use {{1}}, {{2}} for variables."
                  className="w-full p-3 text-xs text-slate-900 focus:outline-none resize-y leading-relaxed font-sans"
                />

                {/* Toolbar */}
                <div className="bg-slate-50 px-3 py-2 border-t border-slate-100 flex items-center justify-between gap-2 relative">
                  <div className="flex items-center gap-2">
                    {/* Emoji Picker Button */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setIsEmojiPickerOpen(!isEmojiPickerOpen)}
                        className={`p-1.5 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition flex items-center gap-1 text-xs font-bold ${
                          isEmojiPickerOpen ? 'bg-emerald-100 text-emerald-800' : ''
                        }`}
                        title="Add Emoji"
                      >
                        <Smile className="w-4 h-4" />
                        <span className="hidden sm:inline">Emoji</span>
                      </button>

                      {isEmojiPickerOpen && (
                        <EmojiPicker
                          onSelectEmoji={(emoji) => {
                            handleInsertEmoji(emoji);
                            setIsEmojiPickerOpen(false);
                          }}
                          onClose={() => setIsEmojiPickerOpen(false)}
                        />
                      )}
                    </div>

                    {/* Add Variable Button */}
                    <button
                      type="button"
                      onClick={handleInsertVariable}
                      className="px-2 py-1 bg-white border border-slate-200 hover:border-emerald-400 hover:text-emerald-700 rounded-lg text-xs font-bold text-slate-700 transition flex items-center gap-1 shadow-2xs"
                      title="Insert dynamic variable tag"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Add Variable</span>
                    </button>
                  </div>

                  {/* Formatting quick hints */}
                  <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-slate-400">
                    <span>*bold*</span>
                    <span>_italic_</span>
                    <span>~strike~</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Variable Samples Input Table */}
            {bodyVarMatches.length > 0 && (
              <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <h3 className="font-bold text-slate-900 text-xs">
                      Sample Content for Variables ({bodyVarMatches.length})
                    </h3>
                  </div>
                  <span className="text-[10px] text-emerald-700 font-medium">
                    Required by Meta to approve template
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {bodyVarMatches.map((varNum) => (
                    <div key={varNum} className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[10px]">
                          {"{{" + varNum + "}}"}
                        </span>
                        <span>Sample Value *</span>
                      </label>
                      <input
                        type="text"
                        value={sampleValues[varNum] || ''}
                        onChange={(e) => {
                          setIsDirty(true);
                          setSampleValues({
                            ...sampleValues,
                            [varNum]: e.target.value,
                          });
                        }}
                        placeholder={`e.g. Value for {{${varNum}}}`}
                        className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Optional Footer Section */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  Footer (Optional)
                </label>
                <span className="text-[10px] text-slate-400">
                  {footer.length}/60 characters
                </span>
              </div>
              <input
                type="text"
                maxLength={60}
                value={footer}
                onChange={(e) => {
                  setIsDirty(true);
                  setFooter(e.target.value);
                }}
                placeholder="e.g. Reply STOP to unsubscribe."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <span className="text-[10px] text-slate-400 mt-1 block">
                Variables are not permitted in footers according to Meta rules.
              </span>
            </div>
          </div>

          {/* Card 3: Interactive Buttons */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
                  <ExternalLink className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-xs uppercase tracking-wide">
                    3. Action Buttons (Optional)
                  </h2>
                  <p className="text-[10px] text-slate-400">
                    Add up to 3 quick-reply or call-to-action buttons.
                  </p>
                </div>
              </div>

              {buttons.length < 3 && (
                <button
                  type="button"
                  onClick={handleAddButton}
                  className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-bold transition flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Button</span>
                </button>
              )}
            </div>

            {buttons.length === 0 ? (
              <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-xl">
                <p className="text-xs text-slate-400">No buttons added yet.</p>
                <button
                  type="button"
                  onClick={handleAddButton}
                  className="mt-2 text-xs font-bold text-emerald-600 hover:text-emerald-700"
                >
                  + Add Quick Reply or CTA Button
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {buttons.map((btn, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <select
                          value={btn.type}
                          onChange={(e: any) =>
                            handleUpdateButton(idx, {
                              type: e.target.value,
                              url: e.target.value === 'URL' ? 'https://' : undefined,
                              phone_number: e.target.value === 'PHONE_NUMBER' ? '+1' : undefined,
                              code: e.target.value === 'COPY_CODE' ? 'PROMO' : undefined,
                            })
                          }
                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 font-bold focus:outline-none"
                        >
                          <option value="QUICK_REPLY">Quick Reply</option>
                          <option value="URL">Visit Website (URL)</option>
                          <option value="PHONE_NUMBER">Call Phone Number</option>
                          <option value="COPY_CODE">Copy Offer Code</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveButton(idx, 'up')}
                          disabled={idx === 0}
                          title="Move up"
                          className="p-1 text-slate-400 hover:text-slate-600 disabled:opacity-30 rounded"
                        >
                          <MoveUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveButton(idx, 'down')}
                          disabled={idx === buttons.length - 1}
                          title="Move down"
                          className="p-1 text-slate-400 hover:text-slate-600 disabled:opacity-30 rounded"
                        >
                          <MoveDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveButton(idx)}
                          title="Delete button"
                          className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Button Text *
                        </label>
                        <input
                          type="text"
                          maxLength={25}
                          value={btn.text}
                          onChange={(e) => handleUpdateButton(idx, { text: e.target.value })}
                          placeholder="e.g. Track Order"
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                        <span className="text-[10px] text-slate-400 mt-0.5 block">
                          {btn.text.length}/25 characters
                        </span>
                      </div>

                      {btn.type === 'URL' && (
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Website URL *
                            </label>
                            <input
                              type="text"
                              value={btn.url || ''}
                              onChange={(e) => handleUpdateButton(idx, { url: e.target.value })}
                              placeholder="https://example.com/order/{{1}}"
                              className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                            />
                          </div>
                          {btn.url && /{{\d+}}/.test(btn.url) && (
                            <div>
                              <label className="block text-[11px] font-bold text-emerald-700 mb-1">
                                Sample URL Value for {"{{1}}"} *
                              </label>
                              <input
                                type="text"
                                value={btn.url_sample || ''}
                                onChange={(e) => handleUpdateButton(idx, { url_sample: e.target.value })}
                                placeholder="e.g. ORD-9841 or https://example.com/order/ORD-9841"
                                className="w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {btn.type === 'PHONE_NUMBER' && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Phone Number with Country Code *
                          </label>
                          <input
                            type="text"
                            value={btn.phone_number || ''}
                            onChange={(e) => handleUpdateButton(idx, { phone_number: e.target.value })}
                            placeholder="+1 555 123 4567"
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                          />
                        </div>
                      )}

                      {btn.type === 'COPY_CODE' && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Offer / Coupon Code *
                          </label>
                          <input
                            type="text"
                            value={btn.code || ''}
                            onChange={(e) => handleUpdateButton(idx, { code: e.target.value })}
                            placeholder="e.g. DISCOUNT20"
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono font-bold"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Sticky WhatsApp Live Device Preview: 5 cols */}
        <div className="lg:col-span-5 sticky top-6">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-md p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-slate-900 text-xs">
                  WhatsApp Live Preview
                </h3>
              </div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Real-Time
              </span>
            </div>

            {/* Mobile Phone Mockup */}
            <div className="w-full max-w-sm mx-auto rounded-[32px] overflow-hidden border-4 border-slate-800 shadow-xl bg-slate-900">
              {/* WhatsApp App Bar */}
              <div className="bg-[#075E54] text-white px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-900 font-bold text-xs flex items-center justify-center">
                    BE
                  </div>
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-xs leading-none">B2B Exports LLC</span>
                      <span className="w-3 h-3 rounded-full bg-emerald-400 text-white flex items-center justify-center text-[8px] font-bold">
                        ✓
                      </span>
                    </div>
                    <span className="text-[9px] text-emerald-200">Official Business Account</span>
                  </div>
                </div>
                <div className="text-[10px] text-emerald-100 font-mono">10:48</div>
              </div>

              {/* Chat Canvas (authentic WhatsApp textured wallpaper) */}
              <div className="bg-[#EFEAE2] p-4 min-h-[380px] flex flex-col justify-end space-y-2 relative">
                {/* Date stamp badge */}
                <div className="text-center my-1">
                  <span className="bg-white/80 shadow-2xs backdrop-blur-xs text-[10px] text-slate-600 font-bold px-2 py-0.5 rounded-md">
                    TODAY
                  </span>
                </div>

                {/* WhatsApp Chat Bubble */}
                <div className="bg-white rounded-2xl rounded-tl-sm p-3.5 shadow-sm text-xs text-slate-800 space-y-2 border border-slate-100 max-w-[94%]">
                  {/* Header rendering */}
                  {headerType === 'TEXT' && headerText && (
                    <div className="font-bold text-[13px] text-slate-900 pb-1 border-b border-slate-100">
                      {headerText.replace(/{{1}}/g, headerSample || '{{1}}')}
                    </div>
                  )}

                  {headerType === 'IMAGE' && (() => {
                    const previewImgUrl =
                      (headerMediaForType === 'IMAGE' ? headerMediaPath : '') ||
                      headerSampleUrl.trim();
                    return (
                      <div className="bg-slate-100 rounded-xl h-36 flex flex-col items-center justify-center text-slate-400 border border-slate-200 overflow-hidden">
                        {previewImgUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={previewImgUrl}
                            alt="Template header preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <>
                            <ImageIcon className="w-8 h-8 text-slate-300 mb-1" />
                            <span className="text-[11px] font-semibold">Image Header Preview</span>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {headerType === 'VIDEO' && (() => {
                    const previewVidUrl =
                      (headerMediaForType === 'VIDEO' ? headerMediaPath : '') ||
                      headerSampleUrl.trim();
                    return (
                      <div className="bg-slate-800 rounded-xl h-36 flex flex-col items-center justify-center text-white/80 border border-slate-700 overflow-hidden">
                        {previewVidUrl ? (
                          <video
                            src={previewVidUrl}
                            controls
                            className="w-full h-full object-cover bg-black"
                          />
                        ) : (
                          <>
                            <Video className="w-8 h-8 text-white/60 mb-1" />
                            <span className="text-[11px] font-semibold">Video Header Preview</span>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {headerType === 'DOCUMENT' && (() => {
                    const previewDocName =
                      (headerMediaForType === 'DOCUMENT' ? headerMediaName : '') ||
                      (headerSampleUrl.trim() ? headerSampleUrl.trim().split('/').pop() : '') ||
                      'Attachment_Document.pdf';
                    const sizeLabel = headerMediaSize
                      ? headerMediaSize >= 1024 * 1024
                        ? `${(headerMediaSize / (1024 * 1024)).toFixed(1)} MB`
                        : `${Math.max(1, Math.round(headerMediaSize / 1024))} KB`
                      : 'PDF Sample';
                    return (
                      <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex items-center gap-2">
                        <FileText className="w-6 h-6 text-emerald-600 shrink-0" />
                        <div className="text-left overflow-hidden">
                          <span className="font-bold text-[11px] text-slate-900 block truncate">
                            {previewDocName}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            DOCUMENT • {sizeLabel}
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Body Text */}
                  <div className="leading-relaxed whitespace-pre-wrap break-words text-slate-800 font-sans text-xs">
                    {formatWhatsAppText(getRenderedPreviewBody())}
                  </div>

                  {/* Footer Text */}
                  {footer && (
                    <div className="text-[10px] text-slate-400 pt-1 italic">
                      {footer}
                    </div>
                  )}

                  {/* Time + Delivery Double Check */}
                  <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 pt-0.5">
                    <span>10:48 AM</span>
                    <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                  </div>
                </div>

                {/* WhatsApp Action Buttons (rendered attached or below bubble) */}
                {buttons.length > 0 && (
                  <div className="space-y-1.5 pt-0.5 max-w-[94%]">
                    {buttons.map((btn, idx) => (
                      <div
                        key={idx}
                        className="bg-white hover:bg-slate-50 text-emerald-600 font-bold text-xs py-2 px-3 rounded-xl shadow-2xs border border-slate-200 flex items-center justify-center gap-1.5 text-center cursor-default transition"
                      >
                        {btn.type === 'URL' && <ExternalLink className="w-3.5 h-3.5" />}
                        {btn.type === 'PHONE_NUMBER' && <Phone className="w-3.5 h-3.5" />}
                        {btn.type === 'COPY_CODE' && <Copy className="w-3.5 h-3.5" />}
                        <span>{btn.text || `Button ${idx + 1}`}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Helper tips */}
            <div className="p-3 bg-slate-50 rounded-xl text-[11px] text-slate-500 leading-normal border border-slate-100">
              <span className="font-bold text-slate-700 block mb-0.5">Tip:</span>
              The preview dynamically renders your sample values exactly as your customer will see them on WhatsApp mobile or web.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
