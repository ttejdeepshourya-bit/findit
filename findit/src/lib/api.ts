import type {
  AgentWorkflowRun,
  AppNotification,
  AuditLogEntry,
  ClaimRecord,
  FoundItem,
  LostItem,
  MatchingWeights,
  PotentialMatch,
  PublicStats,
  RecoveryRecord,
  UserProfile,
  VerificationAnswer,
  VerificationQuestion,
} from '../types/domain';

const API_BASE = (
  (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL ?? ''
).replace(/\/+$/, '');

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'FindItAI');
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const targetUrl = API_BASE && url.startsWith('/') ? `${API_BASE}${url}` : url;
  const res = await fetch(targetUrl, {
    ...init,
    headers,
    credentials: 'include',
  });
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    await res.text().catch(() => '');
    const err = new Error(
      `API endpoint (${url}) returned HTTP ${res.status} without JSON. Ensure backend /api routes are deployed.`,
    ) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = 'API_UNREACHABLE';
    throw err;
  }
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    fields?: Record<string, string>;
  };
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      fields?: Record<string, string>;
      status?: number;
    };
    err.fields = data.fields;
    err.status = res.status;
    throw err;
  }
  return data;
}

export interface RecentRecoveryItem {
  id: string;
  title: string;
  category: string;
  imageUrl: string | null;
  location: string;
  handoverLocation: string;
  completedAt: string;
  isDemo: boolean;
}

export async function fetchPublicStats(): Promise<{
  stats: PublicStats;
  recentRecoveries: RecentRecoveryItem[];
  weights: MatchingWeights;
}> {
  return apiFetch('/api/stats');
}

export async function loginWithEmail(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
  const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAuthToken(data.token);
  return data;
}

export async function loginWithGoogle(idToken: string): Promise<{ token: string; user: UserProfile }> {
  const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
  setAuthToken(data.token);
  return data;
}

export async function signupWithEmail(params: {
  email: string;
  password: string;
  fullName: string;
  campusUnit: string;
}): Promise<{ token: string; user: UserProfile }> {
  const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setAuthToken(data.token);
  return data;
}

export async function loginDemoPersona(
  persona: 'student' | 'finder' | 'admin',
): Promise<{ token: string; user: UserProfile }> {
  const data = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/demo-session', {
    method: 'POST',
    body: JSON.stringify({ persona }),
  });
  setAuthToken(data.token);
  return data;
}

export async function requestPasswordReset(
  email: string,
): Promise<{ message: string; demoResetCode?: string }> {
  return apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function confirmPasswordReset(
  token: string,
  newPassword: string,
): Promise<{ message: string }> {
  return apiFetch('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

export async function logoutSession(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  setAuthToken(null);
}

export async function fetchCurrentUser(): Promise<{ user: UserProfile } | null> {
  try {
    return await apiFetch<{ user: UserProfile }>('/api/auth/me');
  } catch {
    return null;
  }
}

export async function updateProfile(params: {
  fullName: string;
  campusUnit: string;
  phoneMasked?: string | null;
}): Promise<{ user: UserProfile }> {
  return apiFetch('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(params),
  });
}

export async function uploadImageDataUrl(dataUrl: string): Promise<{ url: string }> {
  return apiFetch('/api/uploads', {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export type BrowseEntry =
  | { itemType: 'lost'; item: LostItem }
  | { itemType: 'found'; item: FoundItem };

export async function fetchBrowseItems(params: {
  type?: 'all' | 'lost' | 'found';
  category?: string;
  location?: string;
  status?: string;
  q?: string;
  dateFrom?: string;
  page?: number;
  limit?: number;
}): Promise<{
  items: BrowseEntry[];
  total: number;
  page: number;
  totalPages: number;
}> {
  const qs = new URLSearchParams();
  if (params.type) qs.set('type', params.type);
  if (params.category) qs.set('category', params.category);
  if (params.location) qs.set('location', params.location);
  if (params.status) qs.set('status', params.status);
  if (params.q) qs.set('q', params.q);
  if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  return apiFetch(`/api/items?${qs.toString()}`);
}

export async function submitLostReport(payload: {
  title: string;
  category: string;
  description: string;
  brand: string;
  color: string;
  distinguishingFeatures: string;
  privateClues: string;
  lastSeenLocation: string;
  lastSeenAt: string;
  imageUrl: string | null;
}): Promise<{
  item: LostItem;
  workflowRuns: AgentWorkflowRun[];
  matchesCreated: number;
}> {
  return apiFetch('/api/lost-items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitFoundReport(payload: {
  title: string;
  category: string;
  description: string;
  brand: string;
  color: string;
  distinguishingFeatures: string;
  privateNotes: string;
  foundLocation: string;
  foundAt: string;
  storedSafely: boolean;
  storageLocationHint: string;
  imageUrls: string[];
}): Promise<{
  item: FoundItem;
  workflowRuns: AgentWorkflowRun[];
  matchesCreated: number;
}> {
  return apiFetch('/api/found-items', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export interface UserDashboardData {
  summary: {
    totalLost: number;
    totalFound: number;
    potentialMatches: number;
    pendingVerifications: number;
    recoveredItems: number;
    unreadNotifications: number;
  };
  myLostItems: LostItem[];
  myFoundItems: FoundItem[];
  potentialMatches: PotentialMatch[];
  claims: ClaimRecord[];
  notifications: AppNotification[];
}

export async function fetchUserDashboard(): Promise<UserDashboardData> {
  return apiFetch('/api/dashboard');
}

export async function requestMatchVerification(
  matchId: string,
): Promise<{ claimId: string; workflowRuns: AgentWorkflowRun[] }> {
  return apiFetch(`/api/matches/${encodeURIComponent(matchId)}/request-verification`, {
    method: 'POST',
  });
}

export async function fetchClaimDetails(claimId: string): Promise<{
  claim: ClaimRecord;
  questions: VerificationQuestion[];
  answers: VerificationAnswer[];
  recovery: RecoveryRecord | null;
}> {
  return apiFetch(`/api/claims/${encodeURIComponent(claimId)}`);
}

export async function submitVerificationAnswers(
  claimId: string,
  answers: Array<{ questionId: string; answerText: string }>,
): Promise<{
  status: string;
  verificationScore: number;
  routingReason: string;
  workflowRuns: AgentWorkflowRun[];
}> {
  return apiFetch(`/api/claims/${encodeURIComponent(claimId)}/submit-answers`, {
    method: 'POST',
    body: JSON.stringify({ answers }),
  });
}

export async function confirmRecovery(
  recoveryId: string,
): Promise<{ status: string; completedAt: string | null }> {
  return apiFetch(`/api/recoveries/${encodeURIComponent(recoveryId)}/confirm`, {
    method: 'POST',
  });
}

export async function markNotificationRead(id: string): Promise<void> {
  await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiFetch('/api/notifications/read-all', { method: 'POST' });
}

export interface AdminOverviewData {
  kpis: {
    totalUsers: number;
    totalLostReports: number;
    totalFoundReports: number;
    successfulRecoveries: number;
    pendingClaims: number;
    flaggedSubmissions: number;
    totalMatches: number;
  };
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    role: string;
    campusUnit: string;
    isDemo: boolean;
    createdAt: string;
  }>;
  lostItems: LostItem[];
  foundItems: FoundItem[];
  claims: Array<
    Omit<ClaimRecord, 'answers'> & {
      privateGroundTruth: string;
      answers: Array<{
        id: string;
        questionText: string;
        answerText: string;
        aiSimilarityScore: number;
        aiEvaluationNotes: string;
      }>;
    }
  >;
  weights: MatchingWeights;
  auditLogs: AuditLogEntry[];
  agentRuns: Array<AgentWorkflowRun & { id: string; triggerType: string; targetId: string }>;
}

export async function fetchAdminOverview(): Promise<AdminOverviewData> {
  return apiFetch('/api/admin/overview');
}

export async function decideAdminClaim(
  claimId: string,
  payload: {
    decision: 'approve' | 'reject';
    adminNotes: string;
    handoverLocation?: string;
    scheduledTime?: string;
  },
): Promise<{ status: string; recoveryId?: string }> {
  return apiFetch(`/api/admin/claims/${encodeURIComponent(claimId)}/decision`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminMatchingWeights(
  weights: MatchingWeights,
): Promise<{ weights: MatchingWeights }> {
  return apiFetch('/api/admin/matching-weights', {
    method: 'PATCH',
    body: JSON.stringify(weights),
  });
}

export async function updateAdminItemStatus(
  type: 'lost' | 'found',
  id: string,
  status: string,
): Promise<void> {
  await apiFetch(`/api/admin/items/${type}/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function updateAdminUserRole(id: string, role: 'user' | 'admin'): Promise<void> {
  await apiFetch(`/api/admin/users/${encodeURIComponent(id)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}
