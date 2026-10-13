'use client';

import React, { useState } from 'react';
import { Task } from '@/lib/types';
import { api } from '@/lib/apiClient';
import { CheckCircle2, Circle, Clock, Calendar, AlertTriangle, User } from 'lucide-react';

interface Props {
  tasks: Task[];
  onRefresh: () => void;
  onOpenCreateModal: () => void;
}

export default function TaskList({ tasks, onRefresh, onOpenCreateModal }: Props) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('pending');

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending') return t.status === 'pending';
    if (filter === 'completed') return t.status === 'completed';
    return true;
  });

  const handleToggleStatus = async (task: Task) => {
    const newStatus = task.status === 'pending' ? 'completed' : 'pending';
    try {
      await api.put(`/tasks/${task.id}/status`, { status: newStatus });
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to update task status');
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['pending', 'completed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs capitalize transition ${
                filter === tab
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <button
          onClick={onOpenCreateModal}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
        >
          <Clock className="w-4 h-4" />
          <span>New Follow-Up</span>
        </button>
      </div>

      {/* Task Rows */}
      <div className="divide-y divide-slate-100">
        {filteredTasks.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs">
            No tasks found matching current filter.
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isCompleted = task.status === 'completed';
            const isOverdue = task.due_date && new Date(task.due_date) < new Date() && !isCompleted;

            return (
              <div
                key={task.id}
                className={`p-4 flex items-start gap-3.5 hover:bg-slate-50 transition ${
                  isCompleted ? 'opacity-60 bg-slate-50/50' : ''
                }`}
              >
                <button
                  onClick={() => handleToggleStatus(task)}
                  className="mt-0.5 text-slate-400 hover:text-emerald-600 transition"
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <Circle className="w-5 h-5" />
                  )}
                </button>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-bold text-xs ${
                        isCompleted ? 'line-through text-slate-500' : 'text-slate-900'
                      }`}
                    >
                      {task.title}
                    </span>
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.2 rounded bg-slate-100 text-slate-600">
                      {task.type}
                    </span>
                    {task.priority === 'urgent' && (
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.2 rounded bg-rose-100 text-rose-700">
                        Urgent
                      </span>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    {task.contact && (
                      <span>
                        Customer: <strong className="text-slate-700">{task.contact.name}</strong>
                      </span>
                    )}
                    {task.due_date && (
                      <span
                        className={`flex items-center gap-1 font-medium ${
                          isOverdue ? 'text-rose-600 font-bold' : ''
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>
                          {new Date(task.due_date).toLocaleDateString()} {new Date(task.due_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {isOverdue && <span className="text-[10px] uppercase font-bold">(Overdue)</span>}
                      </span>
                    )}
                    {task.assignedUser && (
                      <span className="text-slate-400">Owner: {task.assignedUser.name}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}