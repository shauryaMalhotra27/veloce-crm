'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { apiFetch, formatMoneyCents } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface ContactDetail {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  jobTitle?: string | null;
  lifecycleStage: string;
  company?: { id: string; name: string } | null;
  aiSummary?: {
    executiveSummary: string;
    nextBestAction: string;
    confidence: string;
    groundingNotice?: string;
  } | null;
  deals: Array<{ id: string; title: string; amountCents: number; status: string; stage: { name: string } }>;
  activities: Array<{ id: string; activityType: string; subject: string; body?: string | null; occurredAt: string }>;
}

export default function ContactDetailPage() {
  const params = useParams<{ id: string }>();
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const [aiBusy, setAiBusy] = useState(false);

  const contactQ = useQuery({
    queryKey: ['contact', params.id],
    queryFn: () => apiFetch<ContactDetail>(`/contacts/${params.id}`),
  });

  async function refreshSummary() {
    setAiBusy(true);
    try {
      await apiFetch(`/ai/contacts/${params.id}/summary`, { method: 'POST', body: JSON.stringify({}) });
      notify({ type: 'success', title: 'AI Contact Brief refreshed' });
      await qc.invalidateQueries({ queryKey: ['contact', params.id] });
    } catch (err) {
      notify({ type: 'error', title: 'Summary failed', description: (err as Error).message });
    } finally {
      setAiBusy(false);
    }
  }

  const c = contactQ.data;
  if (!c) {
    return <div className="p-6 text-sm text-[#475569]">Loading contact 360 profile...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/contacts" className="p-2 rounded border border-[#E2E8F0] bg-white hover:bg-slate-50">
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold">{c.firstName} {c.lastName}</h1>
          <p className="text-sm text-[#475569]">{c.jobTitle ?? 'Contact'} · {c.company?.name ?? c.email}</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-2 text-sm">
            <div className="font-semibold text-base">Contact Metadata</div>
            <div><span className="text-[#475569]">Email:</span> {c.email}</div>
            <div><span className="text-[#475569]">Phone:</span> {c.phone ?? '—'}</div>
            <div><span className="text-[#475569]">Lifecycle:</span> {c.lifecycleStage}</div>
            <div><span className="text-[#475569]">Company:</span> {c.company?.name ?? '—'}</div>
          </div>

          <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-[#4F46E5] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> AI Customer Brief
              </span>
              {me?.activeOrganization.role !== 'VIEWER' ? (
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void refreshSummary()}
                  className="text-xs px-2.5 py-1 rounded bg-[#4F46E5] text-white font-medium"
                >
                  {aiBusy ? 'Refreshing...' : 'Refresh Brief'}
                </button>
              ) : null}
            </div>
            {c.aiSummary ? (
              <div className="text-xs space-y-2">
                <p className="text-[#0F172A] leading-relaxed">{c.aiSummary.executiveSummary}</p>
                <p className="text-[#475569]"><strong>Next action:</strong> {c.aiSummary.nextBestAction}</p>
              </div>
            ) : (
              <p className="text-xs text-[#475569]">Click Refresh Brief to synthesize this contact&apos;s timeline with Gemini AI.</p>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-semibold text-base mb-3">Associated Deals</h2>
            {c.deals.length === 0 ? (
              <div className="text-xs text-[#475569]">No linked deals yet.</div>
            ) : (
              <div className="space-y-2">
                {c.deals.map((d) => (
                  <div key={d.id} className="p-3 rounded border border-[#E2E8F0] flex items-center justify-between text-sm">
                    <div>
                      <div className="font-medium">{d.title}</div>
                      <div className="text-xs text-[#475569]">{d.stage.name}</div>
                    </div>
                    <div className="font-mono-tabular font-semibold">{formatMoneyCents(d.amountCents)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-semibold text-base mb-3">Activity Timeline</h2>
            {c.activities.length === 0 ? (
              <div className="text-xs text-[#475569]">No timeline activities recorded yet.</div>
            ) : (
              <div className="space-y-3">
                {c.activities.map((a) => (
                  <div key={a.id} className="border-l-2 border-[#2563EB] pl-3">
                    <div className="text-xs font-semibold">{a.subject}</div>
                    {a.body ? <div className="text-xs text-[#475569] mt-0.5">{a.body}</div> : null}
                    <div className="text-[11px] text-slate-400 mt-1">{new Date(a.occurredAt).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
