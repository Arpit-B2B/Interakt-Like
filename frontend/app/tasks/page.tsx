'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import TaskList from '@/components/tasks/TaskList';
import CreateTaskModal from '@/components/inbox/CreateTaskModal';
import { api } from '@/lib/apiClient';
import { Task } from '@/lib/types';

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const fetchTasks = async () => {
    try {
      const res = await api.get('/tasks');
      setTasks(res || []);
    } catch (err) {
      console.error('Failed to load tasks:', err);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  return (
    <AppLayout
      title="Smart Follow-Up Engine"
      subtitle="Ensure high-value customers receive timely follow-ups and quotation updates"
    >
      <TaskList
        tasks={tasks}
        onRefresh={fetchTasks}
        onOpenCreateModal={() => setIsModalOpen(true)}
      />

      <CreateTaskModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        contactId={1}
        contactName="General Customer"
        onSuccess={fetchTasks}
      />
    </AppLayout>
  );
}