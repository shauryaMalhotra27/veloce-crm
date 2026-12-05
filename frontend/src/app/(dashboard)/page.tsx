'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, ArrowUpRight, CheckCircle2, Flame, Sparkles, TrendingUp } from 'lucide-react';
import { apiFetch, formatMoneyCents } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface OverviewResponse {
  kpis: {
    openPipelineCents: number;
    weightedForecastCents: number;
    wonThisMonthCents: number;
    overdueTasksCount: number;
    winRatePct: number;
    totalLeads: number;
    hotLeadsCount: number;
    openDealsCount: number;
  };
  monthlyRevenue: Array<{ month: string; wonDollars: number; pipelineDollars: number }>;
}

interface TaskItem {
  id: string;
  title: string;
  priority: string;
  status: string;
  dueAt: string;
  deal?: { id: string; title: string } | null;
  lead?: { id: string; firstName: string; lastName: string } | null;
}

interface LeadItem {
  id: string;
  firstName: string;
  lastName: string;
  companyNameRaw?: string | null;
  jobTitle?: string | null;
  estimatedValueCents: number;
  aiScore?: number | null;
  aiScoreTier?: string | null;
  status: string;
}

export default function OverviewPage() {
  const { notify } = useApp();
  const qc = useQueryClient();

  const overviewQ = useQuery({
    queryKey: ['analytics', '30d'],
    queryFn: () => apiFetch<OverviewResponse>('/analytics/overview?range=30d'),
  });

  const tasksQ = useQuery({
    queryKey: ['tasks', 'action-queue'],
    queryFn: () => apiFetch<TaskItem[]>('/tasks?bucket=all'),
  });

  const hotLeadsQ = useQuery({
    queryKey: ['leads', 'hot'],
    queryFn: () => apiFetch<LeadItem[]>('/leads?sort=-aiScore&limit=5'),
  });

  async function completeTask(taskId: string) {
    try {
      await apiFetch(`/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      notify({ type: 'success', title: 'Task completed' });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['tasks'] }),
        qc.invalidateQueries({ queryKey: ['analytics'] }),
      ]);
    } catch (err) {
      notify({ type: 'error', title: 'Failed to update task', description: (err as Error).message });
    }
  }

  const kpis = overviewQ.data?.kpis;
  const openTasks = (tasksQ.data ?? []).filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED').slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Revenue Overview</h1>
          <p className="text-sm text-[#475569]">Live pipeline velocity, priority follow-ups, and AI-prioritized leads.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/pipeline"
            className="rounded-md border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50"
          >
            Open Kanban Board
          </Link>
          <Link
            href="/leads"
            className="rounded-md bg-[#2563EB] hover:bg-blue-700 text-white px-3.5 py-2 text-sm font-semibold"
          >
            Manage Leads
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      {overviewQ.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-lg border border-[#E2E8F0] bg-white animate-pulse" />
          ))}
        </div>
      ) : overviewQ.isError ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-[#DC2626] flex items-center justify-between">
          <span>Unable to load revenue metrics.</span>
          <button type="button" onClick={() => void overviewQ.refetch()} className="underline font-medium">Retry</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="text-xs font-medium text-[#475569]">Open pipeline value</div>
            <div className="mt-2 text-2xl font-bold font-mono-tabular text-[#0F172A]">
              {formatMoneyCents(kpis?.openPipelineCents)}
            </div>
            <div className="mt-1 text-xs text-[#475569]">{kpis?.openDealsCount ?? 0} active opportunities</div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="text-xs font-medium text-[#475569] flex items-center gap-1.5">
              Weighted forecast <TrendingUp className="w-3.5 h-3.5 text-[#2563EB]" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono-tabular text-[#2563EB]">
              {formatMoneyCents(kpis?.weightedForecastCents)}
            </div>
            <div className="mt-1 text-xs text-[#475569]">Win rate: <span className="font-mono-tabular">{kpis?.winRatePct ?? 0}%</span></div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="text-xs font-medium text-[#475569]">Won this month</div>
            <div className="mt-2 text-2xl font-bold font-mono-tabular text-[#059669]">
              {formatMoneyCents(kpis?.wonThisMonthCents)}
            </div>
            <div className="mt-1 text-xs text-[#475569]">Closed revenue recognized</div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <div className="text-xs font-medium text-[#475569] flex items-center gap-1.5">
              Overdue follow-ups <AlertCircle className="w-3.5 h-3.5 text-[#DC2626]" />
            </div>
            <div className={`mt-2 text-2xl font-bold font-mono-tabular ${(kpis?.overdueTasksCount ?? 0) > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
              {kpis?.overdueTasksCount ?? 0}
            </div>
            <div className="mt-1 text-xs text-[#475569]">Requires immediate action</div>
          </div>
        </div>
      )}

      {/* Main Chart & Action Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-lg border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Monthly Won vs Weighted Pipeline</h2>
              <p className="text-xs text-[#475569]">6-month revenue trajectory (USD)</p>
            </div>
            <Link href="/analytics" className="text-xs font-medium text-[#2563EB] hover:underline flex items-center gap-1">
              Full analytics <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overviewQ.data?.monthlyRevenue ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="wonDollars" name="Won ($)" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pipelineDollars" name="Weighted Pipeline ($)" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-lg border border-[#E2E8F0] bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-[#0F172A]">Priority Follow-Up Queue</h2>
            <Link href="/tasks" className="text-xs font-medium text-[#2563EB] hover:underline">View all</Link>
          </div>

          {openTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-sm text-[#475569]">
              <CheckCircle2 className="w-7 h-7 text-[#059669] mb-2" />
              All caught up! No pending follow-ups.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {openTasks.map((task) => {
                const isOverdue = new Date(task.dueAt) < new Date();
                return (
                  <div key={task.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => void completeTask(task.id)}
                        aria-label={`Complete task ${task.title}`}
                        className="mt-0.5 w-5 h-5 rounded border border-slate-300 hover:border-[#059669] flex items-center justify-center shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#0F172A] truncate">{task.title}</div>
                        <div className="text-xs text-[#475569] truncate">
                          {task.deal?.title ?? (task.lead ? `${task.lead.firstName} ${task.lead.lastName}` : 'CRM Record')}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded shrink-0 ${
                        isOverdue ? 'bg-red-50 text-[#DC2626]' : 'bg-slate-100 text-[#475569]'
                      }`}
                    >
                      {isOverdue ? 'Overdue' : new Date(task.dueAt).toLocaleDateString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Top AI-Scored Hot Leads */}
      <section className="rounded-lg border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#4F46E5]" />
            <h2 className="text-base font-semibold text-[#0F172A]">Top AI-Prioritized Leads</h2>
          </div>
          <Link href="/leads" className="text-xs font-medium text-[#2563EB] hover:underline">
            View leads directory
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-[#E2E8F0] text-xs text-[#475569]">
              <tr>
                <th className="py-2.5 pr-4 font-medium">Lead</th>
                <th className="py-2.5 pr-4 font-medium">Company</th>
                <th className="py-2.5 pr-4 font-medium">Est. Value</th>
                <th className="py-2.5 pr-4 font-medium">AI Score</th>
                <th className="py-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(hotLeadsQ.data ?? []).map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4">
                    <div className="font-medium text-[#0F172A]">{lead.firstName} {lead.lastName}</div>
                    <div className="text-xs text-[#475569]">{lead.jobTitle ?? 'Prospect'}</div>
                  </td>
                  <td className="py-3 pr-4 text-[#475569]">{lead.companyNameRaw ?? '—'}</td>
                  <td className="py-3 pr-4 font-mono-tabular font-medium">
                    {formatMoneyCents(lead.estimatedValueCents)}
                  </td>
                  <td className="py-3 pr-4">
                    {lead.aiScore !== null && lead.aiScore !== undefined ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono-tabular font-semibold ${
                          lead.aiScoreTier === 'HOT'
                            ? 'bg-emerald-50 text-[#059669]'
                            : lead.aiScoreTier === 'WARM'
                              ? 'bg-amber-50 text-[#D97706]'
                              : 'bg-slate-100 text-[#475569]'
                        }`}
                      >
                        {lead.aiScoreTier === 'HOT' ? <Flame className="w-3 h-3" /> : null}
                        {lead.aiScore}/100 {lead.aiScoreTier}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">Unscored</span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-[#475569] font-medium">
                      {lead.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
