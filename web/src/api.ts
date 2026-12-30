const TOKEN_KEY = 'luckora_auth_token';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';
export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${clean}`;
}

export function resolveWsUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (API_BASE_URL) {
    const u = new URL(API_BASE_URL);
    const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${u.host}${clean}`;
  }
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${window.location.host}${clean}`;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(message: string, { status = 0, isNetworkError = false, isTimeout = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.isTimeout = isTimeout;
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { timeoutMs = 12000, retries, ...fetchOpts } = options;
  const method = (fetchOpts.method || 'GET').toUpperCase();
  const maxRetries = retries ?? (method === 'GET' ? 2 : 0);

  const token = getStoredToken();
  const headers = new Headers(fetchOpts.headers || {});
  if (!headers.has('Content-Type') && fetchOpts.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    if (token !== 'cookie-session') headers.set('Authorization', `Bearer ${token}`);
  }

  let lastError: Error = new ApiError('Network request failed', { isNetworkError: true });

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiError('You appear to be offline. Please check your mobile data or Wi-Fi connection.', {
        isNetworkError: true
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(resolveApiUrl(path), {
        ...fetchOpts,
        credentials: fetchOpts.credentials || 'same-origin',
        headers,
        signal: controller.signal
      });
      clearTimeout(timer);

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/csv')) {
        if (!res.ok) throw new ApiError('Export failed', { status: res.status });
        return (await res.text()) as unknown as T;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const retryable = [502, 503, 504].includes(res.status) && attempt < maxRetries;
        if (retryable) {
          await sleep(400 * (attempt + 1));
          continue;
        }
        throw new ApiError(data.error || `Request failed (${res.status})`, { status: res.status });
      }
      return data as T;
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof ApiError) {
        lastError = err;
        if (err.status > 0 && ![502, 503, 504].includes(err.status)) {
          throw err;
        }
      } else if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = new ApiError('Connection timed out on slow network. Please retry.', {
          isNetworkError: true,
          isTimeout: true
        });
      } else {
        lastError = new ApiError('Unable to reach LUCKORA servers. Check your internet connection.', {
          isNetworkError: true
        });
      }

      if (attempt < maxRetries) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError;
}

export function formatExactInt(n: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}
