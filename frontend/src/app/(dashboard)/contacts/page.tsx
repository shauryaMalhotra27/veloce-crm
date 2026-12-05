'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, UserCheck } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  jobTitle?: string | null;
  lifecycleStage: string;
  company?: { id: string; name: string } | null;
  _count?: { deals: number; tasks: number };
}

export default function ContactsPage() {
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', jobTitle: '', phone: '' });
  const canWrite = me?.activeOrganization.role !== 'VIEWER';

  const contactsQ = useQuery({
    queryKey: ['contacts', search],
    queryFn: () => apiFetch<Contact[]>(`/contacts?limit=50${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`),
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/contacts', { method: 'POST', body: JSON.stringify(form) });
      setOpen(false);
      setForm({ firstName: '', lastName: '', email: '', jobTitle: '', phone: '' });
      notify({ type: 'success', title: 'Contact added' });
      await qc.invalidateQueries({ queryKey: ['contacts'] });
    } catch (err) {
      notify({ type: 'error', title: 'Create failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Contacts</h1>
          <p className="text-sm text-[#475569]">360-degree buyer directory with AI summaries and timeline history.</p>
        </div>
        {canWrite ? (
          <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-[#2563EB] text-white px-3.5 py-2 text-sm font-semibold flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> New Contact
          </button>
        ) : null}
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search contacts by name or email..."
        className="w-full max-w-md rounded-md border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
      />

      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#475569]">
            <tr>
              <th className="py-3 px-4 font-medium">Name</th>
              <th className="py-3 px-4 font-medium">Company</th>
              <th className="py-3 px-4 font-medium">Lifecycle</th>
              <th className="py-3 px-4 font-medium">Deals</th>
              <th className="py-3 px-4 font-medium text-right">Profile</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(contactsQ.data ?? []).map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="py-3 px-4">
                  <div className="font-semibold flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                    {c.firstName} {c.lastName}
                  </div>
                  <div className="text-xs text-[#475569]">{c.email}</div>
                </td>
                <td className="py-3 px-4 text-[#475569]">{c.company?.name ?? '—'}</td>
                <td className="py-3 px-4"><span className="text-xs px-2 py-0.5 rounded bg-slate-100">{c.lifecycleStage}</span></td>
                <td className="py-3 px-4 font-mono-tabular">{c._count?.deals ?? 0}</td>
                <td className="py-3 px-4 text-right">
                  <Link href={`/contacts/${c.id}`} className="text-xs font-semibold text-[#2563EB] hover:underline">
                    Open 360°
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] max-w-md w-full p-6">
            <h2 className="text-lg font-bold mb-4">Add Contact</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="First name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
                <input required placeholder="Last name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              </div>
              <input type="email" required placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
              <input placeholder="Job title" value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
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
