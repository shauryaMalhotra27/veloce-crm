'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Download, Flame, Plus, Sparkles, Upload, X } from 'lucide-react';
import { ApiError, API_BASE_URL, apiFetch, formatMoneyCents, getAccessToken } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface Lead {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  jobTitle?: string | null;
  companyNameRaw?: string | null;
  source: string;
  status: string;
  estimatedValueCents: number;
  aiScore?: number | null;
  aiScoreTier?: 'HOT' | 'WARM' | 'COLD' | null;
  aiScoreRationale?: {
    positiveSignals?: string[];
    riskFactors?: string[];
    recommendedNextStep?: string;
  } | null;
}

export default function LeadsPage() {
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tierFilter, setTierFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [convertLead, setConvertLead] = useState<Lead | null>(null);
  const [inspectLead, setInspectLead] = useState<Lead | null>(null);

  // Create form state
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    jobTitle: '',
    companyNameRaw: '',
    estimatedValueDollars: '15000',
    source: 'WEB_FORM',
  });

  // Convert form state
  const [dealTitle, setDealTitle] = useState('');
  const [dealDollars, setDealDollars] = useState('');

  const canWrite = me?.activeOrganization.role !== 'VIEWER';

  const leadsQ = useQuery({
    queryKey: ['leads', search, statusFilter, tierFilter],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '50', sort: '-aiScore' });
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (tierFilter) qs.set('aiScoreTier', tierFilter);
      return apiFetch<Lead[]>(`/leads?${qs.toString()}`);
    },
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/leads', {
        method: 'POST',
        body: JSON.stringify({
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          jobTitle: form.jobTitle || undefined,
          companyNameRaw: form.companyNameRaw || undefined,
          estimatedValueCents: Math.round(Number(form.estimatedValueDollars || '0') * 100),
          source: form.source,
        }),
      });
      setCreateOpen(false);
      setForm({ firstName: '', lastName: '', email: '', jobTitle: '', companyNameRaw: '', estimatedValueDollars: '15000', source: 'WEB_FORM' });
      notify({ type: 'success', title: 'Lead created' });
      await qc.invalidateQueries({ queryKey: ['leads'] });
    } catch (err) {
      notify({ type: 'error', title: 'Failed to create lead', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  async function handleAiScore(lead: Lead) {
    setScoringId(lead.id);
    try {
      const res = await apiFetch<{ aiScore: number; aiScoreTier: string }>(`/ai/leads/${lead.id}/score`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      notify({ type: 'success', title: `Scored ${lead.firstName}: ${res.aiScore}/100 (${res.aiScoreTier})` });
      await qc.invalidateQueries({ queryKey: ['leads'] });
    } catch (err) {
      notify({ type: 'error', title: 'AI scoring failed', description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setScoringId(null);
    }
  }

  async function handleConvert(e: React.FormEvent) {
    e.preventDefault();
    if (!convertLead) return;
    try {
      await apiFetch(`/leads/${convertLead.id}/convert`, {
        method: 'POST',
        body: JSON.stringify({
          createDeal: true,
          dealTitle: dealTitle || `${convertLead.companyNameRaw ?? convertLead.firstName} — Opportunity`,
          dealAmountCents: Math.round(Number(dealDollars || '0') * 100),
        }),
      });
      notify({ type: 'success', title: `Converted ${convertLead.firstName} ${convertLead.lastName} to Deal` });
      setConvertLead(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['leads'] }),
        qc.invalidateQueries({ queryKey: ['board'] }),
      ]);
    } catch (err) {
      notify({ type: 'error', title: 'Conversion failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  async function handleExportCsv() {
    const token = getAccessToken();
    const res = await fetch(`${API_BASE_URL}/exports/leads`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'velocecrm-leads.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Leads Directory</h1>
          <p className="text-sm text-[#475569]">Qualify prospects with grounded AI scoring and convert into pipeline deals.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          {canWrite ? (
            <>
              <Link
                href="/leads/import"
                className="rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" /> Import CSV
              </Link>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="rounded-md bg-[#2563EB] hover:bg-blue-700 text-white px-3.5 py-2 text-sm font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> New Lead
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5 flex flex-wrap gap-3 items-center">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or company..."
          className="flex-1 min-w-[200px] rounded-md border border-[#E2E8F0] px-3 py-1.5 text-sm"
        />
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-[#E2E8F0] px-3 py-1.5 text-sm bg-white"
        >
          <option value="">All statuses</option>
          <option value="NEW">New</option>
          <option value="CONTACTED">Contacted</option>
          <option value="QUALIFIED">Qualified</option>
          <option value="UNQUALIFIED">Unqualified</option>
          <option value="CONVERTED">Converted</option>
        </select>
        <select
          aria-label="Filter by AI tier"
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          className="rounded-md border border-[#E2E8F0] px-3 py-1.5 text-sm bg-white"
        >
          <option value="">All AI tiers</option>
          <option value="HOT">HOT (75+)</option>
          <option value="WARM">WARM (45–74)</option>
          <option value="COLD">COLD (&lt;45)</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-hidden">
        {leadsQ.isLoading ? (
          <div className="p-8 text-center text-sm text-[#475569]">Loading leads...</div>
        ) : (leadsQ.data ?? []).length === 0 ? (
          <div className="p-10 text-center text-sm text-[#475569]">
            No leads match your current filter. Create a new lead or import a CSV batch.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#475569]">
                <tr>
                  <th className="py-3 px-4 font-medium">Lead</th>
                  <th className="py-3 px-4 font-medium">Company</th>
                  <th className="py-3 px-4 font-medium">Est. Value</th>
                  <th className="py-3 px-4 font-medium">AI Score</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {(leadsQ.data ?? []).map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setInspectLead(lead)}
                        className="text-left hover:text-[#2563EB]"
                      >
                        <div className="font-semibold text-[#0F172A]">{lead.firstName} {lead.lastName}</div>
                        <div className="text-xs text-[#475569]">{lead.email}</div>
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-[#0F172A]">{lead.companyNameRaw ?? '—'}</div>
                      <div className="text-xs text-[#475569]">{lead.jobTitle ?? lead.source}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-medium">
                      {formatMoneyCents(lead.estimatedValueCents)}
                    </td>
                    <td className="py-3 px-4">
                      {lead.aiScore !== null && lead.aiScore !== undefined ? (
                        <button
                          type="button"
                          onClick={() => setInspectLead(lead)}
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
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Not scored</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-[#475569] font-medium">
                        {lead.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      {canWrite && lead.status !== 'CONVERTED' ? (
                        <>
                          <button
                            type="button"
                            disabled={scoringId === lead.id}
                            onClick={() => void handleAiScore(lead)}
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-[#4F46E5] hover:bg-indigo-100 disabled:opacity-60"
                          >
                            <Sparkles className="w-3 h-3" />
                            {scoringId === lead.id ? 'Scoring...' : 'AI Score'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConvertLead(lead);
                              setDealTitle(`${lead.companyNameRaw ?? lead.firstName} — Opportunity`);
                              setDealDollars(String(Math.round(lead.estimatedValueCents / 100)));
                            }}
                            className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB]"
                          >
                            <ArrowRightLeft className="w-3 h-3" /> Convert
                          </button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Lead Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">New Lead</h2>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close modal">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">First name</label>
                  <input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Last name</label>
                  <input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Email</label>
                <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Company</label>
                  <input value={form.companyNameRaw} onChange={(e) => setForm({ ...form, companyNameRaw: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Job title</label>
                  <input value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Est. Value (USD)</label>
                  <input type="number" min={0} value={form.estimatedValueDollars} onChange={(e) => setForm({ ...form, estimatedValueDollars: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Source</label>
                  <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm bg-white">
                    <option value="WEB_FORM">Web Form</option>
                    <option value="REFERRAL">Referral</option>
                    <option value="LINKEDIN">LinkedIn</option>
                    <option value="OUTBOUND">Outbound</option>
                    <option value="MANUAL">Manual</option>
                  </select>
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-3.5 py-2 text-sm rounded border border-[#E2E8F0]">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm rounded bg-[#2563EB] text-white font-semibold">Create lead</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Convert Lead Modal */}
      {convertLead ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6">
            <h2 className="text-lg font-bold">Convert Lead to Deal</h2>
            <p className="text-xs text-[#475569] mt-1">
              Creates Company, Contact, and initial Pipeline Deal atomically.
            </p>
            <form onSubmit={handleConvert} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Deal Title</label>
                <input required value={dealTitle} onChange={(e) => setDealTitle(e.target.value)} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Deal Amount (USD)</label>
                <input type="number" min={0} required value={dealDollars} onChange={(e) => setDealDollars(e.target.value)} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setConvertLead(null)} className="px-3.5 py-2 text-sm rounded border border-[#E2E8F0]">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm rounded bg-[#059669] text-white font-semibold">Convert &amp; Open Deal</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* AI Rationale Inspector */}
      {inspectLead ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full p-6 overflow-y-auto border-l border-[#E2E8F0]">
            <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0]">
              <div>
                <h2 className="text-lg font-bold">{inspectLead.firstName} {inspectLead.lastName}</h2>
                <div className="text-xs text-[#475569]">{inspectLead.email}</div>
              </div>
              <button type="button" onClick={() => setInspectLead(null)} aria-label="Close inspector">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-5 space-y-4 text-sm">
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#4F46E5] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" /> AI Lead Score
                  </span>
                  <span className="font-mono-tabular font-bold text-[#0F172A]">
                    {inspectLead.aiScore ?? '—'}/100 ({inspectLead.aiScoreTier ?? 'UNSCORED'})
                  </span>
                </div>
                {inspectLead.aiScoreRationale ? (
                  <>
                    <div>
                      <div className="text-xs font-semibold text-[#059669] mb-1">Positive Signals</div>
                      <ul className="list-disc pl-4 text-xs text-[#0F172A] space-y-1">
                        {(inspectLead.aiScoreRationale.positiveSignals ?? []).map((s, idx) => <li key={idx}>{s}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#D97706] mb-1">Risk Factors</div>
                      <ul className="list-disc pl-4 text-xs text-[#475569] space-y-1">
                        {(inspectLead.aiScoreRationale.riskFactors ?? []).map((s, idx) => <li key={idx}>{s}</li>)}
                      </ul>
                    </div>
                    <div className="pt-2 border-t border-indigo-100 text-xs">
                      <span className="font-semibold">Next Step: </span>
                      {inspectLead.aiScoreRationale.recommendedNextStep}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#475569]">Click AI Score on this lead to run Gemini qualification analysis.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
