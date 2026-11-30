'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { ContactGroup, Contact } from '@/lib/types';
import { X, Search, Check, UserPlus, UserMinus, Users, Building2, Phone } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  group: ContactGroup | null;
  onSuccess: () => void;
}

export default function ManageGroupMembersModal({
  isOpen,
  onClose,
  group,
  onSuccess,
}: Props) {
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [memberContactIds, setMemberContactIds] = useState<Set<number>>(new Set());
  const [initialMemberIds, setInitialMemberIds] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && group) {
      loadData();
    }
  }, [isOpen, group]);

  const loadData = async () => {
    if (!group) return;
    setLoading(true);
    setError(null);
    try {
      // 1. Fetch group current members
      const groupRes = await api.get(`/contacts/groups/${group.id}`);
      const memberIds = new Set<number>((groupRes.members || []).map((m: any) => m.id));
      setMemberContactIds(memberIds);
      setInitialMemberIds(new Set(memberIds));

      // 2. Fetch all contacts
      const contactsRes = await api.get('/contacts?per_page=100');
      setAllContacts(contactsRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load group members');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !group) return null;

  const toggleContact = (contactId: number) => {
    setMemberContactIds((prev) => {
      const next = new Set(prev);
      if (next.has(contactId)) {
        next.delete(contactId);
      } else {
        next.add(contactId);
      }
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const currentArray = Array.from(memberContactIds);
      const initialArray = Array.from(initialMemberIds);

      const toAdd = currentArray.filter((id) => !initialMemberIds.has(id));
      const toRemove = initialArray.filter((id) => !memberContactIds.has(id));

      if (toAdd.length > 0) {
        await api.post(`/contacts/groups/${group.id}/contacts`, {
          contact_ids: toAdd,
        });
      }

      if (toRemove.length > 0) {
        await api.delete(`/contacts/groups/${group.id}/contacts`, {
          contact_ids: toRemove,
        });
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update members');
    } finally {
      setSaving(false);
    }
  };

  const filteredContacts = allContacts.filter((c) => {
    const q = search.toLowerCase();
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      (c.company && c.company.toLowerCase().includes(q))
    );
  });

  const addedCount = Array.from(memberContactIds).filter((id) => !initialMemberIds.has(id)).length;
  const removedCount = Array.from(initialMemberIds).filter((id) => !memberContactIds.has(id)).length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white font-bold shadow-xs"
              style={{ backgroundColor: group.color || '#10B981' }}
            >
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Manage Members: {group.name}
              </h3>
              <p className="text-[11px] text-slate-500">
                {memberContactIds.size} total contacts currently in this group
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

        {/* Search */}
        <div className="p-3 border-b border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search contacts to add or remove..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Body */}
        <div className="p-3 overflow-y-auto space-y-1.5 flex-1">
          {error && (
            <div className="p-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-xs font-medium">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Loading contacts...</div>
          ) : filteredContacts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No contacts found</div>
          ) : (
            filteredContacts.map((contact) => {
              const isSelected = memberContactIds.has(contact.id);
              return (
                <div
                  key={contact.id}
                  onClick={() => toggleContact(contact.id)}
                  className={`p-2.5 rounded-xl border text-left transition flex items-center justify-between cursor-pointer select-none ${
                    isSelected
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-white hover:bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {contact.name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {contact.name}
                      </div>
                      <div className="text-[10px] text-slate-500 flex items-center gap-2 truncate">
                        <span className="font-mono">{contact.phone}</span>
                        {contact.company && (
                          <span className="truncate flex items-center gap-0.5">
                            <Building2 className="w-2.5 h-2.5 text-slate-400" />
                            {contact.company}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 ml-2">
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition ${
                        isSelected
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          <div className="text-[11px] text-slate-500">
            {addedCount > 0 && (
              <span className="text-emerald-700 font-bold mr-2">+{addedCount} to add</span>
            )}
            {removedCount > 0 && (
              <span className="text-rose-700 font-bold">-{removedCount} to remove</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50"
            >
              {saving ? 'Updating...' : 'Save Members'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
