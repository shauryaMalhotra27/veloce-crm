'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { ApiError, apiFetch, formatMoneyCents } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface Company {
  id: string;
  name: string;
  domain?: string | null;
  industry?: string | null;
  sizeBand?: string | null;
  openPipelineValueCents: number;
  wonRevenueCents: number;
  _count?: { contacts: number; leads: number };
}

export default function CompaniesPage() {
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', domain: '', industry: '', sizeBand: '11-50' });
  const canWrite = me?.activeOrganization.role !== 'VIEWER';

  const companiesQ = useQuery({
    queryKey: ['companies', search],
    queryFn: () => apiFetch<Company[]>(`/companies?limit=50${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`),
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/companies', { method: 'POST', body: JSON.stringify(form) });
      setOpen(false);
      setForm({ name: '', domain: '', industry: '', sizeBand: '11-50' });
      notify({ type: 'success', title: 'Company added' });
      await qc.invalidateQueries({ queryKey: ['companies'] });
    } catch (err) {
      notify({ type: 'error', title: 'Create failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Companies</h1>
          <p className="text-sm text-[#475569]">Account directory with live open pipeline and closed-won revenue rollups.</p>
        </div>
        {canWrite ? (
          <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-[#2563EB] text-white px-3.5 py-2 text-sm font-semibold flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> New Company
          </button>
        ) : null}
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search companies by name, domain, or industry..."
        className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
      />

      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#475569]">
            <tr>
              <th className="py-3 px-4 font-medium">Company</th>
              <th className="py-3 px-4 font-medium">Industry</th>
              <th className="py-3 px-4 font-medium">Contacts</th>
              <th className="py-3 px-4 font-medium">Open Pipeline</th>
              <th className="py-3 px-4 font-medium">Won Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(companiesQ.data ?? []).map((co) => (
              <tr key={co.id} className="hover:bg-slate-50">
                <td className="py-3 px-4">
                  <div className="font-semibold flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#2563EB]" />
                    {co.name}
                  </div>
                  <div className="text-xs text-[#475569]">{co.domain ?? '—'}</div>
                </td>
                <td className="py-3 px-4 text-[#475569]">{co.industry ?? '—'}</td>
                <td className="py-3 px-4 font-mono-tabular">{co._count?.contacts ?? 0}</td>
                <td className="py-3 px-4 font-mono-tabular font-medium">{formatMoneyCents(co.openPipelineValueCents)}</td>
                <td className="py-3 px-4 font-mono-tabular font-semibold text-[#059669]">{formatMoneyCents(co.wonRevenueCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6">
            <h2 className="text-lg font-bold mb-4">Add Company</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <input required placeholder="Company name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              <input placeholder="Domain (e.g. acme.io)" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              <input placeholder="Industry" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 text-sm rounded border border-[#E2E8F0]">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm rounded bg-[#2563EB] text-white font-semibold">Save</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
