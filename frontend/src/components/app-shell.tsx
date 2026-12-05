'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Building2,
  CheckSquare,
  ChevronDown,
  Kanban,
  LayoutDashboard,
  LogOut,
  Mail,
  Search,
  Settings,
  Sparkles,
  Users,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from './providers';
import { apiFetch, setAccessToken } from '@/lib/api-client';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/leads', label: 'Leads', icon: Users },
  { href: '/pipeline', label: 'Pipeline', icon: Kanban },
  { href: '/contacts', label: 'Contacts', icon: UserCheck },
  { href: '/companies', label: 'Companies', icon: Building2 },
  { href: '/tasks', label: 'Tasks', icon: CheckSquare },
  { href: '/emails', label: 'Emails', icon: Mail },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/settings/billing', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, loadingAuth, refreshMe, logout, notify } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<{
    leads: Array<{ id: string; firstName: string; lastName: string; email: string }>;
    deals: Array<{ id: string; title: string; amountCents: number }>;
  } | null>(null);

  useEffect(() => {
    if (!loadingAuth && !me) {
      router.replace('/login');
    }
  }, [loadingAuth, me, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setCmdOpen(false);
        setOrgMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!cmdOpen || !searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const [leadsRes, dealsRes] = await Promise.all([
          apiFetch<Array<{ id: string; firstName: string; lastName: string; email: string }>>(
            `/leads?search=${encodeURIComponent(searchQuery)}&limit=5`,
          ),
          apiFetch<Array<{ id: string; title: string; amountCents: number }>>(
            `/deals?search=${encodeURIComponent(searchQuery)}&limit=5`,
          ),
        ]);
        setSearchResults({ leads: leadsRes, deals: dealsRes });
      } catch {
        // ignore search errors
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [cmdOpen, searchQuery]);

  async function handleSwitchOrg(organizationId: string) {
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/switch-org', {
        method: 'POST',
        body: JSON.stringify({ organizationId }),
      });
      setAccessToken(res.accessToken);
      setOrgMenuOpen(false);
      await refreshMe();
      notify({ type: 'success', title: 'Workspace switched' });
      router.refresh();
    } catch (err) {
      notify({ type: 'error', title: 'Unable to switch workspace', description: (err as Error).message });
    }
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="text-sm text-[#475569] font-medium">Loading VeloceCRM workspace...</div>
      </div>
    );
  }

  if (!me) {
    return null;
  }

  const org = me.activeOrganization;
  const aiUsedPct = Math.min(100, Math.round((org.aiTokensUsedThisPeriod / Math.max(1, org.aiMonthlyTokenLimit)) * 100));

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      {/* Left Navigation Rail (Desktop 240px, Tablet 64px) */}
      <aside className="hidden md:flex flex-col w-16 xl:w-60 bg-[#0F172A] text-slate-200 border-r border-slate-800 shrink-0">
        <div className="h-14 px-3 xl:px-4 flex items-center gap-2.5 border-b border-slate-800">
          <div className="w-8 h-8 rounded-md bg-[#2563EB] flex items-center justify-center font-bold text-white shrink-0">
            V
          </div>
          <div className="hidden xl:block truncate">
            <div className="text-sm font-semibold text-white tracking-tight">VeloceCRM</div>
            <div className="text-[11px] text-slate-400">Revenue Desk</div>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 py-3 px-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : item.href.startsWith('/settings')
                  ? pathname.startsWith('/settings')
                  : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="hidden xl:inline truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 hidden xl:block">
          <Link
            href="/settings/ai-usage"
            className="block rounded-md bg-slate-900/90 border border-slate-800 p-2.5 hover:border-slate-700"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-indigo-300 font-medium">
                <Sparkles className="w-3.5 h-3.5" /> AI Quota
              </span>
              <span className="font-mono-tabular text-slate-300">{aiUsedPct}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full ${aiUsedPct > 85 ? 'bg-[#DC2626]' : 'bg-[#4F46E5]'}`}
                style={{ width: `${aiUsedPct}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] font-mono-tabular text-slate-400">
              {org.aiTokensUsedThisPeriod.toLocaleString()} / {org.aiMonthlyTokenLimit.toLocaleString()}
            </div>
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        <header className="h-14 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 relative">
            <button
              type="button"
              onClick={() => setOrgMenuOpen((v) => !v)}
              className="flex items-center gap-2 rounded-md border border-[#E2E8F0] px-3 py-1.5 text-sm font-medium bg-white hover:bg-slate-50"
            >
              <span className="truncate max-w-[160px]">{org.name}</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-[#475569] font-medium">
                {org.planTier}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#475569]" />
            </button>

            {orgMenuOpen ? (
              <div className="absolute left-0 top-11 w-64 rounded-lg border border-[#E2E8F0] bg-white shadow-lg p-1.5 z-30">
                <div className="px-2.5 py-1.5 text-xs font-medium text-[#475569]">Workspaces</div>
                {me.workspaces.map((ws) => (
                  <button
                    key={ws.organizationId}
                    type="button"
                    onClick={() => void handleSwitchOrg(ws.organizationId)}
                    className={`w-full text-left px-2.5 py-2 rounded-md text-sm flex items-center justify-between ${
                      ws.organizationId === org.id ? 'bg-blue-50 text-[#2563EB] font-medium' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                    <span className="text-xs text-[#475569]">{ws.role}</span>
                  </button>
                ))}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden sm:flex items-center gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-sm text-[#475569] hover:border-slate-300"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search leads & deals...</span>
              <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] font-mono-tabular">
                Ctrl+K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold text-[#0F172A]">{me.user.fullName}</div>
              <div className="text-[11px] text-[#475569]">{org.role}</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
              aria-label="Sign out"
              title="Sign out"
              className="p-2 rounded-md border border-[#E2E8F0] text-[#475569] hover:text-[#DC2626] hover:border-red-200"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-[#E2E8F0] flex justify-around py-1.5 z-30"
      >
        {[NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[5], NAV_ITEMS[8]].map((item) => {
          const Icon = item.icon;
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[11px] font-medium min-h-[44px] justify-center ${
                active ? 'text-[#2563EB]' : 'text-[#475569]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Ctrl+K Quick Search Modal */}
      {cmdOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-start justify-center pt-20 px-4">
          <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xl max-w-lg w-full overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-[#E2E8F0]">
              <Search className="w-4 h-4 text-[#475569]" />
              <input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search leads or deals..."
                className="flex-1 text-sm outline-none"
              />
              <button type="button" onClick={() => setCmdOpen(false)} aria-label="Close search">
                <X className="w-4 h-4 text-[#475569]" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-3 space-y-3 text-sm">
              {!searchQuery.trim() ? (
                <div className="text-xs text-[#475569] py-4 text-center">Type a name, email, or deal title to search.</div>
              ) : !searchResults ? (
                <div className="text-xs text-[#475569] py-4 text-center">Searching...</div>
              ) : (
                <>
                  <div>
                    <div className="text-xs font-semibold text-[#475569] mb-1">Leads</div>
                    {searchResults.leads.length === 0 ? (
                      <div className="text-xs text-slate-400">No matching leads</div>
                    ) : (
                      searchResults.leads.map((l) => (
                        <Link
                          key={l.id}
                          href="/leads"
                          onClick={() => setCmdOpen(false)}
                          className="block px-2.5 py-1.5 rounded hover:bg-slate-50"
                        >
                          <span className="font-medium">{l.firstName} {l.lastName}</span>
                          <span className="text-xs text-[#475569] ml-2">{l.email}</span>
                        </Link>
                      ))
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#475569] mb-1">Deals</div>
                    {searchResults.deals.length === 0 ? (
                      <div className="text-xs text-slate-400">No matching deals</div>
                    ) : (
                      searchResults.deals.map((d) => (
                        <Link
                          key={d.id}
                          href="/pipeline"
                          onClick={() => setCmdOpen(false)}
                          className="block px-2.5 py-1.5 rounded hover:bg-slate-50"
                        >
                          {d.title}
                        </Link>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
