'use client';

import React, { useState, useEffect, useRef } from 'react';
import { api } from '@/lib/apiClient';
import { WhatsAppTemplate } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser, isScopedDepartmentUser } from '@/lib/department';
import ModalPortal from '@/components/ui/ModalPortal';
import { META_MEDIA_GUIDELINES, MetaMediaType } from '@/lib/metaMediaGuidelines';
import {
  resolveCaughtWhatsAppError,
  type ResolvedWhatsAppError,
} from '@/lib/whatsappErrors';
import {
  buildTemplateButtonSendComponents,
  extractDynamicButtonSlots,
  extractHeaderTextVariables,
  extractOrderedTemplateVars,
  normalizeDynamicUrlParam,
} from '@/lib/templateParams';
import {
  X,
  Send,
  FileCode,
  CheckCircle2,
  AlertCircle,
  Eye,
  Info,
  Upload,
  Link2,
  Paperclip,
  Image as ImageIcon,
  Video,
  FileText,
  ShieldCheck,
} from 'lucide-react';

export interface TemplateMediaHeaderSelection {
  type: MetaMediaType;
  source: 'upload' | 'url' | 'sample';
  file_path?: string;
  url?: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSend: (
    text: string,
    templateData?: {
      templateName: string;
      templateLanguage: string;
      components?: any[];
      mediaHeader?: TemplateMediaHeaderSelection | null;
    }
  ) => Promise<void>;
  contactName?: string;
  contactPhone?: string;
}

export default function SendTemplateModal({
  isOpen,
  onClose,
  onSend,
  contactName = 'Customer',
  contactPhone,
}: Props) {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const isAdmin = isAdminUser(user);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [headerTextVars, setHeaderTextVars] = useState<Record<string, string>>({});
  const [buttonParams, setButtonParams] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sendErrorInfo, setSendErrorInfo] = useState<ResolvedWhatsAppError | null>(null);

  // Header media state (IMAGE / VIDEO / DOCUMENT)
  const [mediaHeader, setMediaHeader] = useState<TemplateMediaHeaderSelection | null>(null);
  const [mediaInputMode, setMediaInputMode] = useState<'upload' | 'url'>('upload');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [showGuidelines, setShowGuidelines] = useState(false);
  const mediaFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setSendErrorInfo(null);
      loadTemplates();
    }
  }, [isOpen]);

  const loadTemplates = async () => {
    setLoading(true);
    setError(null);
    setSendErrorInfo(null);
    try {
      const res = await api.get('/templates');
      const list: WhatsAppTemplate[] = Array.isArray(res) ? res : res.data || [];
      const usable = list.filter((t) => t.status === 'approved' || t.status === 'submitted');

      usable.sort((a, b) => {
        if (a.name.toLowerCase() === 'hello_world') return 1;
        if (b.name.toLowerCase() === 'hello_world') return -1;
        if (a.status === 'approved' && b.status !== 'approved') return -1;
        if (b.status === 'approved' && a.status !== 'approved') return 1;
        return 0;
      });

      setTemplates(usable);
      if (usable.length > 0) {
        selectTemplate(usable[0]);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load templates');
    } finally {
      setLoading(false);
    }
  };

  const selectTemplate = (tpl: WhatsAppTemplate) => {
    setSelectedTemplate(tpl);
    setError(null);
    setSendErrorInfo(null);
    setMediaHeader(null);
    setMediaError(null);
    setMediaWarning(null);
    setMediaNotice(null);
    setMediaInputMode('upload');

    const uniqueBodyKeys = extractOrderedTemplateVars(tpl.body || '');
    const vars: Record<string, string> = {};
    uniqueBodyKeys.forEach((num, idx) => {
      vars[num] = idx === 0 ? contactName : '';
    });
    setVariables(vars);

    const hdrKeys = extractHeaderTextVariables(tpl.header);
    const hdrVars: Record<string, string> = {};
    hdrKeys.forEach((num, idx) => {
      hdrVars[num] =
        (idx === 0
          ? tpl.header?.sample_value || tpl.header?.example?.header_text?.[0]
          : undefined) || '';
    });
    setHeaderTextVars(hdrVars);

    const btnSlots = extractDynamicButtonSlots(tpl.buttons);
    const initBtnParams: Record<string, string> = {};
    btnSlots.forEach((slot) => {
      initBtnParams[String(slot.index)] = slot.defaultValue || '';
    });
    setButtonParams(initBtnParams);
  };

  if (!isOpen) return null;

  const isHelloWorld = selectedTemplate?.name.toLowerCase() === 'hello_world';
  const headerObj: any = selectedTemplate?.header || null;
  const headerTypeUpper = String(headerObj?.type || '').toUpperCase();
  const hasMediaHeader = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerTypeUpper);
  const selectedHeaderType = hasMediaHeader ? (headerTypeUpper as MetaMediaType) : null;
  const guideline = selectedHeaderType ? META_MEDIA_GUIDELINES[selectedHeaderType] : null;
  const activeMediaPreviewUrl = mediaHeader?.file_path || mediaHeader?.url || '';
  const headerTextKeys = extractHeaderTextVariables(headerObj);
  const dynamicButtonSlots = extractDynamicButtonSlots(selectedTemplate?.buttons);

  const handleMediaFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedHeaderType) return;

    setUploadingMedia(true);
    setMediaError(null);
    setMediaWarning(null);
    setMediaNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('expected_type', selectedHeaderType);
      const res = await api.postFormData('/inbox/upload-media', formData);

      if (res.warning) setMediaWarning(res.warning);
      if (res.notice) setMediaNotice(res.notice);

      setMediaHeader({
        type: selectedHeaderType,
        source: 'upload',
        file_path: res.file_path,
        file_name: res.file_name,
        mime_type: res.file_type,
        file_size: res.file_size,
      });
    } catch (err: any) {
      setMediaError(err.message || 'Failed to upload media attachment');
    } finally {
      setUploadingMedia(false);
      if (mediaFileInputRef.current) {
        mediaFileInputRef.current.value = '';
      }
    }
  };

  const handleUseSampleMedia = () => {
    if (!selectedHeaderType || !guideline) return;
    setMediaError(null);
    setMediaWarning(null);
    setMediaNotice(`Sample ${selectedHeaderType.toLowerCase()} meets Meta WhatsApp Cloud API guidelines.`);
    setMediaHeader({
      type: selectedHeaderType,
      source: 'sample',
      file_path: guideline.samplePath,
      file_name: guideline.sampleFileName,
      mime_type: guideline.sampleMimeType,
    });
  };

  const renderFinalText = () => {
    if (!selectedTemplate) return '';
    let text = selectedTemplate.body || '';
    Object.keys(variables).forEach((k) => {
      text = text.replace(new RegExp(`\\{\\{${k}\\}\\}`, 'g'), variables[k] || `{{${k}}}`);
    });
    return text;
  };

  const handleSend = async () => {
    if (!selectedTemplate) return;
    const final = renderFinalText();
    if (!final) return;

    if (isHelloWorld) {
      setError(
        "Meta restriction (#131058): The 'hello_world' sample template can only be sent from Meta's public sandbox test numbers. Because your account uses a registered phone number, please select one of your approved business templates."
      );
      return;
    }

    for (const k of headerTextKeys) {
      if (!headerTextVars[k]?.trim()) {
        setError(`Please enter a value for header variable {{${k}}}.`);
        return;
      }
    }

    for (const slot of dynamicButtonSlots) {
      const val = (buttonParams[String(slot.index)] ?? slot.defaultValue ?? '').trim();
      if (!val) {
        setError(
          slot.subType === 'url'
            ? `Please provide a dynamic URL parameter for button "${slot.label}".`
            : `Please provide a coupon code for button "${slot.label}".`
        );
        return;
      }
    }

    setSending(true);
    setError(null);
    setSendErrorInfo(null);
    try {
      const components: any[] = [];
      const varKeys = Object.keys(variables).sort((a, b) => Number(a) - Number(b));

      if (!selectedHeaderType && headerTextKeys.length > 0) {
        components.push({
          type: 'header',
          parameters: headerTextKeys
            .sort((a, b) => Number(a) - Number(b))
            .map((k) => ({
              type: 'text',
              text: headerTextVars[k].trim(),
            })),
        });
      }

      if (varKeys.length > 0) {
        components.push({
          type: 'body',
          parameters: varKeys.map((k) => ({
            type: 'text',
            text: variables[k] || (k === '1' ? contactName : `Value ${k}`),
          })),
        });
      }

      components.push(
        ...buildTemplateButtonSendComponents(selectedTemplate.buttons, buttonParams)
      );

      let resolvedMediaHeader: TemplateMediaHeaderSelection | null = null;
      if (selectedHeaderType) {
        if (mediaHeader) {
          resolvedMediaHeader = mediaHeader;
        } else {
          const exampleHandle = headerObj?.example?.header_handle?.[0];
          if (exampleHandle && !String(exampleHandle).includes('scontent.whatsapp.net')) {
            resolvedMediaHeader = {
              type: selectedHeaderType,
              source: 'url',
              url: exampleHandle,
              file_name: guideline?.sampleFileName,
            };
          } else if (guideline) {
            resolvedMediaHeader = {
              type: selectedHeaderType,
              source: 'sample',
              file_path: guideline.samplePath,
              file_name: guideline.sampleFileName,
              mime_type: guideline.sampleMimeType,
            };
          }
        }
      }

      await onSend(final, {
        templateName: selectedTemplate.name,
        templateLanguage: selectedTemplate.language || 'en_US',
        components: components.length > 0 ? components : undefined,
        mediaHeader: resolvedMediaHeader,
      });
      onClose();
    } catch (err: unknown) {
      const caught = resolveCaughtWhatsAppError(err, 'Failed to send template message');
      setSendErrorInfo(caught.isWhatsAppError ? caught.resolved : null);
      setError(caught.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <ModalPortal onBackdropClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]">
        <input
          ref={mediaFileInputRef}
          type="file"
          accept={guideline?.acceptAttr || '*'}
          onChange={handleMediaFileUpload}
          className="hidden"
        />

        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
              <FileCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Send WhatsApp Template</h3>
              <p className="text-[11px] text-slate-500">
                Required to initiate conversations or re-open closed 24-hour customer windows
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {sendErrorInfo ? (
          <div className="mx-4 mt-3 p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-start justify-between gap-2.5 shadow-2xs shrink-0">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-bold text-rose-900">
                  <span>{sendErrorInfo.title}</span>
                  {sendErrorInfo.isNonWhatsApp && contactPhone && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-rose-200 font-mono text-[10px] font-semibold text-rose-700">
                      {contactPhone}
                    </span>
                  )}
                  {isAdmin && sendErrorInfo.code && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-200 font-mono text-[10px] text-rose-700">
                      #{sendErrorInfo.code}
                      {sendErrorInfo.subcode ? `:${sendErrorInfo.subcode}` : ''}
                    </span>
                  )}
                </div>
                <p className="text-rose-700 leading-relaxed font-medium">
                  {sendErrorInfo.explanation}
                </p>
                {sendErrorInfo.action && (
                  <p className="text-[11px] text-rose-700/90 leading-relaxed">
                    <strong>What you can do:</strong> {sendErrorInfo.action}
                  </p>
                )}
                {isAdmin && sendErrorInfo.adminAction && (
                  <p className="text-[11px] text-amber-800 bg-amber-50/90 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                    <strong>Admin note:</strong> {sendErrorInfo.adminAction}
                  </p>
                )}
                {isAdmin && (sendErrorInfo.rawDetails || sendErrorInfo.rawMessage) && (
                  <p className="text-[10px] font-mono text-rose-600/80 break-words">
                    Meta details: {sendErrorInfo.rawDetails || sendErrorInfo.rawMessage}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSendErrorInfo(null);
                setError(null);
              }}
              className="p-0.5 rounded text-rose-400 hover:text-rose-700 shrink-0"
              aria-label="Dismiss template error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          error && (
            <div className="mx-4 mt-3 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-start gap-2 font-medium shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )
        )}

        {/* Content */}
        {loading ? (
          <div className="py-16 text-center text-xs text-slate-400">Loading approved templates...</div>
        ) : templates.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <FileCode className="w-10 h-10 text-slate-300 mx-auto" />
            <h4 className="text-sm font-bold text-slate-700">No Approved Templates Found</h4>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {isScoped
                ? 'You can only use approved or submitted templates created by you. Create a template in Templates Manager first.'
                : 'You need at least one approved WhatsApp template to re-engage customers outside the 24h window.'}
            </p>
            <a
              href={isScoped ? '/templates/new' : '/templates'}
              className="inline-block px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-sm hover:bg-emerald-500"
            >
              {isScoped ? 'Create Your Template' : 'Go to Templates Manager'}
            </a>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
            {/* Left Column: Template Selection, Header Media Upload & Variable Inputs */}
            <div className="p-4 border-b md:border-b-0 md:border-r border-slate-100 md:overflow-y-auto md:min-h-0 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select WhatsApp Template
                </label>
                <select
                  value={selectedTemplate?.id || ''}
                  onChange={(e) => {
                    const found = templates.find((t) => t.id === Number(e.target.value));
                    if (found) selectTemplate(found);
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-500"
                >
                  {templates.map((tpl) => {
                    const isTplApproved = tpl.status === 'approved';
                    const format = tpl.header?.type || 'TEXT';
                    return (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({format}) • {isTplApproved ? 'Approved' : 'In Review'}
                      </option>
                    );
                  })}
                </select>
              </div>

              {isHelloWorld && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] rounded-xl flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Meta restriction:</strong> &apos;hello_world&apos; is a sandbox template only allowed on public test numbers. Please select an approved custom template.
                  </span>
                </div>
              )}

              {/* Header Media Upload Controls (IMAGE / VIDEO / DOCUMENT) */}
              {hasMediaHeader && selectedHeaderType && guideline && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                        {selectedHeaderType === 'IMAGE' ? (
                          <ImageIcon className="w-4 h-4" />
                        ) : selectedHeaderType === 'VIDEO' ? (
                          <Video className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">
                          {selectedHeaderType === 'IMAGE'
                            ? 'Image Header Upload'
                            : selectedHeaderType === 'VIDEO'
                              ? 'Video Header Upload'
                              : 'Document / PDF Upload'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {guideline.acceptedFormats} · {guideline.maxSizeLabel}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setMediaInputMode('upload')}
                        className={`px-2 py-1 rounded-md transition flex items-center gap-1 ${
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
                        className={`px-2 py-1 rounded-md transition flex items-center gap-1 ${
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
                    <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-semibold">
                      {mediaError}
                    </div>
                  )}

                  {mediaWarning && (
                    <div className="p-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg text-[11px] leading-relaxed">
                      <strong>Compatibility Warning:</strong> {mediaWarning}
                    </div>
                  )}

                  {mediaNotice && (
                    <div className="p-2 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-[11px] leading-relaxed flex items-start gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>WhatsApp Ready:</strong> {mediaNotice}
                      </span>
                    </div>
                  )}

                  {mediaInputMode === 'upload' ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={uploadingMedia}
                        onClick={() => mediaFileInputRef.current?.click()}
                        className="px-3 py-1.5 bg-white hover:bg-emerald-50 border border-dashed border-emerald-400 text-emerald-700 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>
                          {uploadingMedia
                            ? selectedHeaderType === 'VIDEO'
                              ? 'Uploading & Optimizing Video...'
                              : 'Uploading...'
                            : mediaHeader
                              ? `Replace ${selectedHeaderType.toLowerCase()}`
                              : `Choose ${
                                  selectedHeaderType === 'IMAGE'
                                    ? 'Image (JPG/PNG)'
                                    : selectedHeaderType === 'VIDEO'
                                      ? 'Video (MP4/MOV)'
                                      : 'Document (PDF/DOC)'
                                }`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleUseSampleMedia}
                        className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 rounded-xl text-[11px] font-semibold transition"
                      >
                        Use Sample{' '}
                        {selectedHeaderType === 'IMAGE'
                          ? 'Image'
                          : selectedHeaderType === 'VIDEO'
                            ? 'Video'
                            : 'PDF'}
                      </button>

                      {selectedHeaderType === 'VIDEO' && (
                        <a
                          href="/samples/sample_walkthrough.mp4"
                          download="sample_walkthrough.mp4"
                          className="text-emerald-700 hover:underline text-[10px] font-semibold"
                        >
                          Download Sample MP4
                        </a>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <input
                        type="url"
                        value={mediaHeader?.source === 'url' ? mediaHeader.url || '' : ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMediaError(null);
                          setMediaWarning(null);
                          setMediaNotice(null);
                          if (!val.trim()) {
                            setMediaHeader(null);
                          } else {
                            setMediaHeader({
                              type: selectedHeaderType,
                              source: 'url',
                              url: val.trim(),
                              file_name:
                                mediaHeader?.file_name ||
                                val.trim().split('/').pop()?.split('?')[0] ||
                                (selectedHeaderType === 'DOCUMENT' ? 'Document.pdf' : 'media'),
                            });
                          }
                        }}
                        placeholder={`https://example.com/${
                          selectedHeaderType === 'IMAGE'
                            ? 'banner.jpg'
                            : selectedHeaderType === 'VIDEO'
                              ? 'promo.mp4'
                              : 'statement.pdf'
                        }`}
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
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
                          placeholder="Document filename (e.g. Account_Statement.pdf)"
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:border-emerald-500"
                        />
                      )}
                    </div>
                  )}

                  {/* Selected Header Attachment Chip */}
                  {mediaHeader && (
                    <div className="p-2 bg-white border border-emerald-200 rounded-xl flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {selectedHeaderType === 'IMAGE' && activeMediaPreviewUrl ? (
                          <img
                            src={activeMediaPreviewUrl}
                            alt={mediaHeader.file_name || 'Header image'}
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                            {selectedHeaderType === 'VIDEO' ? (
                              <Video className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-900 truncate">
                            {mediaHeader.file_name || mediaHeader.url}
                          </div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1">
                            <span className="uppercase font-semibold text-emerald-700">
                              {mediaHeader.source}
                            </span>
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
                        className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Meta Guidelines Accordion */}
                  <div className="pt-1 border-t border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => setShowGuidelines((prev) => !prev)}
                      className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
                    >
                      <Info className="w-3.5 h-3.5" />
                      <span>
                        {showGuidelines ? 'Hide Meta Media Guidelines' : 'View Meta Media Guidelines'}
                      </span>
                    </button>
                    {showGuidelines && (
                      <ul className="mt-1.5 space-y-1 text-[10px] text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200 list-disc pl-4">
                        {guideline.rules.map((rule, idx) => (
                          <li key={idx}>{rule}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              {/* Dynamic Header / Body / Button Variables Inputs */}
              {(headerTextKeys.length > 0 ||
                Object.keys(variables).length > 0 ||
                dynamicButtonSlots.length > 0) && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Template Parameters
                  </div>

                  {headerTextKeys.map((key) => (
                    <div key={`hdr-${key}`}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Header Variable {`{{${key}}}`}
                      </label>
                      <input
                        type="text"
                        value={headerTextVars[key] || ''}
                        onChange={(e) =>
                          setHeaderTextVars((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        placeholder={`Value for header {{${key}}}`}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  ))}

                  {Object.keys(variables).map((key) => (
                    <div key={key}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Body Variable {`{{${key}}}`}
                      </label>
                      <input
                        type="text"
                        value={variables[key]}
                        onChange={(e) =>
                          setVariables((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        placeholder={`Value for {{${key}}}`}
                        className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  ))}

                  {dynamicButtonSlots.map((slot) => {
                    const currentVal = buttonParams[String(slot.index)] ?? '';
                    const normalizedSuffix =
                      slot.subType === 'url'
                        ? normalizeDynamicUrlParam(currentVal, slot.urlTemplate)
                        : currentVal;
                    const resolvedUrlPreview =
                      slot.urlTemplate?.replace(/\{\{\d+\}\}/g, normalizedSuffix || '{{1}}') || '';

                    return (
                      <div
                        key={`btn-slot-${slot.index}`}
                        className="p-2.5 bg-emerald-50/50 border border-emerald-200 rounded-xl space-y-1.5"
                      >
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {slot.subType === 'url'
                            ? `Button "${slot.label}" Dynamic URL Parameter *`
                            : `Button "${slot.label}" Offer Code *`}
                        </label>
                        <input
                          type="text"
                          value={currentVal}
                          onChange={(e) =>
                            setButtonParams((prev) => ({
                              ...prev,
                              [String(slot.index)]: e.target.value,
                            }))
                          }
                          placeholder={
                            slot.defaultValue ||
                            (slot.subType === 'url' ? 'e.g. ORD-9841' : 'e.g. SAVE20')
                          }
                          className="w-full px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-xs font-mono focus:outline-none focus:border-emerald-500"
                        />
                        {slot.subType === 'url' && resolvedUrlPreview && (
                          <div className="text-[10px] text-slate-500 truncate font-mono">
                            Target URL: {resolvedUrlPreview}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedTemplate && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase">Template Info</div>
                  <div className="flex justify-between text-slate-600">
                    <span>Category:</span>
                    <strong className="capitalize">{selectedTemplate.category}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Header Format:</span>
                    <strong className="uppercase">{selectedTemplate.header?.type || 'TEXT'}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Meta Status:</span>
                    <strong className="capitalize text-emerald-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      {selectedTemplate.status}
                    </strong>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Live WhatsApp Bubble Preview */}
            <div className="p-4 bg-slate-100/70 flex flex-col justify-between md:overflow-y-auto md:min-h-0">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-3">
                  <Eye className="w-3.5 h-3.5 text-emerald-600" />
                  <span>WhatsApp Message Preview</span>
                </div>

                <div className="bg-white rounded-2xl rounded-bl-none p-3.5 shadow-sm border border-slate-200 text-xs space-y-2.5">
                  <div className="text-[11px] font-bold text-emerald-700 flex items-center justify-between pb-1 border-b border-slate-100">
                    <span>Official WhatsApp Business</span>
                    <span className="text-[9px] font-mono text-slate-400">{selectedTemplate?.name}</span>
                  </div>

                  {/* Header preview (live IMAGE / VIDEO / DOCUMENT / TEXT) */}
                  {selectedTemplate?.header && (
                    <div className="rounded-lg overflow-hidden bg-slate-50 border border-slate-200 p-2 text-center">
                      {selectedTemplate.header.type === 'IMAGE' ? (
                        activeMediaPreviewUrl ? (
                          <img
                            src={activeMediaPreviewUrl}
                            alt={mediaHeader?.file_name || 'Header image'}
                            className="w-full max-h-44 object-cover rounded-lg"
                          />
                        ) : (
                          <div className="py-4 bg-blue-50 text-blue-700 rounded flex flex-col items-center justify-center gap-1.5">
                            <span className="text-xs font-bold">Image Header</span>
                            <button
                              type="button"
                              onClick={() => mediaFileInputRef.current?.click()}
                              className="px-2.5 py-1 bg-white border border-blue-200 rounded-lg text-[10px] font-bold hover:bg-blue-100/50 transition"
                            >
                              + Upload Image
                            </button>
                          </div>
                        )
                      ) : selectedTemplate.header.type === 'VIDEO' ? (
                        activeMediaPreviewUrl ? (
                          <video
                            src={activeMediaPreviewUrl}
                            controls
                            className="w-full max-h-44 rounded-lg bg-black"
                          />
                        ) : (
                          <div className="py-4 bg-purple-50 text-purple-700 rounded flex flex-col items-center justify-center gap-1.5">
                            <span className="text-xs font-bold">Video Header</span>
                            <button
                              type="button"
                              onClick={() => mediaFileInputRef.current?.click()}
                              className="px-2.5 py-1 bg-white border border-purple-200 rounded-lg text-[10px] font-bold hover:bg-purple-100/50 transition"
                            >
                              + Upload Video (MP4/MOV)
                            </button>
                          </div>
                        )
                      ) : selectedTemplate.header.type === 'DOCUMENT' ? (
                        mediaHeader ? (
                          <div className="py-2 px-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2 text-amber-900 text-left">
                            <FileText className="w-4 h-4 text-amber-700 shrink-0" />
                            <div className="min-w-0">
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
                        ) : (
                          <div className="py-3 bg-amber-50 text-amber-800 rounded flex flex-col items-center justify-center gap-1.5">
                            <span className="text-xs font-bold">Document Header (PDF)</span>
                            <button
                              type="button"
                              onClick={() => mediaFileInputRef.current?.click()}
                              className="px-2.5 py-1 bg-white border border-amber-200 rounded-lg text-[10px] font-bold hover:bg-amber-100/50 transition"
                            >
                              + Upload PDF / Document
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="font-extrabold text-slate-900 text-left">
                          {headerTextKeys.reduce(
                            (acc, k) =>
                              acc.replace(
                                new RegExp(`\\{\\{${k}\\}\\}`, 'g'),
                                headerTextVars[k] || `{{${k}}}`
                              ),
                            selectedTemplate.header.text || ''
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <p className="whitespace-pre-wrap text-slate-800 leading-relaxed font-sans">
                    {renderFinalText()}
                  </p>

                  {selectedTemplate?.footer && (
                    <p className="text-[10px] text-slate-400 border-t border-slate-100 pt-1 italic">
                      {selectedTemplate.footer}
                    </p>
                  )}

                  {selectedTemplate?.buttons && selectedTemplate.buttons.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      {selectedTemplate.buttons.map((btn, i) => (
                        <div
                          key={i}
                          className="w-full py-1 text-center font-bold text-[11px] text-emerald-600 bg-emerald-50 rounded-lg border border-emerald-100"
                        >
                          {btn.text}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-1 text-[10px] text-slate-400 pt-1">
                    <span>Now</span>
                    <span className="text-emerald-600 font-bold">✓✓</span>
                  </div>
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={sending || uploadingMedia || !selectedTemplate || isHelloWorld}
                  onClick={handleSend}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-emerald-600/20 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Sending...' : 'Send to Customer'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalPortal>
  );
}
