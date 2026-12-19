import type { LeaderboardEntry, RecentGame, User } from '../types/game';

const API_BASE = (
  import.meta.env.VITE_API_URL || 'http://localhost:5000'
).replace(/\/$/, '');

const TOKEN_KEY = 'rus_shashkasi_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Server xatosi (${res.status})`);
  }
  return data as T;
}

export async function registerUser(payload: {
  username: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: User }> {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginUser(payload: {
  identifier: string;
  password: string;
}): Promise<{ token: string; user: User }> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchCurrentUser(): Promise<{ user: User }> {
  return request('/api/auth/me');
}

export async function fetchMyStats(): Promise<{
  stats: User;
  recent_games: RecentGame[];
}> {
  return request('/api/stats/me');
}

export async function fetchLeaderboard(
  limit = 15
): Promise<{ leaderboard: LeaderboardEntry[] }> {
  return request(`/api/stats/leaderboard?limit=${limit}`);
}
