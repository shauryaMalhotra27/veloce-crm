'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ApiError, apiFetch, setAccessToken } from '@/lib/api-client';
import { useApp } from '@/components/providers';

export default function RegisterPage() {
  const router = useRouter();
  const { refreshMe, notify } = useApp();
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ fullName, organizationName, email, password }),
      });
      setAccessToken(res.accessToken);
      await refreshMe();
      notify({ type: 'success', title: 'Workspace created!' });
      router.push('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register workspace.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-xl p-8 shadow-xs">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-8 h-8 rounded-md bg-[#2563EB] flex items-center justify-center font-bold text-white">V</div>
          <span className="font-bold text-lg text-[#0F172A]">VeloceCRM</span>
        </div>

        <h1 className="text-2xl font-bold text-[#0F172A]">Create your workspace</h1>
        <p className="text-sm text-[#475569] mt-1">
          Starts on the Free plan with a 7-stage B2B pipeline and AI Copilot.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error ? (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-[#DC2626]">
              {error}
            </div>
          ) : null}

          <div>
            <label htmlFor="fullName" className="block text-sm font-medium mb-1">Full name</label>
            <input
              id="fullName"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Jordan Rivera"
              className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          <div>
            <label htmlFor="orgName" className="block text-sm font-medium mb-1">Organization name</label>
            <input
              id="orgName"
              required
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder="Rivera Digital Agency"
              className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          <div>
            <label htmlFor="regEmail" className="block text-sm font-medium mb-1">Work email</label>
            <input
              id="regEmail"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jordan@riveradigital.io"
              className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          <div>
            <label htmlFor="regPassword" className="block text-sm font-medium mb-1">Password (min 8 chars)</label>
            <input
              id="regPassword"
              type="password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-2.5 text-sm"
          >
            {submitting ? 'Provisioning workspace...' : 'Create workspace'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#475569]">
          Already have an account?{' '}
          <Link href="/login" className="text-[#2563EB] font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
