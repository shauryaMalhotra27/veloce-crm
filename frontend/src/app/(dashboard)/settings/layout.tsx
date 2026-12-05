'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/settings/billing', label: 'Billing & Plans' },
  { href: '/settings/team', label: 'Team & RBAC' },
  { href: '/settings/pipeline', label: 'Pipeline Stages' },
  { href: '/settings/ai-usage', label: 'AI FinOps & Logs' },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2E8F0] flex gap-6 overflow-x-auto">
        {TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`pb-3 text-sm font-semibold border-b-2 whitespace-nowrap ${
                active ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
      {children}
    </div>
  );
}
