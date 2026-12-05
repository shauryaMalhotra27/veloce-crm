'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface Member {
  id: string;
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'REP' | 'VIEWER';
  status: string;
  user: { id: string; email: string; fullName: string };
}

export default function TeamSettingsPage() {
  const { me, notify } = useApp();
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'MANAGER' | 'REP' | 'VIEWER'>('REP');
  const canManage = me?.activeOrganization.role === 'OWNER' || me?.activeOrganization.role === 'ADMIN';

  const membersQ = useQuery({
    queryKey: ['org-members'],
    queryFn: () => apiFetch<Member[]>('/org/members'),
  });

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/org/members/invite', {
        method: 'POST',
        body: JSON.stringify({ email, fullName: fullName || undefined, role }),
      });
      setEmail('');
      setFullName('');
      notify({ type: 'success', title: 'Member added to workspace' });
      await qc.invalidateQueries({ queryKey: ['org-members'] });
    } catch (err) {
      notify({ type: 'error', title: 'Invite failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  async function handleRoleChange(memberId: string, nextRole: string) {
    try {
      await apiFetch(`/org/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      notify({ type: 'success', title: 'Role updated' });
      await qc.invalidateQueries({ queryKey: ['org-members'] });
    } catch (err) {
      notify({ type: 'error', title: 'Role update failed', description: err instanceof ApiError ? err.message : undefined });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Team &amp; Role-Based Access Control</h1>
        <p className="text-sm text-[#475569]">Manage workspace memberships and least-privilege permissions.</p>
      </div>

      {canManage ? (
        <form onSubmit={handleInvite} className="rounded-lg border border-[#E2E8F0] bg-white p-4 flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-medium mb-1">Work Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.io" className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="block text-xs font-medium mb-1">Full Name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Sam Taylor" className="w-full rounded border border-[#E2E8F0] px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value as typeof role)} className="rounded border border-[#E2E8F0] px-3 py-2 text-sm bg-white">
              <option value="ADMIN">ADMIN</option>
              <option value="MANAGER">MANAGER</option>
              <option value="REP">REP</option>
              <option value="VIEWER">VIEWER</option>
            </select>
          </div>
          <button type="submit" className="rounded-md bg-[#2563EB] text-white px-4 py-2 text-sm font-semibold flex items-center gap-1.5">
            <UserPlus className="w-4 h-4" /> Invite
          </button>
        </form>
      ) : null}

      <div className="rounded-lg border border-[#E2E8F0] bg-white overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs text-[#475569]">
            <tr>
              <th className="py-3 px-4">Member</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Role</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {(membersQ.data ?? []).map((m) => (
              <tr key={m.id}>
                <td className="py-3 px-4">
                  <div className="font-semibold">{m.user.fullName}</div>
                  <div className="text-xs text-[#475569]">{m.user.email}</div>
                </td>
                <td className="py-3 px-4"><span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-[#059669]">{m.status}</span></td>
                <td className="py-3 px-4 text-right">
                  {canManage && m.role !== 'OWNER' ? (
                    <select
                      aria-label={`Role for ${m.user.fullName}`}
                      value={m.role}
                      onChange={(e) => void handleRoleChange(m.id, e.target.value)}
                      className="rounded border border-[#E2E8F0] px-2 py-1 text-xs bg-white"
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="MANAGER">MANAGER</option>
                      <option value="REP">REP</option>
                      <option value="VIEWER">VIEWER</option>
                    </select>
                  ) : (
                    <span className="text-xs font-semibold">{m.role}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
