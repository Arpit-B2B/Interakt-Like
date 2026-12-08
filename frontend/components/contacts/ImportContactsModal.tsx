'use client';

import React, { useState, useRef, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { ContactGroup } from '@/lib/types';
import ModalPortal from '@/components/ui/ModalPortal';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  RefreshCw,
  Users,
  ShieldCheck,
  Check,
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  canUseCampaigns?: boolean;
}

interface PreviewSummary {
  total_rows: number;
  valid_count: number;
  duplicate_count: number;
  existing_duplicate_count?: number;
  error_count: number;
  ready_to_import: number;
}

export default function ImportContactsModal({
  isOpen,
  onClose,
  onSuccess,
  canUseCampaigns = true,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [updateExisting, setUpdateExisting] = useState(false);

  // Preview state
  const [previewSummary, setPreviewSummary] = useState<PreviewSummary | null>(null);
  const [sampleValid, setSampleValid] = useState<any[]>([]);
  const [duplicates, setDuplicates] = useState<any[]>([]);
  const [errors, setErrors] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'valid' | 'duplicates' | 'errors'>('valid');

  const [importError, setImportError] = useState<string | null>(null);

  // Success state
  const [importResult, setImportResult] = useState<any | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (canUseCampaigns) {
        loadGroups();
      } else {
        setGroups([]);
      }
      resetState();
    }
  }, [isOpen, canUseCampaigns]);

  const loadGroups = async () => {
    try {
      const res = await api.get('/contacts/groups');
      setGroups(res.groups || []);
    } catch (e) {
      console.error('Failed to load groups for import:', e);
    }
  };

  const resetState = () => {
    setFile(null);
    setPreviewSummary(null);
    setSampleValid([]);
    setDuplicates([]);
    setErrors([]);
    setImportResult(null);
    setSelectedGroupId('');
    setUpdateExisting(false);
    setImportError(null);
  };

  if (!isOpen) return null;

  const handleFileChange = async (selectedFile: File) => {
    if (!selectedFile) return;
    if (selectedFile.size > 10 * 1024 * 1024) {
      setImportError('File exceeds the 10 MB limit. Please upload a smaller CSV/XLSX file.');
      return;
    }
    setFile(selectedFile);
    setIsParsing(true);
    setImportResult(null);
    setImportError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('preview_only', 'true');
      if (updateExisting) formData.append('update_existing', 'true');

      const data = await api.postFormData('/contacts/import', formData);

      setPreviewSummary(data.summary);
      setSampleValid(data.sample_valid || []);
      setDuplicates(data.duplicates || []);
      setErrors(data.errors || []);

      if (data.summary.valid_count > 0) {
        setActiveTab('valid');
      } else if (data.summary.duplicate_count > 0) {
        setActiveTab('duplicates');
      } else {
        setActiveTab('errors');
      }
    } catch (err: any) {
      setImportError(err.message || 'Error parsing file.');
      setFile(null);
    } finally {
      setIsParsing(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!file) return;
    setIsExecuting(true);
    setImportError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('execute', 'true');
      formData.append('update_existing', updateExisting ? 'true' : 'false');
      if (selectedGroupId) {
        formData.append('target_group_id', selectedGroupId);
      }

      const data = await api.postFormData('/contacts/import', formData);

      setImportResult(data);
      onSuccess();
    } catch (err: any) {
      setImportError(err.message || 'Error executing import.');
    } finally {
      setIsExecuting(false);
    }
  };

  const updatableExistingCount =
    previewSummary?.existing_duplicate_count ?? previewSummary?.duplicate_count ?? 0;
  const confirmCount = previewSummary
    ? previewSummary.valid_count + (updateExisting ? updatableExistingCount : 0)
    : 0;

  return (
    <ModalPortal onBackdropClick={() => { if (!isExecuting) onClose(); }}>
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Import WhatsApp Contacts</h3>
              <p className="text-[11px] text-slate-500">
                Bulk upload contacts from CSV or Excel (.xlsx) with verification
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

        {/* Content Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {importError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-semibold flex items-center gap-2">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {/* STEP 3: Success Screen */}
          {importResult ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Import Completed Successfully</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  {importResult.message}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-lg mx-auto pt-2">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <div className="text-lg font-bold text-emerald-700">
                    {importResult.summary?.inserted_count || 0}
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-600 uppercase">New Contacts</div>
                </div>
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
                  <div className="text-lg font-bold text-blue-700">
                    {importResult.summary?.updated_count || 0}
                  </div>
                  <div className="text-[10px] font-semibold text-blue-600 uppercase">Updated</div>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                  <div className="text-lg font-bold text-amber-700">
                    {importResult.summary?.duplicate_count || 0}
                  </div>
                  <div className="text-[10px] font-semibold text-amber-600 uppercase">Duplicates</div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-lg font-bold text-slate-700">
                    {importResult.summary?.total_processed || 0}
                  </div>
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">Total Rows</div>
                </div>
              </div>

              <div className="pt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
                >
                  Done & View Directory
                </button>
              </div>
            </div>
          ) : !previewSummary ? (
            /* STEP 1: Upload & Template Screen */
            <div className="space-y-4">
              {/* Sample Template Download Card */}
              <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3">
                  <FileSpreadsheet className="w-5 h-5 text-blue-600 shrink-0" />
                  <div>
                    <div className="font-bold text-blue-900">Download Official CSV Template</div>
                    <div className="text-blue-700 text-[11px]">
                      Pre-formatted columns: Name, Phone (with country code), Email, Company, Location, Tags, Group
                    </div>
                  </div>
                </div>
                <a
                  href="/api/contacts/import/template"
                  download="whatsapp_contacts_template.csv"
                  className="px-3 py-1.5 bg-white border border-blue-200 hover:bg-blue-50 text-blue-700 rounded-lg font-semibold text-xs transition inline-flex items-center gap-1.5 shrink-0 shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Sample</span>
                </a>
              </div>

              {/* Drag & Drop File Upload Box */}
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFileChange(e.target.files[0]);
                }}
                accept=".csv, .xlsx, .xls"
                className="hidden"
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (e.dataTransfer.files?.[0]) handleFileChange(e.dataTransfer.files[0]);
                }}
                className="border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-2xl p-8 text-center cursor-pointer transition bg-slate-50/50 hover:bg-emerald-50/20 group"
              >
                <div className="w-12 h-12 rounded-2xl bg-white shadow-xs border border-slate-200 text-slate-500 group-hover:text-emerald-600 group-hover:border-emerald-300 flex items-center justify-center mx-auto mb-3 transition">
                  <Upload className="w-6 h-6" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">
                  Click to select or drag and drop contact file
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Supports CSV, XLSX, and XLS formats up to 10 MB
                </p>
                <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Automatic validation & duplicate check</span>
                </div>
              </div>

              {isParsing && (
                <div className="p-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>Parsing and validating records...</span>
                </div>
              )}
            </div>
          ) : (
            /* STEP 2: Preview, Errors, & Confirmation */
            <div className="space-y-4">
              {/* Summary Metrics Bar */}
              <div className="grid grid-cols-4 gap-2">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-center">
                  <div className="text-sm font-bold text-slate-800">{previewSummary.total_rows}</div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Rows</div>
                </div>

                <div
                  onClick={() => setActiveTab('valid')}
                  className={`p-2.5 border rounded-xl text-center cursor-pointer transition ${
                    activeTab === 'valid'
                      ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/20'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold text-emerald-700">{previewSummary.valid_count}</div>
                  <div className="text-[10px] text-emerald-600 uppercase font-semibold">Ready to Import</div>
                </div>

                <div
                  onClick={() => setActiveTab('duplicates')}
                  className={`p-2.5 border rounded-xl text-center cursor-pointer transition ${
                    activeTab === 'duplicates'
                      ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold text-amber-700">{previewSummary.duplicate_count}</div>
                  <div className="text-[10px] text-amber-600 uppercase font-semibold">Duplicates</div>
                </div>

                <div
                  onClick={() => setActiveTab('errors')}
                  className={`p-2.5 border rounded-xl text-center cursor-pointer transition ${
                    activeTab === 'errors'
                      ? 'bg-rose-50 border-rose-400 ring-2 ring-rose-500/20'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-bold text-rose-700">{previewSummary.error_count}</div>
                  <div className="text-[10px] text-rose-600 uppercase font-semibold">Invalid Errors</div>
                </div>
              </div>

              {/* Tab Navigation */}
              <div className="flex border-b border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveTab('valid')}
                  className={`pb-2 px-3 font-bold transition border-b-2 flex items-center gap-1.5 ${
                    activeTab === 'valid'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Valid Sample ({sampleValid.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('duplicates')}
                  className={`pb-2 px-3 font-bold transition border-b-2 flex items-center gap-1.5 ${
                    activeTab === 'duplicates'
                      ? 'border-amber-600 text-amber-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Duplicates ({duplicates.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('errors')}
                  className={`pb-2 px-3 font-bold transition border-b-2 flex items-center gap-1.5 ${
                    activeTab === 'errors'
                      ? 'border-rose-600 text-rose-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  <span>Validation Errors ({errors.length})</span>
                </button>
              </div>

              {/* Tab Content Tables */}
              <div className="max-h-56 overflow-auto border border-slate-200 rounded-xl">
                {activeTab === 'valid' && (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] font-bold uppercase">
                      <tr>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Company</th>
                        <th className="py-2 px-3">Group</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sampleValid.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-slate-400">
                            No valid contacts to show.
                          </td>
                        </tr>
                      ) : (
                        sampleValid.map((v, i) => (
                          <tr key={i} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-bold text-slate-900">{v.name}</td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{v.phone}</td>
                            <td className="py-2 px-3 text-slate-500">{v.company || '-'}</td>
                            <td className="py-2 px-3 text-emerald-700 font-semibold">{v.groupName || '-'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {activeTab === 'duplicates' && (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] font-bold uppercase">
                      <tr>
                        <th className="py-2 px-3">Row</th>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {duplicates.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-slate-400">
                            No duplicate contacts detected.
                          </td>
                        </tr>
                      ) : (
                        duplicates.map((d, i) => (
                          <tr key={i} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 text-slate-400 font-mono">#{d.row}</td>
                            <td className="py-2 px-3 font-bold text-slate-900">{d.name}</td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{d.phone}</td>
                            <td className="py-2 px-3 text-amber-700 text-[11px]">{d.reason}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {activeTab === 'errors' && (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] font-bold uppercase">
                      <tr>
                        <th className="py-2 px-3">Row</th>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Phone</th>
                        <th className="py-2 px-3">Error Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {errors.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-4 text-center text-slate-400">
                            No validation errors found! All records are clean.
                          </td>
                        </tr>
                      ) : (
                        errors.map((e, i) => (
                          <tr key={i} className="hover:bg-rose-50/40">
                            <td className="py-2 px-3 text-slate-400 font-mono">#{e.row}</td>
                            <td className="py-2 px-3 font-bold text-slate-900">{e.name}</td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-700">{e.phone || '-'}</td>
                            <td className="py-2 px-3 text-rose-600 font-semibold">{e.reason}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Upsert Options & Group Mapping */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
                {/* Duplicate overwrite checkbox */}
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => setUpdateExisting(e.target.checked)}
                    className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                  />
                  <div>
                    <span className="font-bold text-slate-800">
                      Update existing contacts with matching phone numbers
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Non-destructive: Updates missing company, email, or location without deleting existing tags or conversations.
                    </p>
                  </div>
                </label>

                {/* Optional Group assignment */}
                {canUseCampaigns && (
                  <div className="flex items-center gap-3 pt-2 border-t border-slate-200">
                    <span className="font-bold text-slate-700 shrink-0">
                      Assign all to Contact Group:
                    </span>
                    <select
                      value={selectedGroupId}
                      onChange={(e) => setSelectedGroupId(e.target.value)}
                      className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">-- No specific group (use CSV column or none) --</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({g.member_count} contacts)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          {previewSummary && !importResult ? (
            <button
              type="button"
              onClick={resetState}
              className="text-xs text-slate-500 hover:text-slate-800 font-semibold flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Upload different file</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isExecuting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition"
            >
              Cancel
            </button>

            {previewSummary && !importResult && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isExecuting || confirmCount === 0}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50 flex items-center gap-1.5"
              >
                {isExecuting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Importing...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>
                      Confirm & Import ({confirmCount}) Contacts
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
