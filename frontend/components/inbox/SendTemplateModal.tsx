'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { WhatsAppTemplate } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser } from '@/lib/department';
import { X, Send, FileCode, CheckCircle2, AlertCircle, Eye, Info } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSend: (
    text: string,
    templateData?: {
      templateName: string;
      templateLanguage: string;
      components?: any[];
    }
  ) => Promise<void>;
  contactName?: string;
}

export default function SendTemplateModal({ isOpen, onClose, onSend, contactName = 'Customer' }: Props) {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<WhatsAppTemplate | null>(null);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadTemplates();
    }
  }, [isOpen]);

  const loadTemplates = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/templates');
      const list: WhatsAppTemplate[] = Array.isArray(res) ? res : res.data || [];
      // Show approved or submitted templates
      const usable = list.filter((t) => t.status === 'approved' || t.status === 'submitted');

      // Sort so custom approved business templates appear first, hello_world last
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

    // Find variables {{1}}, {{2}}
    const matches = (tpl.body || '').match(/\{\{(\d+)\}\}/g) || [];
    const vars: Record<string, string> = {};
    matches.forEach((m, idx) => {
      const num = m.replace(/[\{\}]/g, '');
      vars[num] = idx === 0 ? contactName : '';
    });
    setVariables(vars);
  };

  if (!isOpen) return null;

  const isHelloWorld = selectedTemplate?.name.toLowerCase() === 'hello_world';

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

    // Meta restriction check
    if (isHelloWorld) {
      setError(
        "Meta restriction (#131058): The 'hello_world' sample template can only be sent from Meta's public sandbox test numbers. Because your account uses a registered phone number, please select one of your approved business templates (e.g. order_status_update, product_showcase_img, etc.)."
      );
      return;
    }

    setSending(true);
    setError(null);
    try {
      // Build Meta components array for API call
      const components: any[] = [];
      const varKeys = Object.keys(variables).sort((a, b) => Number(a) - Number(b));

      if (varKeys.length > 0) {
        components.push({
          type: 'body',
          parameters: varKeys.map((k) => ({
            type: 'text',
            text: variables[k] || (k === '1' ? contactName : `Value ${k}`),
          })),
        });
      }

      // If template has a media header (IMAGE, VIDEO, DOCUMENT)
      const headerObj: any = selectedTemplate.header;
      if (headerObj && headerObj.type && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(headerObj.type)) {
        let mediaLink = headerObj.example?.header_handle?.[0];
        // Replace temporary expired Facebook CDN link with permanent public sample link
        if (!mediaLink || mediaLink.includes('scontent.whatsapp.net')) {
          const tunnelBase = 'https://scuttle-surfboard-sixteen.ngrok-free.dev';
          if (headerObj.type === 'DOCUMENT') {
            mediaLink = `${tunnelBase}/samples/sample_invoice.pdf`;
          } else if (headerObj.type === 'IMAGE') {
            mediaLink = `${tunnelBase}/samples/sample_showcase.jpg`;
          } else if (headerObj.type === 'VIDEO') {
            mediaLink = `${tunnelBase}/samples/sample_walkthrough.mp4`;
          }
        }

        if (mediaLink) {
          const pType = String(headerObj.type).toLowerCase();
          components.push({
            type: 'header',
            parameters: [
              {
                type: pType,
                [pType]: { link: mediaLink },
              },
            ],
          });
        }
      }

      await onSend(final, {
        templateName: selectedTemplate.name,
        templateLanguage: selectedTemplate.language || 'en_US',
        components: components.length > 0 ? components : undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to send template message');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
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

        {error && (
          <div className="m-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-start gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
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
          <div className="grid grid-cols-1 md:grid-cols-2 flex-1 overflow-hidden">
            {/* Left Column: Template Selection & Variable Inputs */}
            <div className="p-4 border-r border-slate-100 overflow-y-auto space-y-4">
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

              {/* Warning for hello_world */}
              {isHelloWorld && (
                <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-800 text-[11px] rounded-xl flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Meta restriction:</strong> 'hello_world' is a sandbox template only allowed on public test numbers. Please select <strong>order_status_update</strong> or another approved custom template.
                  </span>
                </div>
              )}

              {/* Dynamic Variables Inputs */}
              {Object.keys(variables).length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Template Parameters
                  </div>
                  {Object.keys(variables).map((key) => (
                    <div key={key}>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Variable {`{{${key}}}`}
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
            <div className="p-4 bg-slate-100/70 flex flex-col justify-between overflow-y-auto">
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

                  {/* Header preview if media or text */}
                  {selectedTemplate?.header && (
                    <div className="rounded-lg overflow-hidden bg-slate-50 border border-slate-200 p-2 text-center">
                      {selectedTemplate.header.type === 'IMAGE' ? (
                        <div className="py-4 bg-blue-50 text-blue-700 rounded text-xs font-bold flex items-center justify-center gap-1.5">
                          <span>📷</span> <span>Image Header</span>
                        </div>
                      ) : selectedTemplate.header.type === 'VIDEO' ? (
                        <div className="py-4 bg-purple-50 text-purple-700 rounded text-xs font-bold flex items-center justify-center gap-1.5">
                          <span>🎥</span> <span>Video Header</span>
                        </div>
                      ) : selectedTemplate.header.type === 'DOCUMENT' ? (
                        <div className="py-3 bg-amber-50 text-amber-800 rounded text-xs font-bold flex items-center justify-center gap-1.5">
                          <span>📄</span> <span>Document Header (PDF)</span>
                        </div>
                      ) : (
                        <div className="font-extrabold text-slate-900 text-left">
                          {selectedTemplate.header.text}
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
                  disabled={sending || !selectedTemplate || isHelloWorld}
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
    </div>
  );
}
