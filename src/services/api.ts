const ACCESS_KEY = 'cs_access_token';
const REFRESH_KEY = 'cs_refresh_token';

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
  email: string | null;
  emailVerified: boolean;
  accountType: 'personal' | 'organization' | 'team';
  officialRole: string | null;
  isOfficialTeam: boolean;
  rbacLevel: string;
  permissions: string[];
  organizationId: string | null;
  profileBio: string;
  profileTitle: string;
  mfaEnabled: boolean;
  createdAt: string;
}

export function getAccessToken(): string | null {
  try {
    return window.sessionStorage.getItem(ACCESS_KEY);
  } catch {
    return null;
  }
}

export function setAuthTokens(access: string | null, refresh?: string | null): void {
  try {
    if (access) window.sessionStorage.setItem(ACCESS_KEY, access);
    else window.sessionStorage.removeItem(ACCESS_KEY);

    if (refresh !== undefined) {
      if (refresh) window.sessionStorage.setItem(REFRESH_KEY, refresh);
      else window.sessionStorage.removeItem(REFRESH_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  opts: RequestInit = {},
  retryOn401 = true,
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(`/api${path}`, { ...opts, headers });

  if (resp.status === 401 && retryOn401) {
    const refreshToken = (() => {
      try {
        return window.sessionStorage.getItem(REFRESH_KEY);
      } catch {
        return null;
      }
    })();
    if (refreshToken) {
      const refResp = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (refResp.ok) {
        const refData = (await refResp.json()) as { accessToken?: string };
        if (refData.accessToken) {
          setAuthTokens(refData.accessToken);
          return apiFetch<T>(path, opts, false);
        }
      }
    }
  }

  const data = (await resp.json().catch(() => ({}))) as T & { error?: string };
  return { ok: resp.ok, status: resp.status, data };
}
