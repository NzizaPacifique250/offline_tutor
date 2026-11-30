/** Express API adapter for the existing offline auth, sync and update interfaces. */
import { AuthError, OfflineError, type AuthRemote, type RemoteProfile } from '../account/auth';
import type { SyncRemote } from './engine';
import type { Release } from '../updates/releases';
import type { UpdateRemote } from '../updates/updater';
import { API_BASE_URL } from './config';

let activeToken: string | null = null;

async function call<T>(path: string, options: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new OfflineError('No internet connection.');
  }
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { error?: string } | null;
    throw new AuthError(problem?.error ?? `Server request failed (${response.status}).`);
  }
  return response.json() as Promise<T>;
}

type TokenResponse = { userId: string; refreshToken: string };

export const apiAuth: AuthRemote = {
  async signUp(email, password, meta) {
    const result = await call<TokenResponse>('/auth/signup', {
      method: 'POST', body: { email, password, fullName: meta.fullName, requestedRole: meta.requestedRole },
    });
    activeToken = result.refreshToken;
    return result;
  },
  async signIn(email, password) {
    const result = await call<TokenResponse>('/auth/login', { method: 'POST', body: { email, password } });
    activeToken = result.refreshToken;
    return result;
  },
  async profile(userId): Promise<RemoteProfile | null> {
    if (!activeToken) return null;
    const profile = await call<RemoteProfile & { userId: string }>('/auth/profile', { token: activeToken });
    return profile.userId === userId ? profile : null;
  },
};

export const apiSync: SyncRemote = {
  async resume(refreshToken) {
    const result = await call<TokenResponse>('/auth/refresh', { method: 'POST', token: refreshToken });
    activeToken = result.refreshToken;
    return result;
  },
  async upsert(table, rows) {
    if (!activeToken) throw new AuthError('Sign in online before synchronising.');
    await call<{ accepted: number }>(`/sync/${encodeURIComponent(table)}`, {
      method: 'POST', token: activeToken, body: { rows },
    });
  },
};

type ReleaseRow = {
  id: string; package_id: string; version: string; unit: number; unit_title: string;
  lessons: number; exercises: number; notes: string; sha256: string;
  devices: string[]; published_at: string;
};

export const apiUpdates: UpdateRemote = {
  async listReleases(): Promise<Release[]> {
    const rows = await call<ReleaseRow[]>('/releases');
    return rows.map(row => ({
      id: row.id, packageId: row.package_id, version: row.version,
      unit: row.unit, unitTitle: row.unit_title, lessons: row.lessons,
      exercises: row.exercises, notes: row.notes, sha256: row.sha256,
      devices: row.devices ?? [], publishedAt: row.published_at,
    }));
  },
  async fetchPackage(releaseId): Promise<string> {
    const response = await fetch(`${API_BASE_URL}/releases/${encodeURIComponent(releaseId)}/package`);
    if (!response.ok) throw new Error('That update is no longer available.');
    return response.text();
  },
};
