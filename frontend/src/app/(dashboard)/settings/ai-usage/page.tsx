'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';

interface AiUsagePayload {
  quota: {
    planTier: string;
    usedTokens: number;
    limitTokens: number;
    totalCostUsdMicros: number;
    providerMode: string;
  };
  byFeature: Array<{ feature: string; calls: number; tokens: number; costMicros: number }>;
  logs: Array<{
    id: string;
    feature: string;
    promptKey: string;
    promptVersion: string;
    modelName: string;
    providerMode: string;
    totalTokens: number;
    estimatedCostUsdMicros: number;
    latencyMs: number;
    status: string;
    createdAt: string;
  }>;
}

export default function AiUsageSettingsPage() {
  const usageQ = useQuery({
    queryKey: ['ai-usage'],
    queryFn: () => apiFetch<AiUsagePayload>('/ai/usage?limit=30'),
  });

  const data = usageQ.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#4F46E5]" /> AI FinOps &amp; Prompt Audit Logs
        </h1>
        <p className="text-sm text-[#475569]">
          Token governance, model routing, prompt version tracking, and estimated cost ledger.
        </p>
      </div>

      {data ? (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#475569]">Active AI Provider</div>
              <div className="text-lg font-bold mt-1 text-[#4F46E5]">{data.quota.providerMode}</div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#475569]">Period Token Consumption</div>
              <div className="text-lg font-bold font-mono-tabular mt-1">
                {data.quota.usedTokens.toLocaleString()} / {data.quota.limitTokens.toLocaleString()}
              </div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#475569]">Cumulative Estimated Cost</div>
              <div className="text-lg font-bold font-mono-tabular mt-1">
                ${(data.quota.totalCostUsdMicros / 1_000_000).toFixed(4)}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#475569]">
                <tr>
                  <th className="py-3 px-4">Feature</th>
                  <th className="py-3 px-4">Prompt Version</th>
                  <th className="py-3 px-4">Model &amp; Mode</th>
                  <th className="py-3 px-4">Tokens</th>
                  <th className="py-3 px-4">Latency</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-3 px-4 font-medium">{l.feature}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">{l.promptKey}@{l.promptVersion}</td>
                    <td className="py-3 px-4 text-xs">{l.modelName} ({l.providerMode})</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">{l.totalTokens}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs">{l.latencyMs} ms</td>
                    <td className="py-3 px-4 text-right">
                      <span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-[#059669]">{l.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
