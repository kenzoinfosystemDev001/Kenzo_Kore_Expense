/**
 * Single place for talking to the backend API.
 * Every call returns a result object instead of throwing, and always reports the server's real status.
 */

const resolveApiBaseUrl = (): string => {
  const configured = (import.meta.env.VITE_API_URL || '').trim();
  if (!configured && import.meta.env.PROD) {
    // A production build without an API address would silently call the visitor's own machine
    console.error('VITE_API_URL is not set for this build; API calls will fail.');
  }
  let url = configured || 'http://localhost:3000/api/v1';
  while (url.endsWith('/')) url = url.slice(0, -1);
  if (!url.endsWith('/api/v1')) url = `${url}/api/v1`;
  return url;
};

export const API_BASE_URL = resolveApiBaseUrl();
export const TOKEN_KEY = 'kenzo_kore_jwt';

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export interface ApiResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  /** Human-readable message: the server's message on errors, or a network error text */
  message: string;
}

let onUnauthorized: (() => void) | null = null;
/** Called when the server says the session is no longer valid (401). */
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

const pickMessage = (data: any, fallback: string) => {
  const m = data?.message;
  if (Array.isArray(m)) return String(m[0] ?? fallback);
  if (typeof m === 'string' && m) return m;
  return fallback;
};

export async function apiRequest<T = any>(
  path: string,
  options: { method?: string; body?: unknown; formData?: FormData; signal?: AbortSignal; auth?: boolean } = {},
): Promise<ApiResult<T>> {
  const { method = 'GET', body, formData, signal, auth = true } = options;
  const token = auth ? getToken() : null;
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !formData) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') return { ok: false, status: 0, data: null, message: 'Request cancelled.' };
    return { ok: false, status: 0, data: null, message: 'Could not reach the server. Check your connection and try again.' };
  }

  const data = await res.json().catch(() => null);
  if (res.status === 401 && token && onUnauthorized) onUnauthorized();

  return {
    ok: res.ok,
    status: res.status,
    data,
    message: res.ok
      ? pickMessage(data, 'Done.')
      : res.status === 401
        ? pickMessage(data, 'Your session has expired. Please sign in again.')
        : res.status === 429
          ? 'Too many requests. Please wait a moment and try again.'
          : pickMessage(data, `Request failed (${res.status}).`),
  };
}

/** Only allow links the app itself produces (blocks javascript: and other schemes). */
export const isSafeFileUrl = (url: string | undefined | null): url is string =>
  !!url &&
  (/^https?:\/\//i.test(url) ||
    /^blob:/i.test(url) ||
    /^data:(image\/[a-z0-9.+-]+|application\/pdf);base64,/i.test(url));
