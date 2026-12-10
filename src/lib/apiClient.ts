const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
const API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${cleanPath}`;
}

// In-memory Super Admin Bearer session token (never persisted to localStorage/sessionStorage)
let adminSessionToken: string | null = null;
const adminSessionListeners = new Set<(token: string | null) => void>();

function setAdminSessionToken(token: string | null): void {
  adminSessionToken = token;
  adminSessionListeners.forEach((cb) => cb(token));
}

export function getAdminSessionToken(): string | null {
  return adminSessionToken;
}

export function clearAdminSessionToken(): void {
  setAdminSessionToken(null);
}

export function subscribeAdminSession(cb: (token: string | null) => void): () => void {
  adminSessionListeners.add(cb);
  cb(adminSessionToken);
  return () => {
    adminSessionListeners.delete(cb);
  };
}

export interface AdminAuthStatusResponse {
  ok?: boolean;
  initialized: boolean;
  username?: string;
  email?: string;
  updatedAt?: string | null;
  error?: string;
}

export interface AdminAuthLoginResponse {
  ok?: boolean;
  token?: string;
  expiresAt?: number;
  username?: string;
  email?: string;
  updatedAt?: string;
  message?: string;
  code?: string;
  error?: string;
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatusResponse> {
  const res = await fetch(buildApiUrl('/api/admin/auth/status'), {
    method: 'GET',
    headers: { 'X-Requested-With': 'CreaneSchool' },
  });
  const data = (await res.json().catch(() => ({}))) as AdminAuthStatusResponse;
  if (!res.ok) {
    throw new Error(data.error || `Unable to check admin status (${res.status}).`);
  }
  return data;
}

export async function setupAdminPassword(
  username: string,
  password: string
): Promise<AdminAuthLoginResponse> {
  const res = await fetch(buildApiUrl('/api/admin/auth/setup'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CreaneSchool',
    },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as AdminAuthLoginResponse;
  if (!res.ok || !data.token) {
    throw new Error(data.error || `Unable to set up admin password (${res.status}).`);
  }
  setAdminSessionToken(data.token);
  return data;
}

export async function loginAdminWithPassword(
  username: string,
  password: string
): Promise<AdminAuthLoginResponse> {
  const res = await fetch(buildApiUrl('/api/admin/auth/login'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CreaneSchool',
    },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json().catch(() => ({}))) as AdminAuthLoginResponse;
  if (!res.ok || !data.token) {
    const err = new Error(data.error || `Sign-in failed (${res.status}).`) as Error & { code?: string };
    err.code = data.code;
    throw err;
  }
  setAdminSessionToken(data.token);
  return data;
}

export async function changeAdminPassword(params: {
  currentPassword?: string;
  newPassword: string;
  googleIdToken?: string;
}): Promise<AdminAuthLoginResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'CreaneSchool',
  };
  if (adminSessionToken) {
    headers.Authorization = `Bearer ${adminSessionToken}`;
  }
  const res = await fetch(buildApiUrl('/api/admin/auth/change-password'), {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as AdminAuthLoginResponse;
  if (!res.ok) {
    throw new Error(data.error || `Unable to change password (${res.status}).`);
  }
  if (data.token) {
    setAdminSessionToken(data.token);
  }
  return data;
}

export async function logoutAdminSession(): Promise<void> {
  const tok = adminSessionToken;
  setAdminSessionToken(null);
  if (!tok) return;
  try {
    await fetch(buildApiUrl('/api/admin/auth/logout'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tok}`,
        'X-Requested-With': 'CreaneSchool',
      },
    });
  } catch {
    // Best-effort server revoke
  }
}

export interface AbsenteeWebhookRequest {
  schoolCode: string;
  schoolName: string;
  date: string;
  webhookUrl: string;
  absentees: Array<{
    rollNo: string;
    studentName: string;
    classSection: string;
    parentWhatsApp: string;
  }>;
}

export interface AbsenteeWebhookResponse {
  ok?: boolean;
  mode?: string;
  dispatchedCount?: number;
  message?: string;
  error?: string;
}

export async function triggerAbsenteeWebhook(
  payload: AbsenteeWebhookRequest
): Promise<AbsenteeWebhookResponse> {
  const res = await fetch(buildApiUrl('/api/whatsapp/absentee-alert'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CreaneSchool',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as AbsenteeWebhookResponse;
  if (!res.ok) {
    throw new Error(data.error || `Webhook request failed (${res.status}).`);
  }
  return data;
}
