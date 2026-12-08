'use client';

import React, { useState } from 'react';
import { api } from '@/lib/apiClient';
import { User } from '@/lib/types';
import { AlertTriangle, UserCheck, MessageSquare, ArrowRight, X, Loader2, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import ModalPortal from '@/components/ui/ModalPortal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  assignableUsers?: User[];
}

interface DuplicateContactInfo {
  id: number;
  name: string;
  phone: string;
  company?: string;
  owner_name?: string;
}

export default function CreateContactModal({ isOpen, onClose, onSuccess, assignableUsers = [] }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [ownerId, setOwnerId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);

  // Warning state (can be triggered proactively on blur or on submission)
  const [duplicateWarning, setDuplicateWarning] = useState<{
    message: string;
    contact?: DuplicateContactInfo;
    blocked?: boolean;
  } | null>(null);

  const [formError, setFormError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handlePhoneChange = (val: string) => {
    setPhone(val);
    if (duplicateWarning) setDuplicateWarning(null);
    if (formError) setFormError(null);
  };

  const handlePhoneBlur = async () => {
    const raw = phone.trim().replace(/[\s\-\(\)\.]/g, '');
    if (raw.length < 8) return;

    setIsCheckingPhone(true);
    try {
      const res = await api.get<{ exists: boolean; contact?: DuplicateContactInfo }>(
        `/contacts/check-duplicate?phone=${encodeURIComponent(phone.trim())}`
      );

      if (res && res.exists && res.contact) {
        setDuplicateWarning({
          message: `This phone number is already registered in your workspace to "${res.contact.name}". Duplicate contacts are not permitted.`,
          contact: res.contact,
          blocked: false,
        });
      }
    } catch (e) {
      // Ignore background check failure, submission check will strictly catch it
    } finally {
      setIsCheckingPhone(false);
    }
  };

  const handleClose = () => {
    setName('');
    setPhone('');
    setEmail('');
    setCompany('');
    setLocation('');
    setOwnerId('');
    setDuplicateWarning(null);
    setFormError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;

    setIsSubmitting(true);
    setDuplicateWarning(null);
    setFormError(null);

    try {
      await api.post('/contacts', {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        company: company.trim() || null,
        location: location.trim() || null,
        owner_id: ownerId ? Number(ownerId) : undefined,
        status: 'lead',
      });
      handleClose();
      onSuccess();
    } catch (err: any) {
      if (err.status === 409 || err.data?.error_code === 'DUPLICATE_CONTACT') {
        setDuplicateWarning({
          message:
            err.data?.message ||
            'A contact with this phone number already exists in your workspace.',
          contact: err.data?.duplicate_contact,
          blocked: true,
        });
      } else {
        const errorMsg =
          err.message ||
          (err.data?.errors ? Object.values(err.data.errors).flat().join(', ') : 'Failed to create contact');
        setFormError(errorMsg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal onBackdropClick={() => { if (!isSubmitting) handleClose(); }}>
      <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between pb-2">
          <div>
            <h3 className="font-bold text-base text-slate-900">Add New Contact</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Contacts are unique across the entire workspace by phone number.
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* PROACTIVE / SUBMISSION DUPLICATE WARNING BANNER */}
        {duplicateWarning && (
          <div
            className={`my-3 p-3.5 rounded-xl space-y-2 border ${
              duplicateWarning.blocked
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  duplicateWarning.blocked ? 'text-rose-600' : 'text-amber-600'
                }`}
              />
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold">
                    {duplicateWarning.blocked ? 'Duplicate Contact Blocked' : 'Existing Contact Found'}
                  </h4>
                  <span
                    className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded ${
                      duplicateWarning.blocked
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {duplicateWarning.blocked ? 'Creation Blocked' : 'Duplicate Alert'}
                  </span>
                </div>
                <p className="text-[11px] leading-snug mt-1 opacity-90">
                  {duplicateWarning.message}
                </p>
              </div>
            </div>

            {duplicateWarning.contact && (
              <div className="p-2.5 bg-white/90 rounded-lg border border-slate-200 text-xs space-y-1 mt-1">
                <div className="font-bold text-slate-900 flex items-center justify-between">
                  <span>{duplicateWarning.contact.name}</span>
                  <span className="font-mono text-[11px] text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded">
                    {duplicateWarning.contact.phone}
                  </span>
                </div>
                {duplicateWarning.contact.company && (
                  <div className="text-[11px] text-slate-500">
                    Company: <strong>{duplicateWarning.contact.company}</strong>
                  </div>
                )}
                <div className="text-[11px] text-slate-500">
                  Workspace Owner: <strong>{duplicateWarning.contact.owner_name || 'Unassigned'}</strong>
                </div>

                <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100 mt-2">
                  <span className="text-[10px] text-slate-400">
                    Existing ID: #{duplicateWarning.contact.id}
                  </span>
                  <Link
                    href="/inbox"
                    onClick={handleClose}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 transition"
                  >
                    <MessageSquare className="w-3 h-3" />
                    <span>Open in Inbox</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* GENERAL FORM ERROR */}
        {formError && (
          <div className="my-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 mt-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Contact Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Anand Verma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                WhatsApp Phone Number *
              </label>
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium">
                {isCheckingPhone && (
                  <span className="flex items-center gap-1 text-emerald-600">
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    Checking workspace...
                  </span>
                )}
                {!isCheckingPhone && <span>Country code + 10 digits</span>}
              </div>
            </div>
            <input
              type="text"
              required
              placeholder="e.g. +91 98765 43210 or 9876543210"
              value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              onBlur={handlePhoneBlur}
              className={`w-full px-3 py-2 bg-slate-50 border rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 font-mono transition ${
                duplicateWarning
                  ? 'border-rose-300 focus:ring-rose-500/20 bg-rose-50/20'
                  : 'border-slate-200 focus:ring-emerald-500'
              }`}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Normalized automatically. Checks duplicate phone numbers across all workspace agents.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Company / Organization
            </label>
            <input
              type="text"
              placeholder="e.g. Zenith Trading Co"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                placeholder="anand@zenith.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Location</label>
              <input
                type="text"
                placeholder="Delhi, India"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {assignableUsers.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Allot To Team Member (Optional)
              </label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">Assign to me (Creator)</option>
                {assignableUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isCheckingPhone}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50"
            >
              {isSubmitting ? 'Checking & Saving...' : 'Add Contact'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
