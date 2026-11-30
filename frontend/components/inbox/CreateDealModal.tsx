'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { Pipeline, PipelineStage } from '@/lib/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  contactId?: number;
  contactName?: string;
  onSuccess: () => void;
}

export default function CreateDealModal({ isOpen, onClose, contactId, contactName, onSuccess }: Props) {
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [title, setTitle] = useState('');
  const [value, setValue] = useState('');
  const [stageId, setStageId] = useState<number | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<number | null>(contactId || null);
  const [contacts, setContacts] = useState<any[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      api.get('/pipeline').then((res) => {
        setPipeline(res);
        if (res?.stages?.length > 0) {
          setStageId(res.stages[0].id);
        }
      });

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
    if (!title || !value || !stageId || !pipeline || !selectedContactId) return;

    setIsSubmitting(true);
    try {
      await api.post('/deals', {
        pipeline_id: pipeline.id,
        stage_id: stageId,
        contact_id: selectedContactId,
        title,
        value: parseFloat(value),
        currency: 'INR',
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to create deal');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
        <h3 className="font-bold text-base text-slate-900 mb-1">Convert to Sales Deal</h3>
        {contactName ? (
          <p className="text-xs text-slate-500 mb-4">
            Creating deal for contact: <strong>{contactName}</strong>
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
                  {c.name} ({c.company || c.phone})
                </option>
              ))}
            </select>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deal Title</label>
            <input
              type="text"
              required
              placeholder="e.g. 250 Dell Latitude Laptops PO"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deal Value (₹ INR)</label>
            <input
              type="number"
              required
              min="0"
              placeholder="e.g. 4450000"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pipeline Stage</label>
            <select
              value={stageId || ''}
              onChange={(e) => setStageId(Number(e.target.value))}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {pipeline?.stages?.map((stage) => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                </option>
              ))}
            </select>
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
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
            >
              {isSubmitting ? 'Creating...' : 'Create Deal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}