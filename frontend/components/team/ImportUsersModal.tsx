'use client';

import React, { useState, useRef } from 'react';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import ModalPortal from '@/components/ui/ModalPortal';
import {
  X,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Download,
  Loader2,
} from 'lucide-react';

interface ImportResult {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; email?: string; error: string }>;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function ImportUsersModal({ isOpen, onClose, onSuccess }: Props) {
  const { user } = useAuth();
  const isSystemAdminUser = user?.role === 'System Admin';
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || !isSystemAdminUser) return null;

  const handleClose = () => {
    setFile(null);
    setResult(null);
    setError(null);
    onClose();
  };

  const handleDownloadTemplate = async (type: 'managers' | 'users') => {
    try {
      const token =
        typeof window !== 'undefined' ? localStorage.getItem('auth_token') : null;
      const res = await fetch(`/api/team/import/template?type=${type}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error('Failed to download template.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        type === 'managers' ? 'managers_import_template.xlsx' : 'users_import_template.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Failed to download template.');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please select an Excel (.xlsx, .xlsb, .xls) or CSV file.');
      return;
    }

    setIsUploading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.postFormData<ImportResult>('/team/import', formData);
      setResult(res);
      if (res.created > 0 || res.updated > 0) {
        onSuccess();
      }
    } catch (err: any) {
      setError(err.message || 'Bulk import failed.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <ModalPortal onBackdropClick={handleClose}>
      <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base text-slate-900">
                Bulk Import Managers &amp; Users
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Step 1: Upload Managers Excel &bull; Step 2: Upload Users Excel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Download Templates */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
          <div className="text-xs font-bold text-slate-800">
            1. Download Sample Excel Templates
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleDownloadTemplate('managers')}
              className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>1. Managers Template (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate('users')}
              className="px-3 py-1.5 bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>2. Users Template (.xlsx)</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            System Admin &amp; Operations Head ke liye <code>manager_email</code> blank rakhein. Baaki sab roles ke liye active manager ka email dalein.
          </p>
        </div>

        <form onSubmit={handleUpload} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              2. Select Excel / CSV File (.xlsx, .xlsb, .xls, .csv)
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-xl p-5 text-center cursor-pointer transition bg-slate-50/50"
            >
              <Upload className="w-6 h-6 text-slate-400 mx-auto mb-1.5" />
              <div className="text-xs font-semibold text-slate-700">
                {file ? file.name : 'Click to choose Excel or CSV file'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Supports managers_import_template.xlsx, users_import_template.xlsx, or .xlsb
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xlsb,.xls,.csv"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setError(null);
                  setResult(null);
                }}
                className="hidden"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                <CheckCircle2 className="w-4 h-4" />
                <span>Import Completed</span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-white rounded-lg p-2 border border-emerald-100">
                  <div className="font-bold text-slate-900">{result.total}</div>
                  <div className="text-[10px] text-slate-500">Total</div>
                </div>
                <div className="bg-white rounded-lg p-2 border border-emerald-100">
                  <div className="font-bold text-emerald-700">{result.created}</div>
                  <div className="text-[10px] text-slate-500">Created</div>
                </div>
                <div className="bg-white rounded-lg p-2 border border-emerald-100">
                  <div className="font-bold text-blue-700">{result.updated}</div>
                  <div className="text-[10px] text-slate-500">Updated</div>
                </div>
                <div className="bg-white rounded-lg p-2 border border-emerald-100">
                  <div className="font-bold text-amber-700">{result.skipped}</div>
                  <div className="text-[10px] text-slate-500">Skipped</div>
                </div>
              </div>
              {result.errors.length > 0 && (
                <div className="max-h-32 overflow-y-auto bg-white border border-amber-200 rounded-lg p-2 space-y-1 text-[11px] text-amber-900">
                  {result.errors.map((errItem, idx) => (
                    <div key={idx}>
                      Row {errItem.row}
                      {errItem.email ? ` (${errItem.email})` : ''}: {errItem.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!file || isUploading}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload &amp; Import</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}

