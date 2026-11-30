'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { User, Conversation, SharedUser } from '@/lib/types';
import { X, UserPlus, Check, UserMinus, ShieldAlert } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  conversation: Conversation;
  onSuccess: () => void;
}

export default function TagAgentModal({ isOpen, onClose, conversation, onSuccess }: Props) {
  const [teamMembers, setTeamMembers] = useState<User[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    const fetchTeam = async () => {
      setIsLoading(true);
      try {
        const res = await api.get('/team');
        const users = res.users || res || [];
        setTeamMembers(users);

        // Pre-select already shared users
        const alreadyShared = (conversation.shared_users || []).map((u) => u.id);
        setSelectedUserIds(alreadyShared);
      } catch (err) {
        console.error('Failed to load team members:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchTeam();
  }, [isOpen, conversation]);

  if (!isOpen) return null;

  const toggleUser = (userId: number) => {
    if (selectedUserIds.includes(userId)) {
      setSelectedUserIds(selectedUserIds.filter((id) => id !== userId));
    } else {
      setSelectedUserIds([...selectedUserIds, userId]);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // 1. Share new selected users
      if (selectedUserIds.length > 0) {
        await api.post(`/conversations/${conversation.id}/share`, {
          user_ids: selectedUserIds,
        });
      }

      // 2. Unshare users that were deselected
      const currentShared = (conversation.shared_users || []).map((u) => u.id);
      const toRemove = currentShared.filter((id) => !selectedUserIds.includes(id));

      for (const removeId of toRemove) {
        await api.delete(`/conversations/${conversation.id}/share/${removeId}`);
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to update shared agents');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              @
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Tag & Share Conversation</h3>
              <p className="text-[11px] text-slate-500">
                Grant specific agents visibility to this chat.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-4">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 mb-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Assigned Agent:</span>{' '}
            {conversation.assigned_user?.name || 'Unassigned'}
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tagged agents can read the chat history, reply, and collaborate without transferring ownership.
            </p>
          </div>

          <label className="block text-xs font-bold text-slate-700 mb-2">
            Select Team Agents to Tag:
          </label>

          {isLoading ? (
            <div className="py-6 text-center text-xs text-slate-400">Loading team members...</div>
          ) : teamMembers.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">No agents found in workspace.</div>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 divide-y divide-slate-100">
              {teamMembers.map((member) => {
                const isChecked = selectedUserIds.includes(member.id);
                const isAssigned = conversation.assigned_user?.id === member.id;

                return (
                  <div
                    key={member.id}
                    onClick={() => !isAssigned && toggleUser(member.id)}
                    className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition ${
                      isChecked
                        ? 'bg-emerald-50/80 border border-emerald-200'
                        : 'hover:bg-slate-50 border border-transparent'
                    } ${isAssigned ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-slate-800 text-white font-bold flex items-center justify-center text-xs">
                        {member.name.charAt(0)}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-xs text-slate-900">{member.name}</span>
                          {isAssigned && (
                            <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.2 rounded font-medium">
                              Assigned
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 capitalize">
                          {member.role.replace('_', ' ')} • {member.email}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center border transition ${
                        isChecked
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
          >
            {isSaving ? 'Saving...' : 'Apply Sharing'}
          </button>
        </div>
      </div>
    </div>
  );
}
