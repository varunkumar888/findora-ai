import type {
  ApiHandoverRecord,
  ApiVerificationSession,
  HandoverCancelInput,
  HandoverRequestInput,
  HandoverScheduleInput,
  NotificationItem,
  VerificationCreateInput,
  VerificationReviewInput,
} from '@findora/shared';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return RAW_API_BASE ? `${RAW_API_BASE}${path.startsWith('/') ? path : `/${path}`}` : path;
}

let cachedCsrfToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setCachedCsrfToken(token: string | null) {
  cachedCsrfToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export async function ensureCsrfToken(): Promise<string> {
  if (cachedCsrfToken) return cachedCsrfToken;
  let res: Response;
  try {
    res = await fetch(resolveApiUrl('/api/auth/csrf'), { credentials: 'include' });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_OFFLINE',
      'Unable to reach server. Check your internet connection and retry.',
    );
  }
  if (!res.ok) {
    throw new ApiClientError(res.status, 'CSRF_FETCH_FAILED', 'Unable to initialize CSRF token.');
  }
  const data = (await res.json()) as { csrfToken: string };
  cachedCsrfToken = data.csrfToken;
  return data.csrfToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipCsrf?: boolean } = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (method !== 'GET' && method !== 'HEAD' && !options.skipCsrf) {
    const csrf = await ensureCsrfToken();
    headers.set('X-CSRF-Token', csrf);
  }

  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_OFFLINE',
      'Network connection interrupted. Your unsaved entries remain intact — please retry when online.',
    );
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!res.ok) {
    const errObj = json.error as { code?: string; message?: string } | undefined;
    // If CSRF invalidated after session change, clear cache for next attempt
    if (res.status === 403 && errObj?.code === 'CSRF_INVALID') {
      cachedCsrfToken = null;
    }
    if (res.status === 401 && !path.includes('/api/auth/login') && !path.includes('/api/auth/me')) {
      cachedCsrfToken = null;
      unauthorizedHandler?.();
      throw new ApiClientError(
        401,
        errObj?.code ?? 'SESSION_EXPIRED',
        'Your session expired or was signed out. Please sign in again at /auth.',
      );
    }
    throw new ApiClientError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? `Request failed (${res.status})`,
    );
  }

  if (typeof json.csrfToken === 'string') {
    cachedCsrfToken = json.csrfToken;
  }

  return json as T;
}

// Phase 6 Typed Workflow API Methods
export function fetchNotifications(params?: { unreadOnly?: boolean; type?: string }) {
  const qs = new URLSearchParams();
  if (params?.unreadOnly) qs.set('unreadOnly', 'true');
  if (params?.type && params.type !== 'all') qs.set('type', params.type);
  const query = qs.toString();
  return apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
    `/api/notifications${query ? `?${query}` : ''}`,
  );
}

export function markNotificationReadApi(id: string) {
  return apiRequest<{ ok: boolean }>(`/api/notifications/${id}/read`, { method: 'PATCH' });
}

export function markAllNotificationsReadApi() {
  return apiRequest<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' });
}

export function fetchVerifications() {
  return apiRequest<{ sessions: ApiVerificationSession[] }>('/api/verifications');
}

export function createVerificationSession(input: VerificationCreateInput) {
  return apiRequest<{ sessionId: string; deduplicated?: boolean; status?: string }>(
    '/api/verifications',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function submitVerificationAttemptApi(
  sessionId: string,
  answers: Record<string, string>,
  submissionNote?: string,
) {
  return apiRequest<{
    passed: boolean;
    status: ApiVerificationSession['status'];
    attemptCount: number;
    maxAttempts: number;
    notes: string;
  }>(`/api/verifications/${sessionId}/attempts`, {
    method: 'POST',
    body: JSON.stringify({ answers, ...(submissionNote ? { submissionNote } : {}) }),
  });
}

export function reviewVerificationSession(sessionId: string, input: VerificationReviewInput) {
  return apiRequest<{
    ok: boolean;
    id: string;
    status: ApiVerificationSession['status'];
    reviewNotes: string;
  }>(`/api/verifications/${sessionId}/review`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function fetchHandovers() {
  return apiRequest<{ handovers: ApiHandoverRecord[] }>('/api/handovers');
}

export function initiateRecoveryRequest(input: HandoverRequestInput) {
  return apiRequest<{ handoverId: string; status: string }>('/api/handovers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function scheduleHandoverApi(handoverId: string, input: HandoverScheduleInput) {
  return apiRequest<{ ok: boolean; status: string }>(`/api/handovers/${handoverId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function confirmHandoverApi(handoverId: string) {
  return apiRequest<{
    ok: boolean;
    ownerConfirmed: boolean;
    finderConfirmed: boolean;
    status: string;
  }>(`/api/handovers/${handoverId}/confirm`, {
    method: 'POST',
  });
}

export function cancelHandoverApi(handoverId: string, input: HandoverCancelInput) {
  return apiRequest<{ ok: boolean; status: string }>(`/api/handovers/${handoverId}/cancel`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function disputeHandoverApi(handoverId: string, reason: string) {
  return apiRequest<{ ok: boolean; moderationCaseId: string; status: string }>(
    `/api/handovers/${handoverId}/dispute`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    },
  );
}

export interface AggregatePilotMetrics {
  scopeNote: string;
  registeredUsers: number;
  lostReports: number;
  foundReports: number;
  potentialMatches: number;
  moderatorReviewedClaims: number;
  verifiedClaims: number;
  completedRecoveries: number;
  cancelledRecoveries: number;
  disputedRecoveries: number;
  failedInvestigations: number;
  medianSecondsToMatch: number | null;
  medianHoursToRecovery: number | null;
}

export function fetchPilotMetrics() {
  return apiRequest<AggregatePilotMetrics>('/api/moderation/pilot-metrics');
}
