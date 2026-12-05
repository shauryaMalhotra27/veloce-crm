'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { ApiError, apiFetch, formatMoneyCents } from '@/lib/api-client';
import { useApp } from '@/components/providers';

interface BillingPayload {
  planTier: 'FREE' | 'PRO' | 'TEAM';
  usage: {
    seatCount: number;
    seatLimit: number;
    leadCount: number;
    leadLimit: number;
    aiTokensUsedThisPeriod: number;
    aiTokenMonthlyLimit: number;
  };
  catalog: Array<{
    tier: 'FREE' | 'PRO' | 'TEAM';
    name: string;
    monthlyPriceCents: number;
    features: string[];
  }>;
  invoices: Array<{ id: string; amountCents: number; status: string; createdAt: string }>;
  providerMode: string;
}

export default function BillingSettingsPage() {
  const { me, refreshMe, notify } = useApp();
  const qc = useQueryClient();
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const canManage = me?.activeOrganization.role === 'OWNER' || me?.activeOrganization.role === 'ADMIN';

  const billingQ = useQuery({
    queryKey: ['billing-subscription'],
    enabled: canManage,
    queryFn: () => apiFetch<BillingPayload>('/billing/subscription'),
  });

  async function handleCheckout(tier: 'FREE' | 'PRO' | 'TEAM') {
    setBusyTier(tier);
    try {
      const res = await apiFetch<{ checkoutUrl: string | null; providerMode: string }>('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ targetPlan: tier }),
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }
      await Promise.all([refreshMe(), qc.invalidateQueries({ queryKey: ['billing-subscription'] })]);
      notify({ type: 'success', title: `Switched workspace to ${tier} plan (Sandbox)` });
    } catch (err) {
      notify({ type: 'error', title: 'Plan change failed', description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setBusyTier(null);
    }
  }

  if (!canManage) {
    return (
      <div className="rounded-lg border border-[#E2E8F0] bg-white p-6 text-sm text-[#475569]">
        Only Workspace Owners and Admins can manage billing and subscription plans.
      </div>
    );
  }

  const data = billingQ.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Subscription &amp; Quotas</h1>
          <p className="text-sm text-[#475569]">Mode: {data?.providerMode ?? 'SANDBOX'} · Plan quotas enforce seat, lead, and AI token limits.</p>
        </div>
      </div>

      {data ? (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#475569]">Team Seats</div>
              <div className="text-xl font-bold font-mono-tabular mt-1">{data.usage.seatCount} / {data.usage.seatLimit}</div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#475569]">Active Leads</div>
              <div className="text-xl font-bold font-mono-tabular mt-1">{data.usage.leadCount} / {data.usage.leadLimit.toLocaleString()}</div>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs text-[#475569]">Monthly AI Tokens</div>
              <div className="text-xl font-bold font-mono-tabular mt-1">
                {data.usage.aiTokensUsedThisPeriod.toLocaleString()} / {data.usage.aiTokenMonthlyLimit.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            {data.catalog.map((plan) => {
              const current = data.planTier === plan.tier;
              return (
                <div
                  key={plan.tier}
                  className={`rounded-lg border p-5 bg-white flex flex-col justify-between ${
                    current ? 'border-[#2563EB] ring-1 ring-[#2563EB]' : 'border-[#E2E8F0]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-base">{plan.name}</span>
                      {current ? <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-[#2563EB] font-semibold">Current</span> : null}
                    </div>
                    <div className="mt-2 text-2xl font-bold font-mono-tabular">
                      {formatMoneyCents(plan.monthlyPriceCents)}<span className="text-xs font-normal text-[#475569]">/mo</span>
                    </div>
                    <ul className="mt-4 space-y-2 text-xs text-[#475569]">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-[#059669]" /> {f}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={current || busyTier === plan.tier}
                    onClick={() => void handleCheckout(plan.tier)}
                    className={`mt-5 w-full rounded-md py-2 text-sm font-semibold ${
                      current
                        ? 'bg-slate-100 text-[#475569] cursor-default'
                        : 'bg-[#2563EB] hover:bg-blue-700 text-white'
                    }`}
                  >
                    {current ? 'Active Plan' : busyTier === plan.tier ? 'Updating...' : `Switch to ${plan.tier}`}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-semibold text-base mb-3">Billing Invoices</h2>
            <table className="w-full text-sm text-left">
              <thead className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                <tr>
                  <th className="py-2">Invoice Date</th>
                  <th className="py-2">Amount</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2.5">{new Date(inv.createdAt).toLocaleDateString()}</td>
                    <td className="py-2.5 font-mono-tabular">{formatMoneyCents(inv.amountCents)}</td>
                    <td className="py-2.5 text-right"><span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-[#059669]">{inv.status}</span></td>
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
