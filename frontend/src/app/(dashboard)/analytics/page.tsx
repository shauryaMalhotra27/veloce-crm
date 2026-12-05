'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, formatMoneyCents } from '@/lib/api-client';

interface AnalyticsPayload {
  kpis: {
    openPipelineCents: number;
    weightedForecastCents: number;
    totalWonCents: number;
    winRatePct: number;
  };
  stageFunnel: Array<{ stageName: string; dealCount: number; totalDollars: number; weightedDollars: number }>;
  sourceBreakdown: Array<{ source: string; count: number; hotCount: number; estimatedDollars: number }>;
  repLeaderboard: Array<{ userId: string; fullName: string; role: string; wonDeals: number; wonCents: number; openPipelineCents: number; activitiesLogged: number }>;
  aiSummary: { callsInRange: number; tokensInRange: number; costUsdInRange: number };
}

export default function AnalyticsPage() {
  const [range, setRange] = useState('30d');

  const analyticsQ = useQuery({
    queryKey: ['analytics', range],
    queryFn: () => apiFetch<AnalyticsPayload>(`/analytics/overview?range=${range}`),
  });

  const data = analyticsQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Sales &amp; AI Revenue Analytics</h1>
          <p className="text-sm text-[#475569]">Conversion funnel, acquisition source quality, rep performance, and AI spend.</p>
        </div>
        <select
          aria-label="Date range"
          value={range}
          onChange={(e) => setRange(e.target.value)}
          className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm self-start"
        >
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="12m">Last 12 months</option>
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs text-[#475569]">Total Won Revenue</div>
          <div className="text-xl font-bold font-mono-tabular text-[#059669] mt-1">
            {formatMoneyCents(data?.kpis.totalWonCents)}
          </div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs text-[#475569]">Win Rate</div>
          <div className="text-xl font-bold font-mono-tabular mt-1">{data?.kpis.winRatePct ?? 0}%</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs text-[#475569]">AI Calls ({range})</div>
          <div className="text-xl font-bold font-mono-tabular text-[#4F46E5] mt-1">{data?.aiSummary.callsInRange ?? 0}</div>
        </div>
        <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs text-[#475569]">AI Spend ({range})</div>
          <div className="text-xl font-bold font-mono-tabular mt-1">${(data?.aiSummary.costUsdInRange ?? 0).toFixed(4)}</div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-semibold text-base mb-4">Pipeline Stage Value Funnel (USD)</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.stageFunnel ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="stageName" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="totalDollars" name="Gross ($)" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="weightedDollars" name="Weighted ($)" fill="#4F46E5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-lg border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-semibold text-base mb-4">Lead Source ROI</h2>
          <table className="w-full text-sm text-left">
            <thead className="border-b border-[#E2E8F0] text-xs text-[#475569]">
              <tr>
                <th className="py-2 font-medium">Source</th>
                <th className="py-2 font-medium">Leads</th>
                <th className="py-2 font-medium">Hot AI</th>
                <th className="py-2 font-medium text-right">Est. Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.sourceBreakdown ?? []).map((s) => (
                <tr key={s.source}>
                  <td className="py-2.5 font-medium">{s.source}</td>
                  <td className="py-2.5 font-mono-tabular">{s.count}</td>
                  <td className="py-2.5 font-mono-tabular text-[#059669]">{s.hotCount}</td>
                  <td className="py-2.5 font-mono-tabular text-right">${s.estimatedDollars.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="rounded-lg border border-[#E2E8F0] bg-white p-5">
        <h2 className="font-semibold text-base mb-3">Sales Rep Leaderboard</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-[#E2E8F0] text-xs text-[#475569]">
              <tr>
                <th className="py-2 font-medium">Representative</th>
                <th className="py-2 font-medium">Role</th>
                <th className="py-2 font-medium">Won Deals</th>
                <th className="py-2 font-medium">Won Revenue</th>
                <th className="py-2 font-medium">Open Pipeline</th>
                <th className="py-2 font-medium text-right">Activities</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {(data?.repLeaderboard ?? []).map((r) => (
                <tr key={r.userId}>
                  <td className="py-2.5 font-semibold">{r.fullName}</td>
                  <td className="py-2.5 text-xs text-[#475569]">{r.role}</td>
                  <td className="py-2.5 font-mono-tabular">{r.wonDeals}</td>
                  <td className="py-2.5 font-mono-tabular text-[#059669] font-semibold">{formatMoneyCents(r.wonCents)}</td>
                  <td className="py-2.5 font-mono-tabular">{formatMoneyCents(r.openPipelineCents)}</td>
                  <td className="py-2.5 font-mono-tabular text-right">{r.activitiesLogged}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
