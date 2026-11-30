'use client';

import React, { useState } from 'react';
import { api } from '@/lib/apiClient';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  contactId?: number;
  contactName?: string;
  onSuccess: () => void;
}

export default function CreateTaskModal({ isOpen, onClose, contactId, contactName, onSuccess }: Props) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState('follow_up');
  const [priority, setPriority] = useState('medium');
  const [dueDate, setDueDate] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<number | null>(contactId || null);
  const [contacts, setContacts] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      if (contactId) {
        setSelectedContactId(contactId);
      } else {
        api.get('/contacts?per_page=50').then((res) => {
          const list = res.data || [];
          setContacts(list);
          if (list.length > 0 && !selectedContactId) {
            setSelectedContactId(list[0].id);
          }
        });
      }
    }
  }, [isOpen, contactId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !selectedContactId) return;

    setIsSubmitting(true);
    try {
      await api.post('/tasks', {
        contact_id: selectedContactId,
        title,
        type,
        priority,
        due_date: dueDate || null,
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to schedule task');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
        <h3 className="font-bold text-base text-slate-900 mb-1">Schedule Follow-Up Task</h3>
        {contactName ? (
          <p className="text-xs text-slate-500 mb-4">
            For Contact: <strong>{contactName}</strong>
          </p>
        ) : (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Contact</label>
            <select
              value={selectedContactId || ''}
              onChange={(e) => setSelectedContactId(Number(e.target.value))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
            >
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </select>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Task Title</label>
            <input
              type="text"
              required
              placeholder="e.g. Follow up on revised pricing quote"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
              >
                <option value="follow_up">Follow-Up</option>
                <option value="quotation">Quotation</option>
                <option value="call">Call</option>
                <option value="meeting">Meeting</option>
                <option value="reminder">Reminder</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Due Date</label>
            <input
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              {isSubmitting ? 'Scheduling...' : 'Schedule Follow-Up'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}