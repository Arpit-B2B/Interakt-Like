'use client';

import React, { useState } from 'react';
import { Task } from '@/lib/types';
import { api } from '@/lib/apiClient';
import {
  CheckCircle2,
  Circle,
  Clock,
  Calendar,
  AlertTriangle,
  User,
  Table,
  List,
  MessageSquare,
  Building2,
  Phone,
} from 'lucide-react';
import Link from 'next/link';

interface Props {
  tasks: Task[];
  onRefresh: () => void;
  onOpenCreateModal: () => void;
}

export default function TaskList({ tasks, onRefresh, onOpenCreateModal }: Props) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('pending');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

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
      {/* Header with Filters & View Switcher */}
      <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5">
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
                {tab} ({tasks.filter((t) => tab === 'all' ? true : t.status === tab).length})
              </button>
            ))}
          </div>

          {/* View Switcher Toggle */}
          <div className="inline-flex p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Table className="w-3.5 h-3.5 text-emerald-600" />
              <span>Table View</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5 text-blue-600" />
              <span>Card Stream</span>
            </button>
          </div>
        </div>

        <button
          onClick={onOpenCreateModal}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm shrink-0"
        >
          <Clock className="w-4 h-4" />
          <span>New Follow-Up</span>
        </button>
      </div>

      {/* Content Area */}
      {filteredTasks.length === 0 ? (
        <div className="p-12 text-center text-slate-400 text-xs">
          No tasks found matching current filter.
        </div>
      ) : viewMode === 'table' ? (
        /* TABLE VIEW (Default) */
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4 w-10">Status</th>
                <th className="py-3 px-4">Task Details</th>
                <th className="py-3 px-4">Customer & Company</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Due Date</th>
                <th className="py-3 px-4">Owner</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredTasks.map((task) => {
                const isCompleted = task.status === 'completed';
                const isOverdue = task.due_date && new Date(task.due_date) < new Date() && !isCompleted;

                return (
                  <tr
                    key={task.id}
                    className={`hover:bg-slate-50/70 transition ${
                      isCompleted ? 'opacity-60 bg-slate-50/40' : ''
                    }`}
                  >
                    {/* Status Toggle Checkbox */}
                    <td className="py-3 px-4">
                      <button
                        onClick={() => handleToggleStatus(task)}
                        className="text-slate-400 hover:text-emerald-600 transition"
                        title={isCompleted ? 'Mark as Pending' : 'Mark as Completed'}
                      >
                        {isCompleted ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>
                    </td>

                    {/* Task Title & Description */}
                    <td className="py-3 px-4">
                      <div
                        className={`font-bold text-xs ${
                          isCompleted ? 'line-through text-slate-500' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </div>
                      {task.description && (
                        <div className="text-[11px] text-slate-400 font-normal line-clamp-1 max-w-xs mt-0.5">
                          {task.description}
                        </div>
                      )}
                    </td>

                    {/* Customer & Company */}
                    <td className="py-3 px-4">
                      {task.contact ? (
                        <div>
                          <div className="font-bold text-slate-800 text-xs">
                            {task.contact.name}
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5">
                            {task.contact.company && (
                              <span className="flex items-center gap-0.5">
                                <Building2 className="w-3 h-3" />
                                <span>{task.contact.company}</span>
                              </span>
                            )}
                            <span className="font-mono">{task.contact.phone}</span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">General</span>
                      )}
                    </td>

                    {/* Task Type */}
                    <td className="py-3 px-4">
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        {task.type.replace('_', ' ')}
                      </span>
                    </td>

                    {/* Priority */}
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded border ${
                          task.priority === 'urgent'
                            ? 'bg-rose-100 text-rose-700 border-rose-200'
                            : task.priority === 'high'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {task.priority}
                      </span>
                    </td>

                    {/* Due Date */}
                    <td className="py-3 px-4">
                      {task.due_date ? (
                        <div
                          className={`flex items-center gap-1 text-[11px] font-medium ${
                            isOverdue ? 'text-rose-600 font-bold' : 'text-slate-600'
                          }`}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>
                            {new Date(task.due_date).toLocaleDateString()}{' '}
                            {new Date(task.due_date).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          {isOverdue && (
                            <span className="text-[9px] uppercase font-bold text-rose-600 bg-rose-50 px-1 py-0.2 rounded border border-rose-200">
                              Overdue
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">No due date</span>
                      )}
                    </td>

                    {/* Assigned Owner */}
                    <td className="py-3 px-4">
                      {task.assignedUser?.name ? (
                        <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium">
                          <div className="w-6 h-6 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                            {task.assignedUser.name.charAt(0)}
                          </div>
                          <span>{task.assignedUser.name}</span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 italic">Unassigned</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href="/inbox"
                          className="p-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-600 rounded-lg transition"
                          title="Open in Inbox"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* CARD STREAM VIEW */
        <div className="divide-y divide-slate-100">
          {filteredTasks.map((task) => {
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
                          {new Date(task.due_date).toLocaleDateString()}{' '}
                          {new Date(task.due_date).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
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
          })}
        </div>
      )}
    </div>
  );
}
