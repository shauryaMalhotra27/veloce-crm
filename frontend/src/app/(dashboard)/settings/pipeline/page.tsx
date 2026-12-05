'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';

interface Pipeline {
  id: string;
  name: string;
  stages: Array<{ id: string; name: string; position: number; winProbability: number; colorHex: string; isWonStage: boolean; isLostStage: boolean }>;
}

export default function PipelineSettingsPage() {
  const pipelinesQ = useQuery({
    queryKey: ['pipelines'],
    queryFn: () => apiFetch<Pipeline[]>('/pipelines'),
  });

  const pipeline = pipelinesQ.data?.[0];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Pipeline Stage Configuration</h1>
        <p className="text-sm text-[#475569]">Stages and win probabilities governing weighted Kanban forecasting.</p>
      </div>

      {pipeline ? (
        <div className="rounded-lg border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
          <div className="p-4 font-semibold bg-[#F8FAFC] text-sm">{pipeline.name}</div>
          {pipeline.stages.map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between text-sm">
              <div className="flex items-center gap-3">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: s.colorHex }} />
                <span className="font-medium">{s.name}</span>
                {s.isWonStage ? <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-[#059669]">Won Stage</span> : null}
                {s.isLostStage ? <span className="text-[11px] px-2 py-0.5 rounded bg-red-50 text-[#DC2626]">Lost Stage</span> : null}
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-[#475569]">{s.winProbability}% probability</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
