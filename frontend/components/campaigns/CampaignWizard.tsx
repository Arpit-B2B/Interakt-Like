'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api } from '@/lib/apiClient';
import { ContactGroup, Tag, WhatsAppTemplate } from '@/lib/types';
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
} from 'lucide-react';
import Link from 'next/link';

export default function CampaignWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Wizard Steps: 1: Details -> 2: Template -> 3: Map Variables -> 4: Audience -> 5: Review
  const [currentStep, setCurrentStep] = useState(1);

  // Form State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sendTiming, setSendTiming] = useState<'now' | 'later'>('now');
  const [scheduledAt, setScheduledAt] = useState('');

  // Templates
  const [templates, setTemplates] = useState<any[]>([]);
  const [templateFilter, setTemplateFilter] = useState<'all' | 'approved' | 'submitted'>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<any | null>(null);
  const [templateVariables, setTemplateVariables] = useState<string[]>([]);
  const [variableMappings, setVariableMappings] = useState<Record<string, string>>({});

  // Audience
  const [targetType, setTargetType] = useState<'all' | 'groups' | 'tags' | 'contacts'>('all');
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTargetIds, setSelectedTargetIds] = useState<number[]>([]);
  const [audienceCount, setAudienceCount] = useState<number>(0);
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
    // Extract variables e.g. {{1}}, {{2}} from body
    const bodyText = template.body || '';
    const matches = Array.from(bodyText.matchAll(/\{\{(\d+)\}\}/g)).map((m: any) => m[1]);
    const uniqueVars = Array.from(new Set(matches)).sort((a: any, b: any) => Number(a) - Number(b));
    setTemplateVariables(uniqueVars as string[]);

    // Initialize mappings: {{1}} defaults to {{contact.name}}
    const initialMap: Record<string, string> = {};
    for (const v of uniqueVars as string[]) {
      if (v === '1') {
        initialMap[v] = '{{contact.name}}';
      } else {
        initialMap[v] = '';
      }
    }
    setVariableMappings(initialMap);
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

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await api.post('/campaigns', {
        name: name.trim(),
        description: description.trim(),
        template_id: selectedTemplate.id,
        template_params: variableMappings,
        target_type: targetType,
        target_ids: selectedTargetIds,
        send_now: sendTiming === 'now',
        scheduled_at: sendTiming === 'later' && scheduledAt ? scheduledAt : null,
      });

      router.push(`/campaigns/${res.campaign_id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create campaign');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Wizard Step Progress Tracker */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
        {[
          { step: 1, title: 'Details' },
          { step: 2, title: 'Template' },
          { step: 3, title: 'Variables' },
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
                    Select Date & Time
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduledAt}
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
            <div className="flex items-center gap-1.5 self-start sm:self-auto">
              {[
                { id: 'all', label: `All (${templates.length})` },
                { id: 'approved', label: `Approved (${templates.filter((t: any) => t.status === 'approved').length})` },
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
                        <span>Meta ID: {tpl.meta_template_id || 'Not synced'}</span>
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
                setCurrentStep(templateVariables.length > 0 ? 3 : 4);
              }}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <span>{templateVariables.length > 0 ? 'Next: Map Variables' : 'Next: Audience'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Map Variables */}
      {currentStep === 3 && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">Map Personalization Variables</h3>
            <p className="text-xs text-slate-500">
              Customize dynamic placeholders in your template with contact attributes or fixed promo text.
            </p>
          </div>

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
              <div className="flex flex-wrap gap-2">
                {tags.map((t) => {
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
                      <TagIcon className="w-3 h-3" />
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>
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
                  {loadingAudience ? 'Calculating...' : `${audienceCount} verified contacts`}
                </div>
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
              onClick={() => setCurrentStep(templateVariables.length > 0 ? 3 : 2)}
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
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Schedule:</span>
                  <span className="font-bold text-purple-700 capitalize">
                    {sendTiming === 'now' ? 'Instant Dispatch' : `Scheduled for ${scheduledAt}`}
                  </span>
                </div>
              </div>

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
                      <div className="py-5 bg-gradient-to-br from-blue-50 to-indigo-100 rounded-lg flex flex-col items-center justify-center text-blue-700">
                        <span className="text-2xl">📷</span>
                        <span className="text-[11px] font-bold mt-1">Image Attachment Header</span>
                      </div>
                    ) : selectedTemplate.header.type === 'VIDEO' ? (
                      <div className="py-5 bg-gradient-to-br from-purple-50 to-pink-100 rounded-lg flex flex-col items-center justify-center text-purple-700">
                        <span className="text-2xl">🎥</span>
                        <span className="text-[11px] font-bold mt-1">Video Attachment Header</span>
                      </div>
                    ) : selectedTemplate.header.type === 'DOCUMENT' ? (
                      <div className="py-3 px-3 bg-gradient-to-br from-amber-50 to-orange-100 rounded-lg flex items-center justify-center gap-2 text-amber-800">
                        <span className="text-lg">📄</span>
                        <span className="text-xs font-bold">Document Attachment (PDF)</span>
                      </div>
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
              <Send className="w-4 h-4" />
              <span>{isSubmitting ? 'Launching Campaign...' : 'Launch Campaign Now'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
