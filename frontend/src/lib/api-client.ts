export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: Array<{ field?: string; issue: string }> = [],
    public readonly requestId?: string,
  ) {
    super(message);
  }
}

const ACCESS_TOKEN_KEY = 'veloce_access_token';

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setAccessToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        setAccessToken(null);
        return null;
      }
      const json = (await res.json()) as { data?: { accessToken?: string } };
      const nextToken = json.data?.accessToken ?? null;
      setAccessToken(nextToken);
      return nextToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const { skipAuth, headers, ...rest } = options;
  const token = skipAuth ? null : getAccessToken();

  const buildHeaders = (bearer: string | null): HeadersInit => ({
    ...(rest.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    ...(headers ?? {}),
  });

  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: buildHeaders(token),
  });

  if (res.status === 401 && !skipAuth) {
    const renewed = await refreshAccessToken();
    if (renewed) {
      res = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        credentials: 'include',
        headers: buildHeaders(renewed),
      });
    }
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      throw new ApiError(res.status, 'REQUEST_FAILED', `Request failed with status ${res.status}`);
    }
    return (await res.text()) as unknown as T;
  }

  const json = (await res.json()) as {
    data?: T;
    meta?: { requestId?: string; pagination?: Record<string, number> };
    error?: { code?: string; message?: string; details?: Array<{ field?: string; issue: string }>; requestId?: string };
  };

  if (!res.ok) {
    throw new ApiError(
      res.status,
      json.error?.code ?? 'API_ERROR',
      json.error?.message ?? 'Request failed',
      json.error?.details ?? [],
      json.error?.requestId,
    );
  }

  return json.data as T;
}

export async function apiFetchEnvelope<T>(path: string, options: RequestInit = {}): Promise<{
  data: T;
  meta: { requestId?: string; pagination?: { page: number; limit: number; total: number; totalPages: number } };
}> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });
  const json = await res.json();
  if (!res.ok) {
    throw new ApiError(
      res.status,
      json.error?.code ?? 'API_ERROR',
      json.error?.message ?? 'Request failed',
      json.error?.details ?? [],
      json.error?.requestId,
    );
  }
  return json;
}

export function formatMoneyCents(cents: number | null | undefined, currency = 'USD'): string {
  const dollars = (cents ?? 0) / 100;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: dollars % 1 === 0 ? 0 : 2,
  }).format(dollars);
}
