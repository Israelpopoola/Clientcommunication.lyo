const USER_KEY = 'cc_user';

// Token is stored as httpOnly cookie — never accessible from JS
export function storeToken(_token: string) { /* no-op — server sets the httpOnly cookie */ }
export function getStoredToken(): string | null { return null; }

export function clearToken() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(USER_KEY);
  }
}
export function storeUser(user: any) {
  if (typeof window !== 'undefined') localStorage.setItem(USER_KEY, JSON.stringify(user));
}
export function getStoredUser(): any | null {
  if (typeof window === 'undefined') return null;
  const u = localStorage.getItem(USER_KEY);
  return u ? JSON.parse(u) : null;
}

/** Sign in — authenticates via server which sets httpOnly cookie. */
export async function signIn(email: string, password: string): Promise<void> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const text = await res.text();
  if (!text.trim()) throw new Error('Empty response from /api/auth/login');
  const data = JSON.parse(text);
  if (!res.ok || !data.success) throw new Error(data.error || 'Sign in failed');
}

/** Sign out — clears server cookie and local user cache. */
export async function signOut(): Promise<void> {
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // Network failure — still clear local state so the user is logged out client-side
  } finally {
    clearToken();
  }
}

/** Authenticated API fetch. Cookie is sent automatically. */
export async function apiFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    clearToken();
    if (typeof window !== 'undefined') {
      window.location.href = window.location.pathname.startsWith('/portal') ? '/portal' : '/login';
    }
    throw new Error('Unauthorized');
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Server returned non-JSON response (${res.status} ${res.statusText}) for ${path}`);
  }
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(`Server returned empty response (${res.status} ${res.statusText}) for ${path}`);
  }
  const data = JSON.parse(text);
  if (!data.success && data.error) throw new Error(data.error);
  return data;
}
