'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser } from '@/lib/department';
import { ContactGroup, Tag } from '@/lib/types';
import {
  extractDynamicButtonSlots,
  extractHeaderTextVariables,
  extractOrderedTemplateVars,
} from '@/lib/templateParams';
import {
  APP_TIMEZONE,
  formatDateTimeLocalInTimeZone,
  parseDateTimeInTimeZone,
} from '@/lib/timezone';
import { formatDateTimeInAppTz } from '@/lib/dateFormat';
import {
  Megaphone,
  CheckCircle2,
  Clock,
  Send,
  Users,
  FileText,
  Layers,
  Tag as TagIcon,
  ChevronRight,
  ChevronLeft,
  Calendar,
  Sparkles,
  Smartphone,
  Eye,
  Check,
  Upload,
  Image as ImageIcon,
  Video,
  Link2,
  Paperclip,
  X,
} from 'lucide-react';
import Link from 'next/link';

export default function CampaignWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const showMetaId = isAdminUser(user);

  // Wizard Steps: 1: Details -> 2: Template -> 3: Map Variables -> 4: Audience -> 5: Review
  const [currentStep, setCurrentStep] = useState(1);

  // Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sendTiming, setSendTiming] = useState<'now' | 'later'>('now');
  const [scheduledAt, setScheduledAt] = useState('');

  // Templates
  const [templates, setTemplates] = useState<any[]>([]);
  const [templateFilter, setTemplateFilter] = useState<'all' | 'approved' | 'submitted' | 'media'>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<any | null>(null);
  const [templateVariables, setTemplateVariables] = useState<string[]>([]);
  const [variableMappings, setVariableMappings] = useState<Record<string, string>>({});

  // Media Header Attachment (for IMAGE / DOCUMENT / VIDEO templates)
  const [mediaHeader, setMediaHeader] = useState<{
    type: 'IMAGE' | 'DOCUMENT' | 'VIDEO';
    source: 'upload' | 'url' | 'sample';
    file_path?: string;
    url?: string;
    file_name?: string;
    mime_type?: string;
    file_size?: number;
  } | null>(null);
  const [mediaInputMode, setMediaInputMode] = useState<'upload' | 'url'>('upload');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [showStep5MediaEditor, setShowStep5MediaEditor] = useState(false);
  const mediaFileInputRef = useRef<HTMLInputElement>(null);

  // Audience
  const [targetType, setTargetType] = useState<'all' | 'groups' | 'tags' | 'contacts'>('all');
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTargetIds, setSelectedTargetIds] = useState<number[]>([]);
  const [audienceCount, setAudienceCount] = useState<number>(0);
  const [excludedOptedOut, setExcludedOptedOut] = useState<number>(0);
  const [audienceSample, setAudienceSample] = useState<any[]>([]);
  const [loadingAudience, setLoadingAudience] = useState(false);

  // Execution
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadPrerequisites();
  }, []);

  // Pre-select group if query param ?target_type=groups&target_ids=...
  useEffect(() => {
    const qType = searchParams.get('target_type');
    const qIds = searchParams.get('target_ids');
    if (qType === 'groups' && qIds) {
      setTargetType('groups');
      const parsedIds = qIds.split(',').map(Number).filter(Boolean);
      setSelectedTargetIds(parsedIds);
    }
  }, [searchParams]);

  const loadPrerequisites = async () => {
    try {
      // 1. Fetch templates
      const tRes = await api.get('/templates');
      const allTemplates = Array.isArray(tRes) ? tRes : tRes.templates || tRes.data || [];
      setTemplates(allTemplates);
      // Auto-select first approved template, or first template
      const approvedFirst = allTemplates.find((t: any) => t.status?.toLowerCase() === 'approved');
      if (approvedFirst) {
        handleSelectTemplate(approvedFirst);
      } else if (allTemplates.length > 0) {
        handleSelectTemplate(allTemplates[0]);
      }

      // 2. Fetch groups
      const gRes = await api.get('/contacts/groups');
      setGroups(gRes.groups || []);

      // 3. Fetch tags
      const tagRes = await api.get('/tags');
      setTags(tagRes.tags || tagRes || []);
    } catch (e) {
      console.error('Failed to load campaign prerequisites:', e);
    }
  };

  const handleSelectTemplate = (template: any) => {
    setSelectedTemplate(template);
    const uniqueVars = extractOrderedTemplateVars(template.body || '');
    setTemplateVariables(uniqueVars);

    // Initialize mappings: {{1}} defaults to {{contact.name}}, plus header & dynamic buttons
    const initialMap: Record<string, string> = {};
    for (const v of uniqueVars) {
      initialMap[v] = v === '1' ? '{{contact.name}}' : '';
    }
    const hdrKeys = extractHeaderTextVariables(template.header);
    for (const hk of hdrKeys) {
      initialMap[`__header_${hk}`] =
        template.header?.sample_value || template.header?.example?.header_text?.[0] || '';
    }
    const btnSlots = extractDynamicButtonSlots(template.buttons);
    for (const slot of btnSlots) {
      initialMap[`__btn_${slot.index}`] = slot.defaultValue || '';
    }
    setVariableMappings(initialMap);
    setMediaHeader(null);
    setMediaError(null);
    setMediaWarning(null);
    setMediaNotice(null);
    setMediaInputMode('upload');
    setShowStep5MediaEditor(false);
  };

  const selectedHeaderType = selectedTemplate?.header?.type as
    | 'IMAGE'
    | 'DOCUMENT'
    | 'VIDEO'
    | 'TEXT'
    | undefined;
  const hasMediaHeader = Boolean(
    selectedHeaderType && ['IMAGE', 'DOCUMENT', 'VIDEO'].includes(selectedHeaderType)
  );
  const templateHeaderVariables = extractHeaderTextVariables(selectedTemplate?.header);
  const dynamicButtonSlots = extractDynamicButtonSlots(selectedTemplate?.buttons);

  const handleMediaFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedHeaderType || !hasMediaHeader) return;

    setUploadingMedia(true);
    setMediaError(null);
    setMediaWarning(null);
    setMediaNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('expected_type', selectedHeaderType);
      const res = await api.postFormData('/campaigns/upload-media', formData);
      if (res.warning) {
        setMediaWarning(res.warning);
      }
      if (res.notice) {
        setMediaNotice(res.notice);
      }
      setMediaHeader({
        type: selectedHeaderType as 'IMAGE' | 'DOCUMENT' | 'VIDEO',
        source: 'upload',
        file_path: res.file_path,
        file_name: res.file_name,
        mime_type: res.file_type,
        file_size: res.file_size,
      });
    } catch (err: any) {
      setMediaError(err.message || 'Failed to upload attachment');
    } finally {
      setUploadingMedia(false);
      if (mediaFileInputRef.current) {
        mediaFileInputRef.current.value = '';
      }
    }
  };

  const handleUseSampleMedia = () => {
    if (!selectedHeaderType || !hasMediaHeader) return;
    setMediaError(null);
    setMediaWarning(null);
    setMediaNotice(null);
    if (selectedHeaderType === 'IMAGE') {
      setMediaHeader({
        type: 'IMAGE',
        source: 'sample',
        file_path: '/samples/sample_showcase.jpg',
        file_name: 'sample_showcase.jpg',
        mime_type: 'image/jpeg',
      });
    } else if (selectedHeaderType === 'DOCUMENT') {
      setMediaHeader({
        type: 'DOCUMENT',
        source: 'sample',
        file_path: '/samples/sample_invoice.pdf',
        file_name: 'sample_invoice.pdf',
        mime_type: 'application/pdf',
      });
    } else if (selectedHeaderType === 'VIDEO') {
      setMediaHeader({
        type: 'VIDEO',
        source: 'sample',
        file_path: '/samples/sample_walkthrough.mp4',
        file_name: 'sample_walkthrough.mp4',
        mime_type: 'video/mp4',
      });
    }
  };

  // Re-calculate audience preview on audience selection change
  useEffect(() => {
    updateAudiencePreview();
  }, [targetType, selectedTargetIds]);

  const updateAudiencePreview = async () => {
    setLoadingAudience(true);
    try {
      const res = await api.post('/campaigns/audience-preview', {
        target_type: targetType,
        target_ids: selectedTargetIds,
      });
      setAudienceCount(res.total || 0);
      setExcludedOptedOut(res.excluded_opted_out || 0);
      setAudienceSample(res.sample || []);
    } catch (e) {
      console.error('Failed to update audience preview:', e);
    } finally {
      setLoadingAudience(false);
    }
  };

  const toggleTargetId = (id: number) => {
    setSelectedTargetIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const renderSamplePreviewText = () => {
    if (!selectedTemplate) return '';
    let text = selectedTemplate.body || '';
    for (const [varNum, val] of Object.entries(variableMappings)) {
      const displayVal =
        val === '{{contact.name}}' ? 'Aarav Sharma' : val || `[Variable {{${varNum}}}]`;
      text = text.replace(new RegExp(`\\{\\{${varNum}\\}\\}`, 'g'), displayVal);
    }
    return text;
  };

  const handleLaunch = async () => {
    if (!name.trim()) {
      setError('Please provide a campaign name.');
      setCurrentStep(1);
      return;
    }
    if (!selectedTemplate) {
      setError('Please select a WhatsApp template.');
      setCurrentStep(2);
      return;
    }
    if (audienceCount === 0) {
      setError('Audience size is 0. Please select an audience segment with contacts.');
      setCurrentStep(4);
      return;
    }

    let scheduledIso: string | null = null;
    if (sendTiming === 'later') {
      if (!scheduledAt) {
        setError('Please select a date and time for your scheduled campaign.');
        setCurrentStep(1);
        return;
      }
      const parsedDate = parseDateTimeInTimeZone(scheduledAt, APP_TIMEZONE);
      if (!parsedDate) {
        setError('Please provide a valid scheduled date and time.');
        setCurrentStep(1);
        return;
      }
      scheduledIso = parsedDate.toISOString();
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await api.post('/campaigns', {
        name: name.trim(),
        description: description.trim(),
        template_id: selectedTemplate.id,
        template_params: variableMappings,
        media_header: hasMediaHeader && mediaHeader ? mediaHeader : null,
        target_type: targetType,
        target_ids: selectedTargetIds,
        send_now: sendTiming === 'now',
        scheduled_at: scheduledIso,
      });

      router.push(`/campaigns/${res.campaign_id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create campaign');
      setIsSubmitting(false);
    }
  };

  const mediaAcceptAttr =
    selectedHeaderType === 'IMAGE'
      ? 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
      : selectedHeaderType === 'VIDEO'
      ? 'video/mp4,video/3gpp,video/quicktime,video/webm,.mp4,.3gp,.mov,.webm'
      : '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt';

  const mediaTemplates = templates.filter(
    (t) => t.header?.type && ['IMAGE', 'DOCUMENT', 'VIDEO'].includes(t.header.type)
  );

  const activeMediaPreviewUrl = mediaHeader?.file_path || mediaHeader?.url || '';

  const renderMediaAttachmentControls = () => {
    if (!hasMediaHeader || !selectedHeaderType) return null;

    return (
      <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
              {selectedHeaderType === 'IMAGE' ? (
                <ImageIcon className="w-4 h-4" />
              ) : selectedHeaderType === 'VIDEO' ? (
                <Video className="w-4 h-4" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">
                Template {selectedHeaderType === 'IMAGE' ? 'Image' : selectedHeaderType === 'VIDEO' ? 'Video' : 'Document / PDF'} Attachment
              </div>
              <div className="text-[11px] text-slate-500">
                Upload a file directly or paste a public HTTPS link to attach to every broadcast message.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setMediaInputMode('upload')}
              className={`px-2.5 py-1 rounded-md transition flex items-center gap-1 ${
                mediaInputMode === 'upload'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Upload className="w-3 h-3" />
              <span>Upload</span>
            </button>
            <button
              type="button"
              onClick={() => setMediaInputMode('url')}
              className={`px-2.5 py-1 rounded-md transition flex items-center gap-1 ${
                mediaInputMode === 'url'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Link2 className="w-3 h-3" />
              <span>URL</span>
            </button>
          </div>
        </div>

        {mediaError && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-semibold">
            {mediaError}
          </div>
        )}

        {mediaWarning && (
          <div className="p-2.5 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg text-[11px] leading-relaxed">
            <strong>Compatibility Warning:</strong> {mediaWarning}
          </div>
        )}

        {mediaNotice && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-[11px] leading-relaxed">
            <strong>WhatsApp Ready:</strong> {mediaNotice}
          </div>
        )}

        {mediaInputMode === 'upload' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => mediaFileInputRef.current?.click()}
                className="px-3.5 py-2 bg-white hover:bg-emerald-50 border border-dashed border-emerald-400 text-emerald-700 rounded-xl text-xs font-bold transition flex items-center gap-2 disabled:opacity-50"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>
                  {uploadingMedia
                    ? selectedHeaderType === 'VIDEO'
                      ? 'Uploading & Optimizing Video...'
                      : 'Uploading...'
                    : mediaHeader
                    ? `Replace ${selectedHeaderType.toLowerCase()}`
                    : `Choose ${selectedHeaderType === 'IMAGE' ? 'Image (JPG/PNG)' : selectedHeaderType === 'VIDEO' ? 'Video (MP4/MOV)' : 'Document (PDF/DOC)'}`}
                </span>
              </button>

              <button
                type="button"
                onClick={handleUseSampleMedia}
                className="px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-xl text-[11px] font-semibold transition"
              >
                Use Sample {selectedHeaderType === 'IMAGE' ? 'Image' : selectedHeaderType === 'VIDEO' ? 'Video' : 'PDF'}
              </button>

              {selectedHeaderType === 'VIDEO' && (
                <a
                  href="/samples/sample_walkthrough.mp4"
                  download="sample_walkthrough.mp4"
                  className="px-2.5 py-2 text-emerald-700 hover:text-emerald-800 hover:underline text-[11px] font-semibold"
                >
                  Download Sample MP4
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <input
              type="url"
              value={mediaHeader?.source === 'url' ? mediaHeader.url || '' : ''}
              onChange={(e) => {
                const val = e.target.value;
                setMediaError(null);
                if (!val.trim()) {
                  setMediaHeader(null);
                } else {
                  setMediaHeader({
                    type: selectedHeaderType as 'IMAGE' | 'DOCUMENT' | 'VIDEO',
                    source: 'url',
                    url: val.trim(),
                    file_name:
                      mediaHeader?.file_name ||
                      val.trim().split('/').pop()?.split('?')[0] ||
                      (selectedHeaderType === 'DOCUMENT' ? 'Document.pdf' : 'media'),
                  });
                }
              }}
              placeholder={`https://example.com/${selectedHeaderType === 'IMAGE' ? 'banner.jpg' : selectedHeaderType === 'VIDEO' ? 'promo.mp4' : 'brochure.pdf'}`}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
            />
            {selectedHeaderType === 'DOCUMENT' && mediaHeader?.source === 'url' && (
              <input
                type="text"
                value={mediaHeader.file_name || ''}
                onChange={(e) =>
                  setMediaHeader((prev) =>
                    prev ? { ...prev, file_name: e.target.value } : prev
                  )
                }
                placeholder="Document display filename (e.g. Product_Catalog.pdf)"
                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
              />
            )}
          </div>
        )}

        {/* Current Selected Attachment Chip / Preview */}
        {mediaHeader && (
          <div className="p-2.5 bg-white border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {selectedHeaderType === 'IMAGE' && activeMediaPreviewUrl ? (
                <img
                  src={activeMediaPreviewUrl}
                  alt={mediaHeader.file_name || 'Header image'}
                  className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  {selectedHeaderType === 'VIDEO' ? (
                    <Video className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {mediaHeader.file_name || mediaHeader.url || 'Attached media'}
                </div>
                <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                  <span className="uppercase font-semibold text-emerald-700">{mediaHeader.source}</span>
                  {mediaHeader.file_size ? (
                    <span>• {(mediaHeader.file_size / 1024).toFixed(1)} KB</span>
                  ) : null}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMediaHeader(null);
                setMediaWarning(null);
                setMediaNotice(null);
              }}
              title="Remove attachment"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <input
        ref={mediaFileInputRef}
        type="file"
        accept={mediaAcceptAttr}
        onChange={handleMediaFileUpload}
        className="hidden"
      />
      {/* Wizard Step Progress Tracker */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
        {[
          { step: 1, title: 'Details' },
          { step: 2, title: 'Template' },
          { step: 3, title: 'Variables & Media' },
          { step: 4, title: 'Audience' },
          { step: 5, title: 'Review & Send' },
        ].map((s, idx) => (
          <React.Fragment key={s.step}>
            <div
              onClick={() => s.step < currentStep && setCurrentStep(s.step)}
              className={`flex items-center gap-2 cursor-pointer ${
                currentStep === s.step
                  ? 'text-emerald-700 font-bold'
                  : currentStep > s.step
                  ? 'text-slate-800 font-semibold'
                  : 'text-slate-400'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${
                  currentStep === s.step
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : currentStep > s.step
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                {currentStep > s.step ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : s.step}
              </div>
              <span className="hidden sm:inline text-xs">{s.title}</span>
            </div>
            {idx < 4 && <div className="h-0.5 flex-1 mx-2 bg-slate-100" />}
          </React.Fragment>
        ))}
      </div>

      {error && (
        <div className="p-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold">
          {error}
        </div>
      )}

      {/* STEP 1: Details & Timing */}
      {currentStep === 1 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Campaign Details & Timing</h3>
            <p className="text-xs text-slate-500">
              Provide a campaign title and decide whether to broadcast immediately or schedule for later.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Campaign Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Diwali Mega Sale Announcement, Hardware Catalog Launch"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Description (Optional)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Internal notes or campaign objective..."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 resize-none"
              />
            </div>

            <div className="pt-2">
              <label className="block text-xs font-bold text-slate-700 mb-2">Send Schedule</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  onClick={() => setSendTiming('now')}
                  className={`p-4 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                    sendTiming === 'now'
                      ? 'bg-emerald-50/70 border-emerald-400 ring-2 ring-emerald-500/20'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg shrink-0">
                    <Send className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">Send Immediately</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Dispatch to all recipients as soon as you confirm.
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => setSendTiming('later')}
                  className={`p-4 rounded-xl border cursor-pointer transition flex items-start gap-3 ${
                    sendTiming === 'later'
                      ? 'bg-purple-50/70 border-purple-400 ring-2 ring-purple-500/20'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="p-2 bg-purple-100 text-purple-700 rounded-lg shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">Schedule for Later</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Pick a specific date & time to dispatch automatically.
                    </div>
                  </div>
                </div>
              </div>

              {sendTiming === 'later' && (
                <div className="mt-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Select Date & Time (Atlanta — EST / EDT)
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    min={formatDateTimeLocalInTimeZone(new Date(), APP_TIMEZONE)}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-purple-500"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (!name.trim()) {
                  setError('Please enter a campaign name.');
                  return;
                }
                if (sendTiming === 'later' && !scheduledAt) {
                  setError('Please select a date and time for scheduled dispatch.');
                  return;
                }
                setError(null);
                setCurrentStep(2);
              }}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <span>Next: Select Template</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Choose Template */}
      {currentStep === 2 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Choose WhatsApp Template</h3>
              <p className="text-xs text-slate-500">
                Meta requires templates to be Approved to broadcast messages outside the 24-hour window.
              </p>
            </div>

            {/* Template Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
              {[
                { id: 'all', label: `All (${templates.length})` },
                { id: 'approved', label: `Approved (${templates.filter((t: any) => t.status === 'approved').length})` },
                { id: 'media', label: `Media / Docs (${mediaTemplates.length})` },
                { id: 'submitted', label: `In Review (${templates.filter((t: any) => t.status === 'submitted').length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTemplateFilter(f.id as any)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    templateFilter === f.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {templates.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
              No templates available. Please create templates in the Templates section.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {templates
                .filter((tpl) => {
                  if (templateFilter === 'approved') return tpl.status === 'approved';
                  if (templateFilter === 'submitted') return tpl.status === 'submitted';
                  if (templateFilter === 'media') {
                    return tpl.header?.type && ['IMAGE', 'DOCUMENT', 'VIDEO'].includes(tpl.header.type);
                  }
                  return true;
                })
                .map((tpl) => {
                  const isSelected = selectedTemplate?.id === tpl.id;
                  const isApproved = tpl.status === 'approved';
                  const isReview = tpl.status === 'submitted';

                  return (
                    <div
                      key={tpl.id}
                      onClick={() => handleSelectTemplate(tpl)}
                      className={`p-4 rounded-xl border text-left cursor-pointer transition flex flex-col justify-between ${
                        isSelected
                          ? 'bg-emerald-50/70 border-emerald-400 ring-2 ring-emerald-500/20'
                          : 'bg-white hover:bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <span className="font-bold text-slate-900 text-xs font-mono">{tpl.name}</span>
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                {tpl.category}
                              </span>
                              {tpl.header?.type === 'IMAGE' ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                  📷 Image
                                </span>
                              ) : tpl.header?.type === 'VIDEO' ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                  🎥 Video
                                </span>
                              ) : tpl.header?.type === 'DOCUMENT' ? (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                  📄 Document
                                </span>
                              ) : (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                                  💬 Text
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400 font-mono">{tpl.language}</span>
                            </div>
                          </div>

                          {/* Status Badge */}
                          <div className="shrink-0">
                            {isApproved ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Approved</span>
                              </span>
                            ) : isReview ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>In Review</span>
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                Draft
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Header preview if text or attachment */}
                        {tpl.header && (
                          <div className="text-[11px] font-semibold text-slate-700 bg-slate-100/70 px-2.5 py-1 rounded-t-lg border-x border-t border-slate-200">
                            {tpl.header.text || `[Attachment: ${tpl.header.type}]`}
                          </div>
                        )}

                        <p className={`text-xs text-slate-600 bg-slate-50/80 p-2.5 border border-slate-200 font-sans leading-relaxed whitespace-pre-wrap ${tpl.header ? 'rounded-b-lg' : 'rounded-lg'}`}>
                          {tpl.body}
                        </p>

                        {tpl.footer && (
                          <p className="text-[10px] text-slate-400 italic mt-1 pl-1">{tpl.footer}</p>
                        )}

                        {tpl.buttons && tpl.buttons.length > 0 && (
                          <div className="mt-2 flex items-center gap-1 flex-wrap">
                            {tpl.buttons.map((btn: any, bi: number) => (
                              <span key={bi} className="text-[10px] font-semibold px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                                {btn.text}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                        <span>
                          {showMetaId
                            ? `Meta ID: ${tpl.meta_template_id || 'Not synced'}`
                            : `Language: ${tpl.language || 'en_US'}`}
                        </span>
                        {isSelected && (
                          <span className="font-bold text-emerald-700 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            Selected
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {selectedTemplate && selectedTemplate.status !== 'approved' && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
              <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Template In Review:</span> "{selectedTemplate.name}" is currently awaiting Meta approval. You can prepare this campaign as a draft or schedule it. For immediate broadcast now, select an approved template such as <strong>hello_world</strong>.
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex justify-between">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedTemplate) {
                  setError('Please select a template.');
                  return;
                }
                setError(null);
                setCurrentStep(
                  templateVariables.length > 0 ||
                    hasMediaHeader ||
                    templateHeaderVariables.length > 0 ||
                    dynamicButtonSlots.length > 0
                    ? 3
                    : 4
                );
              }}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <span>
                {templateVariables.length > 0 ||
                hasMediaHeader ||
                templateHeaderVariables.length > 0 ||
                dynamicButtonSlots.length > 0
                  ? 'Next: Variables & Media'
                  : 'Next: Audience'}
              </span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Map Variables & Media Attachment */}
      {currentStep === 3 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {hasMediaHeader ? 'Attach Campaign Media & Map Variables' : 'Map Personalization Variables'}
            </h3>
            <p className="text-xs text-slate-500">
              {hasMediaHeader
                ? 'Upload an image, document (PDF), or video for your template header and customize dynamic variables.'
                : 'Customize dynamic placeholders in your template with contact attributes or fixed promo text.'}
            </p>
          </div>

          {hasMediaHeader && renderMediaAttachmentControls()}

          {!hasMediaHeader && mediaTemplates.length > 0 && (
            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl text-xs text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="font-bold">Want to attach an Image, Document (PDF), or Video?</div>
                <div className="text-[11px] text-blue-700">
                  Switch to a media-header template to send campaign files:
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {mediaTemplates.slice(0, 3).map((mt) => (
                  <button
                    key={mt.id}
                    type="button"
                    onClick={() => handleSelectTemplate(mt)}
                    className="px-2.5 py-1 bg-white hover:bg-blue-100 border border-blue-300 rounded-lg text-[11px] font-bold text-blue-800 transition"
                  >
                    {mt.header?.type === 'IMAGE' ? '📷' : mt.header?.type === 'VIDEO' ? '🎥' : '📄'} {mt.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {templateVariables.length > 0 && (
            <div className="space-y-4 max-w-lg">
              {templateVariables.map((v) => (
              <div key={v} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md font-mono">
                    Variable &#123;&#123;{v}&#125;&#125;
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {v === '1' ? 'Recipient Name' : `Custom Value ${v}`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={
                      variableMappings[v] === '{{contact.name}}' || variableMappings[v] === '{{contact.phone}}'
                        ? variableMappings[v]
                        : 'custom'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      setVariableMappings((prev) => ({
                        ...prev,
                        [v]: val === 'custom' ? '' : val,
                      }));
                    }}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    <option value="{{contact.name}}">Contact Name</option>
                    <option value="{{contact.phone}}">Contact Phone</option>
                    <option value="custom">Custom Text / Code</option>
                  </select>

                  {variableMappings[v] !== '{{contact.name}}' && variableMappings[v] !== '{{contact.phone}}' && (
                    <input
                      type="text"
                      value={variableMappings[v] || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setVariableMappings((prev) => ({ ...prev, [v]: val }));
                      }}
                      placeholder={`Enter value for {{${v}}}...`}
                      className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  )}
                </div>
              </div>
            ))}
            </div>
          )}

          {(templateHeaderVariables.length > 0 || dynamicButtonSlots.length > 0) && (
            <div className="space-y-4 max-w-lg">
              {templateHeaderVariables.map((hk) => {
                const mapKey = `__header_${hk}`;
                const val = variableMappings[mapKey] || '';
                return (
                  <div key={mapKey} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <span className="font-bold text-xs text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md font-mono inline-block">
                      Header Variable &#123;&#123;{hk}&#125;&#125;
                    </span>
                    <input
                      type="text"
                      value={val}
                      onChange={(e) =>
                        setVariableMappings((prev) => ({ ...prev, [mapKey]: e.target.value }))
                      }
                      placeholder={`Enter header variable {{${hk}}} value...`}
                      className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                );
              })}

              {dynamicButtonSlots.map((slot) => {
                const mapKey = `__btn_${slot.index}`;
                const val = variableMappings[mapKey] || '';
                return (
                  <div key={mapKey} className="p-3.5 bg-emerald-50/40 border border-emerald-200 rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs text-emerald-800">
                        {slot.subType === 'url'
                          ? `Button "${slot.label}" Dynamic URL Parameter`
                          : `Button "${slot.label}" Offer Code`}
                      </span>
                      {slot.urlTemplate && (
                        <span className="text-[10px] font-mono text-slate-500 truncate max-w-[220px]">
                          {slot.urlTemplate}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {slot.subType === 'url' && (
                        <select
                          value={
                            val === '{{contact.phone}}' || val === '{{contact.name}}'
                              ? val
                              : 'custom'
                          }
                          onChange={(e) => {
                            const selected = e.target.value;
                            setVariableMappings((prev) => ({
                              ...prev,
                              [mapKey]: selected === 'custom' ? slot.defaultValue || '' : selected,
                            }));
                          }}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                        >
                          <option value="custom">Custom Value / Suffix</option>
                          <option value="{{contact.phone}}">Contact Phone</option>
                          <option value="{{contact.name}}">Contact Name</option>
                        </select>
                      )}
                      {val !== '{{contact.phone}}' && val !== '{{contact.name}}' && (
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            setVariableMappings((prev) => ({ ...prev, [mapKey]: e.target.value }))
                          }
                          placeholder={slot.defaultValue || 'e.g. ORD-9841'}
                          className="flex-1 px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:border-emerald-500"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Sample Preview */}
          <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-1">
            <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              Live Preview for Sample Contact (Aarav Sharma):
            </div>
            <p className="text-xs text-slate-800 whitespace-pre-wrap">{renderSamplePreviewText()}</p>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-between">
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentStep(4)}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <span>Next: Select Audience</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Audience Selection */}
      {currentStep === 4 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Select Campaign Audience</h3>
            <p className="text-xs text-slate-500">
              Filter recipients using Contact Groups, Tags, or select all workspace contacts.
            </p>
          </div>

          {/* Audience Type Radio Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { type: 'all', title: 'All Contacts', desc: 'Broadcast to all customers in CRM', icon: Users },
              { type: 'groups', title: 'Contact Groups', desc: 'Target specific segmented groups', icon: Layers },
              { type: 'tags', title: 'Audience Tags', desc: 'Filter contacts by assigned tags', icon: TagIcon },
            ].map((t) => {
              const Icon = t.icon;
              const isSelected = targetType === t.type;
              return (
                <div
                  key={t.type}
                  onClick={() => {
                    setTargetType(t.type as any);
                    setSelectedTargetIds([]);
                  }}
                  className={`p-4 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? 'bg-emerald-50/70 border-emerald-400 ring-2 ring-emerald-500/20'
                      : 'bg-white hover:bg-slate-50 border-slate-200'
                  }`}
                >
                  <Icon className="w-5 h-5 text-emerald-600 mb-2" />
                  <div className="text-xs font-bold text-slate-900">{t.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{t.desc}</div>
                </div>
              );
            })}
          </div>

          {/* Target Group Selector */}
          {targetType === 'groups' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="text-xs font-bold text-slate-700">Choose Contact Groups:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {groups.map((g) => {
                  const isChecked = selectedTargetIds.includes(g.id);
                  return (
                    <div
                      key={g.id}
                      onClick={() => toggleTargetId(g.id)}
                      className={`p-2.5 rounded-lg border cursor-pointer transition flex items-center justify-between ${
                        isChecked ? 'bg-white border-emerald-500 shadow-xs' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: g.color || '#10B981' }} />
                        <span className="text-xs font-bold text-slate-900">{g.name}</span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                        {g.member_count} contacts
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Target Tag Selector */}
          {targetType === 'tags' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <div className="text-xs font-bold text-slate-700">Choose Tags:</div>
              {tags.length === 0 ? (
                <div className="text-xs text-slate-500">
                  No tags found in your workspace yet. Add tags to contacts or import contacts with tags first.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {tags.map((t: any) => {
                    const isChecked = selectedTargetIds.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTargetId(t.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                          isChecked
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: isChecked ? '#FFFFFF' : t.color || '#10B981' }}
                        />
                        <span>{t.name}</span>
                        {typeof t.contact_count === 'number' && (
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                              isChecked ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {t.contact_count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Live Audience Calculation Card */}
          <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-blue-900 font-bold">Calculated Unique Audience</div>
                <div className="text-lg font-bold text-blue-800">
                  {loadingAudience ? 'Calculating...' : `${audienceCount} eligible contacts`}
                </div>
                {excludedOptedOut > 0 && (
                  <div className="text-[11px] font-semibold text-rose-700 mt-0.5">
                    {excludedOptedOut} opted-out contact{excludedOptedOut === 1 ? '' : 's'} automatically excluded
                  </div>
                )}
              </div>
            </div>

            {audienceSample.length > 0 && (
              <div className="text-[11px] text-blue-700 hidden sm:block text-right">
                <span>Sample: {audienceSample.map((s) => s.name).join(', ')}</span>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-between">
            <button
              type="button"
              onClick={() => setCurrentStep(templateVariables.length > 0 || hasMediaHeader ? 3 : 2)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (audienceCount === 0) {
                  setError('Audience size is 0. Please select an audience segment with contacts.');
                  return;
                }
                setError(null);
                setCurrentStep(5);
              }}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <span>Next: Review & Launch</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: Review & Launch Confirmation */}
      {currentStep === 5 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900">Review & Launch WhatsApp Campaign</h3>
            <p className="text-xs text-slate-500">
              Verify your template, personalized content, and recipient audience before sending.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Left Column: Summary */}
            <div className="space-y-4 text-xs">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-slate-500">Campaign Name:</span>
                  <span className="font-bold text-slate-900">{name}</span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-slate-500">Template:</span>
                  <span className="font-bold text-slate-900 font-mono">{selectedTemplate?.name}</span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-slate-500">Audience:</span>
                  <span className="font-bold text-emerald-700">{audienceCount} contacts</span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-slate-500">Schedule:</span>
                  <span className="font-bold text-purple-700">
                    {sendTiming === 'now'
                      ? 'Instant Dispatch'
                      : `Scheduled for ${
                          scheduledAt
                            ? formatDateTimeInAppTz(parseDateTimeInTimeZone(scheduledAt, APP_TIMEZONE)) + ' (Atlanta)'
                            : 'TBD'
                        }`}
                  </span>
                </div>
                {hasMediaHeader && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 gap-2">
                    <span className="text-slate-500 shrink-0">Attachment:</span>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-slate-900 truncate max-w-[160px]">
                        {mediaHeader?.file_name || mediaHeader?.url || `Default ${selectedHeaderType}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowStep5MediaEditor((prev) => !prev)}
                        className="px-2 py-0.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-md font-bold text-[10px] shrink-0 transition"
                      >
                        {showStep5MediaEditor ? 'Done' : mediaHeader ? 'Change' : 'Attach File'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {hasMediaHeader && showStep5MediaEditor && renderMediaAttachmentControls()}

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Campaign messages will be delivered using Meta Cloud API compliance. Delivery rates and read receipts will appear in real time on your dashboard.
                </span>
              </div>
            </div>

            {/* Right Column: WhatsApp Phone Chat Preview */}
            <div className="bg-slate-100 p-4 rounded-2xl border border-slate-200">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                <span>WhatsApp Message Preview</span>
              </div>

              {/* Chat bubble */}
              <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200/80 space-y-2.5 max-w-sm">
                <div className="text-[11px] font-bold text-emerald-700 flex items-center justify-between pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-1">
                    <span>Official WhatsApp Business</span>
                    <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.2 rounded-full">Verified</span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">{selectedTemplate?.name}</span>
                </div>

                {/* Media or Text Header Preview */}
                {selectedTemplate?.header && (
                  <div className="rounded-xl overflow-hidden bg-slate-50 border border-slate-200 p-2 text-center">
                    {selectedTemplate.header.type === 'IMAGE' ? (
                      activeMediaPreviewUrl ? (
                        <div className="rounded-lg overflow-hidden">
                          <img
                            src={activeMediaPreviewUrl}
                            alt={mediaHeader?.file_name || 'Campaign image'}
                            className="w-full max-h-48 object-cover rounded-lg"
                          />
                        </div>
                      ) : (
                        <div className="py-5 bg-gradient-to-br from-blue-50 to-indigo-100 rounded-lg flex flex-col items-center justify-center text-blue-700">
                          <span className="text-2xl">📷</span>
                          <span className="text-[11px] font-bold mt-1">Image Attachment Header</span>
                          <button
                            type="button"
                            onClick={() => setShowStep5MediaEditor(true)}
                            className="mt-2 px-3 py-1 bg-white/90 hover:bg-white text-blue-700 border border-blue-200 rounded-lg text-[10px] font-bold shadow-xs transition"
                          >
                            + Upload Image / URL
                          </button>
                        </div>
                      )
                    ) : selectedTemplate.header.type === 'VIDEO' ? (
                      activeMediaPreviewUrl ? (
                        <video
                          src={activeMediaPreviewUrl}
                          controls
                          className="w-full max-h-48 rounded-lg bg-black"
                        />
                      ) : (
                        <div className="py-5 bg-gradient-to-br from-purple-50 to-pink-100 rounded-lg flex flex-col items-center justify-center text-purple-700">
                          <span className="text-2xl">🎥</span>
                          <span className="text-[11px] font-bold mt-1">Video Attachment Header</span>
                          <button
                            type="button"
                            onClick={() => setShowStep5MediaEditor(true)}
                            className="mt-2 px-3 py-1 bg-white/90 hover:bg-white text-purple-700 border border-purple-200 rounded-lg text-[10px] font-bold shadow-xs transition"
                          >
                            + Upload Video / URL
                          </button>
                        </div>
                      )
                    ) : selectedTemplate.header.type === 'DOCUMENT' ? (
                      mediaHeader ? (
                        <div className="py-2.5 px-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between gap-2 text-amber-900">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-5 h-5 text-amber-700 shrink-0" />
                            <div className="text-left min-w-0">
                              <div className="text-xs font-bold truncate">
                                {mediaHeader.file_name || 'Document.pdf'}
                              </div>
                              {mediaHeader.file_size ? (
                                <div className="text-[10px] text-amber-700">
                                  {(mediaHeader.file_size / 1024).toFixed(1)} KB
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="py-3 px-3 bg-gradient-to-br from-amber-50 to-orange-100 rounded-lg flex flex-col items-center justify-center gap-1.5 text-amber-800">
                          <div className="flex items-center gap-1.5">
                            <span className="text-lg">📄</span>
                            <span className="text-xs font-bold">Document Attachment (PDF)</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowStep5MediaEditor(true)}
                            className="px-3 py-1 bg-white/90 hover:bg-white text-amber-800 border border-amber-200 rounded-lg text-[10px] font-bold shadow-xs transition"
                          >
                            + Upload PDF / Document
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="font-bold text-xs text-slate-900 text-left px-1">
                        {selectedTemplate.header.text}
                      </div>
                    )}
                  </div>
                )}

                <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {renderSamplePreviewText()}
                </p>

                {selectedTemplate?.footer && (
                  <p className="text-[10px] text-slate-400 italic">
                    {selectedTemplate.footer}
                  </p>
                )}

                {/* Quick Reply / CTA Buttons */}
                {selectedTemplate?.buttons && selectedTemplate.buttons.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    {selectedTemplate.buttons.map((btn: any, idx: number) => (
                      <div
                        key={idx}
                        className="w-full py-1.5 text-center text-xs font-semibold text-emerald-600 bg-emerald-50/70 border border-emerald-100 rounded-lg"
                      >
                        {btn.text}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 pt-1">
                  <span>10:30 AM</span>
                  <span className="text-emerald-600 font-bold">✓✓</span>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-between">
            <button
              type="button"
              onClick={() => setCurrentStep(4)}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition flex items-center gap-1"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={handleLaunch}
              disabled={isSubmitting}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-md disabled:opacity-50"
            >
              {sendTiming === 'later' ? <Clock className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              <span>
                {isSubmitting
                  ? sendTiming === 'later'
                    ? 'Scheduling Campaign...'
                    : 'Launching Campaign...'
                  : sendTiming === 'later'
                  ? 'Schedule Campaign'
                  : 'Launch Campaign Now'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
