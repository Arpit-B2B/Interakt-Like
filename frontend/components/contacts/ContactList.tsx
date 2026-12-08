'use client';

import React, { useState } from 'react';
import { Contact, User } from '@/lib/types';
import {
  Search,
  Plus,
  MessageSquare,
  Phone,
  Mail,
  Building2,
  Flame,
  Upload,
  Users,
  Table,
  LayoutGrid,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Info,
  Trash2,
  AlertTriangle,
  X,
} from 'lucide-react';
import Link from 'next/link';
import ModalPortal from '@/components/ui/ModalPortal';

interface Props {
  contacts: Contact[];
  onOpenCreateModal: () => void;
  onOpenImportModal?: () => void;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  optInFilter?: 'all' | 'opted_in' | 'opted_out' | 'pending';
  setOptInFilter?: (v: 'all' | 'opted_in' | 'opted_out' | 'pending') => void;
  ownerFilter?: string;
  setOwnerFilter?: (v: string) => void;
  filterOptions?: Array<{ value: string; label: string }>;
  isScoped?: boolean;
  isManager?: boolean;
  canUseCampaigns?: boolean;
  canDeleteContacts?: boolean;
  assignableUsers?: User[];
  onAllotContact?: (contactId: number, ownerId: number | null) => Promise<void>;
  onDeleteContact?: (contactId: number) => Promise<void>;
}

export default function ContactList({
  contacts,
  onOpenCreateModal,
  onOpenImportModal,
  searchTerm,
  setSearchTerm,
  optInFilter = 'all',
  setOptInFilter,
  ownerFilter = 'all',
  setOwnerFilter,
  filterOptions = [],
  isScoped = false,
  isManager = false,
  canUseCampaigns = true,
  canDeleteContacts = false,
  assignableUsers = [],
  onAllotContact,
  onDeleteContact,
}: Props) {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [allottingId, setAllottingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canAllot = (!isScoped || isManager) && assignableUsers.length > 0 && Boolean(onAllotContact);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !onDeleteContact) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteContact(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Failed to delete contact.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAllotChange = async (contactId: number, val: string) => {
    if (!onAllotContact) return;
    setAllottingId(contactId);
    try {
      await onAllotContact(contactId, val ? Number(val) : null);
    } finally {
      setAllottingId(null);
    }
  };

  const renderActionButtons = (contact: Contact) => (
    <div className="inline-flex items-center justify-end gap-1.5">
      <a
        href="/inbox"
        className="inline-flex items-center gap-1 px-3 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 rounded-lg font-bold text-[11px] transition"
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span>Chat</span>
      </a>
      {canDeleteContacts && onDeleteContact && (
        <button
          type="button"
          onClick={() => {
            setDeleteError(null);
            setDeleteTarget(contact);
          }}
          title={`Delete ${contact.name}`}
          className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200/80 hover:border-rose-600 rounded-lg font-bold text-[11px] transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </button>
      )}
    </div>
  );

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Search, View Switcher & Actions Bar */}
      <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search contacts by name, phone, email, or company..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition"
            />
          </div>

          {/* View Switcher Toggle */}
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200 text-xs font-bold shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Table className="w-3.5 h-3.5 text-emerald-600" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
              <span>Cards</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {setOwnerFilter && filterOptions.length > 0 && (
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none max-w-[210px]"
            >
              <option value="all">All Visible Contacts</option>
              {filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {setOptInFilter && (
            <select
              value={optInFilter}
              onChange={(e) => setOptInFilter(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-none"
            >
              <option value="all">All Consent</option>
              <option value="opted_in">Opted In</option>
              <option value="opted_out">Opted Out</option>
              <option value="pending">Pending</option>
            </select>
          )}

          <Link
            href="/contacts/opt-in-out"
            className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Opt-In/Out List</span>
          </Link>

          {onOpenImportModal && (
            <button
              onClick={onOpenImportModal}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs"
            >
              <Upload className="w-4 h-4 text-slate-500" />
              <span>Import Contacts</span>
            </button>
          )}

          <button
            onClick={onOpenCreateModal}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Contact</span>
          </button>
        </div>
      </div>

      {/* Scoped / Manager Access Info Banner */}
      {(isScoped || isManager) && (
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center gap-2 text-[11px] text-slate-600">
          <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>
            {isManager
              ? 'Manager View: Showing and managing contacts for you and your reporting team.'
              : 'Showing only contacts you created/added or that have been allotted to you.'}
          </span>
        </div>
      )}

      {/* Content Area */}
      {contacts.length === 0 ? (
        <div className="text-center py-12 text-slate-400 text-xs">
          No contacts found matching search criteria.
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW (Default) */
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4">Phone / Email</th>
                <th className="py-3 px-4">Lead Score</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Allotted To</th>
                <th className="py-3 px-4">{canUseCampaigns ? 'Groups & Tags' : 'Tags'}</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {contacts.map((contact) => (
                <tr key={contact.id} className="hover:bg-slate-50/80 transition">
                  <td className="py-3 px-4 font-bold text-slate-900 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0">
                      {contact.name.charAt(0)}
                    </div>
                    <span>{contact.name}</span>
                  </td>
                  <td className="py-3 px-4 text-slate-600 font-medium">
                    {contact.company || '-'}
                  </td>
                  <td className="py-3 px-4 space-y-0.5 font-mono text-[11px]">
                    <div>{contact.phone}</div>
                    {contact.email && <div className="text-slate-400 font-sans text-[10px]">{contact.email}</div>}
                  </td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-amber-50 text-amber-700 border border-amber-200">
                      <Flame className="w-3 h-3 text-amber-500" />
                      <span>{contact.lead_score}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-col items-start gap-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                          contact.status === 'customer'
                            ? 'bg-emerald-100 text-emerald-800'
                            : contact.status === 'lead'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {contact.status}
                      </span>
                      {contact.opt_in_status === 'opted_out' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[9px] font-bold bg-rose-100 text-rose-700">
                          <ShieldOff className="w-2.5 h-2.5" />
                          <span>Opted Out</span>
                        </span>
                      ) : contact.opt_in_status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[9px] font-bold bg-amber-100 text-amber-700">
                          <span>Consent Pending</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          <span>Opted In</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    {canAllot ? (
                      <select
                        value={contact.owner_id ? String(contact.owner_id) : ''}
                        disabled={allottingId === contact.id}
                        onChange={(e) => handleAllotChange(contact.id, e.target.value)}
                        className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[165px]"
                      >
                        {!isScoped && <option value="">Unassigned</option>}
                        {isScoped && !contact.owner_id && <option value="">Select Member...</option>}
                        {assignableUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                        <UserCheck className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate max-w-[140px]">
                          {contact.owner?.name || contact.creator?.name || 'Allotted to You'}
                        </span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {canUseCampaigns &&
                        contact.groups?.map((g) => (
                          <span
                            key={g.id}
                            className="px-2 py-0.5 rounded-md text-[10px] text-white font-bold inline-flex items-center gap-1 shadow-xs"
                            style={{ backgroundColor: g.color || '#10B981' }}
                          >
                            <Users className="w-2.5 h-2.5" />
                            <span>{g.name}</span>
                          </span>
                        ))}
                      {contact.tags?.map((t) => (
                        <span key={t.id} className="px-2 py-0.5 rounded text-[10px] bg-slate-100 text-slate-600 font-medium">
                          {t.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right">
                    {renderActionButtons(contact)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        /* CARDS GRID VIEW */
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:shadow-sm transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0">
                      {contact.name.charAt(0)}
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-slate-900">{contact.name}</h4>
                      {contact.company && (
                        <div className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Building2 className="w-3 h-3" />
                          <span>{contact.company}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                      contact.status === 'customer'
                        ? 'bg-emerald-100 text-emerald-800'
                        : contact.status === 'lead'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {contact.status}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-600 my-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    <Phone className="w-3 h-3 text-slate-400" />
                    <span>{contact.phone}</span>
                  </div>
                  {contact.email && (
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Mail className="w-3 h-3 text-slate-400" />
                      <span className="truncate">{contact.email}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <UserCheck className="w-3 h-3 text-slate-400" />
                    <span className="truncate">
                      {contact.owner?.name || contact.creator?.name || (isScoped ? 'Allotted to You' : 'Unassigned')}
                    </span>
                  </div>
                </div>

                {/* Groups & Tags */}
                <div className="flex flex-wrap gap-1 mt-2">
                  {canUseCampaigns &&
                    contact.groups?.map((g) => (
                      <span
                        key={g.id}
                        className="px-2 py-0.5 rounded-md text-[9px] text-white font-bold inline-flex items-center gap-1"
                        style={{ backgroundColor: g.color || '#10B981' }}
                      >
                        <Users className="w-2.5 h-2.5" />
                        <span>{g.name}</span>
                      </span>
                    ))}
                  {contact.tags?.map((t) => (
                    <span key={t.id} className="px-1.5 py-0.5 rounded text-[9px] bg-slate-200 text-slate-700 font-medium">
                      {t.name}
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] bg-amber-50 text-amber-700 border border-amber-200">
                  <Flame className="w-3 h-3 text-amber-500" />
                  <span>Score {contact.lead_score}</span>
                </span>

                {renderActionButtons(contact)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Admin-Only Delete Confirmation Modal */}
      {canDeleteContacts && deleteTarget && (
        <ModalPortal
          onBackdropClick={() => { if (!isDeleting) setDeleteTarget(null); }}
          backdropClassName="bg-slate-900/50 backdrop-blur-[1px]"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden max-h-[90dvh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Delete Contact</h3>
                  <p className="text-[11px] text-slate-500">This action cannot be undone</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs text-slate-600">
              <p>
                Are you sure you want to permanently delete{' '}
                <strong className="text-slate-900">{deleteTarget.name}</strong>{' '}
                <span className="font-mono text-slate-500">({deleteTarget.phone})</span>?
              </p>
              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3">
                All linked WhatsApp conversations, message history, tags, and group memberships for this contact will also be removed.
              </p>
              {deleteError && (
                <div className="px-3 py-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-[11px] font-semibold">
                  {deleteError}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition shadow-xs disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Deleting...' : 'Delete Contact'}</span>
              </button>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
