'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { apiFetch, getAccessToken, setAccessToken } from '@/lib/api-client';

export interface MePayload {
  user: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl?: string | null;
  };
  activeOrganization: {
    id: string;
    name: string;
    slug: string;
    planTier: 'FREE' | 'PRO' | 'TEAM';
    defaultCurrency: string;
    timezone: string;
    role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'REP' | 'VIEWER';
    aiMonthlyTokenLimit: number;
    aiTokensUsedThisPeriod: number;
    seatCount: number;
    leadCount: number;
  };
  workspaces: Array<{
    organizationId: string;
    name: string;
    slug: string;
    planTier: string;
    role: string;
  }>;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface AppContextValue {
  me: MePayload | null;
  loadingAuth: boolean;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
  notify: (toast: Omit<ToastMessage, 'id'>) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside Providers');
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10_000 } } }));
  const [me, setMe] = useState<MePayload | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = Math.random().toString(36).slice(2, 10);
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setMe(null);
      setLoadingAuth(false);
      return;
    }
    try {
      const data = await apiFetch<MePayload>('/auth/me');
      setMe(data);
    } catch {
      setAccessToken(null);
      setMe(null);
    } finally {
      setLoadingAuth(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAccessToken(null);
    setMe(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider value={{ me, loadingAuth, refreshMe, logout, notify }}>
        {children}
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-lg border px-4 py-3 shadow-sm text-sm bg-white ${
                t.type === 'error'
                  ? 'border-[#DC2626] text-[#991B1B]'
                  : t.type === 'success'
                    ? 'border-[#059669] text-[#065F46]'
                    : 'border-[#2563EB] text-[#1E3A8A]'
              }`}
            >
              <div className="font-semibold">{t.title}</div>
              {t.description ? <div className="text-xs mt-0.5 text-[#475569]">{t.description}</div> : null}
            </div>
          ))}
        </div>
      </AppContext.Provider>
    </QueryClientProvider>
  );
}
