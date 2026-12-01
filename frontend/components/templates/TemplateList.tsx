'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { WhatsAppTemplate } from '@/lib/types';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import { isScopedDepartmentUser } from '@/lib/department';
import {
  FileCode,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  Send,
  Trash2,
  Edit3,
  Info,
  UserCheck,
} from 'lucide-react';

export default function TemplateList() {
  const { user } = useAuth();
  const isScoped = isScopedDepartmentUser(user);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [submittingId, setSubmittingId] = useState<number | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/templates');
      setTemplates(res.data || res || []);
    } catch (err: any) {
      console.error('Failed to load templates:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSyncAllFromMeta = async () => {
    setIsSyncingAll(true);
    setMessage(null);
    try {
      const res = await api.post('/templates/sync');
      setMessage({
        type: 'success',
        text: res.message || 'Successfully synchronized templates with Meta WhatsApp Cloud API.',
      });
      fetchTemplates();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err.message || 'Failed to sync templates from Meta.',
      });
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handleSyncStatus = async (tplId: number) => {
    setSyncingId(tplId);
    setMessage(null);
    try {
      const res = await api.post(`/templates/${tplId}/sync`);
      setMessage({ type: 'success', text: res.message || 'Status synchronized with Meta Graph API.' });
      fetchTemplates();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to sync status with Meta.' });
    } finally {
      setSyncingId(null);
    }
  };

  const handleSubmitToMeta = async (tplId: number) => {
    setSubmittingId(tplId);
    setMessage(null);
    try {
      const res = await api.post(`/templates/${tplId}/submit`);
      setMessage({ type: 'success', text: res.message || 'Template submitted to Meta for review.' });
      fetchTemplates();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to submit template to Meta.' });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDelete = async (tplId: number, name: string) => {
    if (!confirm(`Are you sure you want to delete template "${name}"?`)) return;
    try {
      await api.delete(`/templates/${tplId}`);
      setMessage({ type: 'success', text: `Template "${name}" deleted.` });
      fetchTemplates();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to delete template.' });
    }
  };

  const filteredTemplates = templates.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.body.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = selectedCategory === 'all' || t.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  return (
    <div className="space-y-6">
      {message && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-slate-400 hover:text-slate-600">
            &times;
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-slate-900 text-sm">
              Meta WhatsApp Approved Templates
            </h3>
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              {templates.length} Total
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isScoped
              ? 'Create and manage your own WhatsApp templates. You can only view and use templates created by you.'
              : 'Create and manage approved HSM message templates for initiating contact and re-opening 24-hour service windows.'}
          </p>
        </div>

        {/* Dedicated Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {!isScoped && (
            <button
              type="button"
              onClick={handleSyncAllFromMeta}
              disabled={isSyncingAll}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border border-slate-200 shadow-xs"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingAll ? 'animate-spin text-emerald-600' : 'text-slate-600'}`} />
              <span>{isSyncingAll ? 'Syncing with Meta...' : 'Sync with Meta'}</span>
            </button>
          )}

          <Link
            href="/templates/new"
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>New Template</span>
          </Link>
        </div>
      </div>

      {isScoped && (
        <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 flex items-center gap-2">
          <Info className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Showing only WhatsApp templates created by you. Templates created by other users or departments are hidden.
          </span>
        </div>
      )}

      {/* Search & Category Filter Pills */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 text-xs">
          {[
            { id: 'all', label: 'All Templates' },
            { id: 'utility', label: 'Utility' },
            { id: 'marketing', label: 'Marketing' },
            { id: 'authentication', label: 'Authentication' },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition text-xs ${
                selectedCategory === cat.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search templates..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* Templates Grid */}
      {isLoading ? (
        <div className="bg-white rounded-2xl p-12 text-center text-xs text-slate-400 border border-slate-200">
          Loading message templates...
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border-2 border-dashed border-slate-200">
          <FileCode className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <h4 className="font-bold text-slate-800 text-sm">No WhatsApp Templates Found</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Create your first message template to broadcast updates or engage clients whose 24h window has closed.
          </p>
          <div className="flex items-center justify-center gap-2 mt-4">
            {!isScoped && (
              <button
                type="button"
                onClick={handleSyncAllFromMeta}
                disabled={isSyncingAll}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 border border-slate-200 shadow-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAll ? 'animate-spin text-emerald-600' : 'text-slate-600'}`} />
                <span>{isSyncingAll ? 'Syncing...' : 'Sync with Meta'}</span>
              </button>
            )}
            <Link
              href="/templates/new"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Template</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((tpl) => {
            const isApproved = tpl.status === 'approved';
            const isSubmitted = tpl.status === 'submitted';
            const isRejected = tpl.status === 'rejected';

            return (
              <div
                key={tpl.id}
                className="bg-white rounded-2xl p-5 border border-slate-200 hover:border-slate-300 transition shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs font-mono">{tpl.name}</h4>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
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
                        <span className="text-[10px] text-slate-400 font-mono">
                          {tpl.language}
                        </span>
                        {tpl.meta_template_id && (
                          <span className="text-[9px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                            Meta ID: {tpl.meta_template_id}
                          </span>
                        )}
                        {!isScoped && tpl.creator && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            <UserCheck className="w-2.5 h-2.5 text-slate-500" />
                            <span>{tpl.creator.name}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status Badge */}
                    <div>
                      {isApproved && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Approved</span>
                        </span>
                      )}
                      {isSubmitted && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          <Clock className="w-3 h-3 text-amber-600" />
                          <span>Review</span>
                        </span>
                      )}
                      {isRejected && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                          <AlertCircle className="w-3 h-3 text-rose-600" />
                          <span>Rejected</span>
                        </span>
                      )}
                      {tpl.status === 'draft' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          <span>Draft</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Body Preview */}
                  <div className="mt-3.5 p-3 bg-slate-50 rounded-xl text-xs text-slate-700 leading-relaxed border border-slate-150 line-clamp-4 font-sans">
                    {tpl.header && (
                      <div className="font-bold text-[11px] text-slate-900 pb-1 mb-1 border-b border-slate-200">
                        {tpl.header.text || `[${tpl.header.type} Header]`}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{tpl.body}</p>
                    {tpl.footer && (
                      <p className="text-[10px] text-slate-400 mt-1 italic">{tpl.footer}</p>
                    )}
                  </div>

                  {/* Buttons count badge */}
                  {tpl.buttons && tpl.buttons.length > 0 && (
                    <div className="mt-2 flex items-center gap-1 flex-wrap">
                      {tpl.buttons.map((b, i) => (
                        <span
                          key={i}
                          className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md"
                        >
                          {b.text}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Card Actions Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    {/* Edit Template Link */}
                    <Link
                      href={`/templates/${tpl.id}/edit`}
                      className="px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-bold transition flex items-center gap-1"
                      title="Edit Template"
                    >
                      <Edit3 className="w-3 h-3 text-slate-500" />
                      <span>Edit</span>
                    </Link>

                    {/* Submit to Meta if Draft or Rejected */}
                    {(tpl.status === 'draft' || tpl.status === 'rejected') && (
                      <button
                        onClick={() => handleSubmitToMeta(tpl.id)}
                        disabled={submittingId === tpl.id}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>{submittingId === tpl.id ? 'Submitting...' : 'Submit to Meta'}</span>
                      </button>
                    )}

                    {/* Sync Status Button */}
                    <button
                      onClick={() => handleSyncStatus(tpl.id)}
                      disabled={syncingId === tpl.id}
                      title="Sync status with Meta Graph API"
                      className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingId === tpl.id ? 'animate-spin text-emerald-600' : ''}`} />
                    </button>
                  </div>

                  <button
                    onClick={() => handleDelete(tpl.id, tpl.name)}
                    title="Delete Template"
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
