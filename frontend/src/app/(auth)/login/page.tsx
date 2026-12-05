'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';
import { ApiError, apiFetch, setAccessToken } from '@/lib/api-client';
import { useApp } from '@/components/providers';

const DEMO_USERS = [
  { label: 'Alex Mercer (Owner)', email: 'alex.mercer@northstar.io' },
  { label: 'Priya Nair (Manager)', email: 'priya.nair@northstar.io' },
  { label: 'Marcus Cole (Sales Rep)', email: 'marcus.cole@northstar.io' },
  { label: 'Elena Rostova (Viewer)', email: 'elena.rostova@northstar.io' },
];

export default function LoginPage() {
  const router = useRouter();
  const { refreshMe, notify } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email, password }),
      });
      setAccessToken(res.accessToken);
      await refreshMe();
      notify({ type: 'success', title: 'Signed in to VeloceCRM' });
      router.push('/');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to sign in. Please verify your credentials.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[#F8FAFC]">
      <div className="hidden lg:flex flex-col justify-between bg-[#0F172A] text-white p-12">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-[#2563EB] flex items-center justify-center font-bold text-lg">V</div>
          <span className="text-lg font-semibold tracking-tight">VeloceCRM</span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight">
            Turn messy inbound leads into predictable revenue.
          </h1>
          <p className="text-slate-300 text-sm leading-relaxed">
            Built for high-velocity SMB sales teams and agencies: Kanban deal forecasting, grounded AI lead scoring,
            and human-approved outreach in one workspace.
          </p>
          <div className="space-y-3 pt-2 text-sm text-slate-200">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Evidence-grounded AI summaries &amp; follow-up drafts</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Multi-tenant RBAC with rotating refresh session protection</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-400">
          Demo workspace pre-seeded: Northstar Digital Studio (Pro Plan)
        </div>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-xl p-8 shadow-xs">
          <h2 className="text-2xl font-bold text-[#0F172A]">Sign in to VeloceCRM</h2>
          <p className="text-sm text-[#475569] mt-1">
            Access your sales pipeline, tasks, and AI Sales Copilot.
          </p>

          <div className="mt-5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3">
            <div className="text-xs font-semibold text-[#475569] mb-2">Quick-fill seeded demo account</div>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  onClick={() => {
                    setEmail(u.email);
                    setPassword('DemoUser123!');
                    setError(null);
                  }}
                  className="text-xs px-2.5 py-1 rounded border border-[#E2E8F0] bg-white hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
                >
                  {u.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error ? (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-[#DC2626]">
                {error}
              </div>
            ) : null}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-[#0F172A] mb-1">
                Work email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alex.mercer@northstar.io"
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-[#0F172A] mb-1">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-md border border-[#E2E8F0] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-md bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#475569]">
            New team?{' '}
            <Link href="/register" className="text-[#2563EB] font-semibold hover:underline">
              Create workspace
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
