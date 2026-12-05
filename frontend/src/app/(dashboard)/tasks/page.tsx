'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface Task {
  id: string;
  title: string;
  taskType: string;
  priority: string;
  status: string;
  dueAt: string;
  assignee?: { id: string; fullName: string } | null;
  deal?: { id: string; title: string } | null;
  lead?: { id: string; firstName: string; lastName: string } | null;
}

interface DealOpt { id: string; title: string }

export default function TasksPage() {
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const [bucket, setBucket] = useState<'all' | 'overdue' | 'today' | 'upcoming' | 'completed'>('all');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [dealId, setDealId] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const canWrite = me?.activeOrganization.role !== 'VIEWER';

  const tasksQ = useQuery({
    queryKey: ['tasks', bucket],
    queryFn: () => apiFetch<Task[]>(`/tasks?bucket=${bucket}`),
  });

  const dealsQ = useQuery({
    queryKey: ['deals-select'],
    queryFn: () => apiFetch<DealOpt[]>('/deals?limit=30'),
  });

  async function toggleComplete(task: Task) {
    try {
      const next = task.status === 'COMPLETED' ? 'TODO' : 'COMPLETED';
      await apiFetch(`/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      notify({ type: 'success', title: next === 'COMPLETED' ? 'Task completed' : 'Task reopened' });
      await qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      notify({ type: 'error', title: 'Update failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          dealId: dealId || (dealsQ.data?.[0]?.id ?? undefined),
          priority,
          dueAt: new Date(dueDate).toISOString(),
        }),
      });
      setOpen(false);
      setTitle('');
      notify({ type: 'success', title: 'Task scheduled' });
      await qc.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      notify({ type: 'error', title: 'Create failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Follow-Up Tasks</h1>
          <p className="text-sm text-[#475569]">Never let a warm deal stall from missed outreach.</p>
        </div>
        {canWrite ? (
          <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-[#2563EB] text-white px-3.5 py-2 text-sm font-semibold flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Schedule Task
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'overdue', 'today', 'upcoming', 'completed'] as const).map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => setBucket(b)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize border ${
              bucket === b ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-white text-[#475569] border-[#E2E8F0]'
            }`}
          >
            {b}
          </button>
        ))}
      </div>

      <div className="rounded-lg border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
        {(tasksQ.data ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-[#475569]">No tasks in this bucket.</div>
        ) : (
          (tasksQ.data ?? []).map((t) => {
            const done = t.status === 'COMPLETED';
            const overdue = !done && new Date(t.dueAt) < new Date();
            return (
              <div key={t.id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => void toggleComplete(t)}
                    aria-label={`Mark ${t.title}`}
                    className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                      done ? 'bg-[#059669] border-[#059669] text-white' : 'border-slate-300'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : null}
                  </button>
                  <div className="min-w-0">
                    <div className={`text-sm font-medium ${done ? 'line-through text-slate-400' : 'text-[#0F172A]'}`}>
                      {t.title}
                    </div>
                    <div className="text-xs text-[#475569]">
                      {t.deal?.title ?? (t.lead ? `${t.lead.firstName} ${t.lead.lastName}` : 'CRM')} · {t.priority}
                    </div>
                  </div>
                </div>
                <div className={`text-xs font-mono-tabular shrink-0 ${overdue ? 'text-[#DC2626] font-semibold' : 'text-[#475569]'}`}>
                  {new Date(t.dueAt).toLocaleDateString()}
                </div>
              </div>
            );
          })
        )}
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6">
            <h2 className="text-lg font-bold mb-4">Schedule Follow-Up Task</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <input required placeholder="Task title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              <select value={dealId} onChange={(e) => setDealId(e.target.value)} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm bg-white">
                <option value="">Select linked deal...</option>
                {(dealsQ.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded border border-[#E2E8F0] px-3 py-2 text-sm bg-white">
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="URGENT">URGENT</option>
                </select>
                <input type="datetime-local" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="rounded border border-[#E2E8F0] px-2 py-2 text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-sm rounded border border-[#E2E8F0]">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm rounded bg-[#2563EB] text-white font-semibold">Save Task</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
