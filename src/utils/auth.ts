import type {
  AdminOverviewStats,
  AdminUserRecord,
  AuthAuditEvent,
  AuthSession,
  BackendHealth,
  MemberRole,
  UserProfile,
  UserProfileStats,
} from '../types'

export const DEMO_ACCOUNT = {
  name: 'Maya Rivera',
  email: 'maya@accessly.org',
  password: 'Accessly@2026',
  neighbourhood: 'Maplewood',
  role: 'Accessibility Advocate' as MemberRole,
}

export const DEMO_ADMIN_ACCOUNT = {
  name: 'Jordan Hayes',
  email: 'admin@accessly.org',
  password: 'Admin@2026',
  neighbourhood: 'Maplewood',
  role: 'Administrator' as MemberRole,
}

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '/api'
const OFFLINE_ERROR =
  'Cannot reach the Accessly backend server. Run "npm run dev:full" (or "npm run server") to connect to SQLite.'

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ status: number; data: T | null; networkError: boolean }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
      ...options,
    })
    let data: T | null = null
    try {
      data = (await res.json()) as T
    } catch {
      data = null
    }
    return { status: res.status, data, networkError: false }
  } catch {
    return { status: 0, data: null, networkError: true }
  }
}

export function getCurrentSourceOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return 'http://localhost:5173'
}

export async function checkBackendHealth(): Promise<BackendHealth | null> {
  const { status, data, networkError } = await apiRequest<BackendHealth>('/health', {
    method: 'GET',
  })
  if (networkError || status !== 200 || !data?.ok) return null
  return data
}

export async function fetchCurrentSession(): Promise<AuthSession | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    session?: AuthSession
  }>('/auth/session', { method: 'GET' })
  if (networkError || status !== 200 || !data?.ok || !data.session) return null
  return data.session
}

export async function requestVerificationCode(
  email: string,
): Promise<
  | { ok: true; expiresInSeconds: number; demoCode: string }
  | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    expiresInSeconds?: number
    demoCode?: string
    error?: string
  }>('/auth/request-code', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.demoCode) {
    return { ok: false, error: data?.error ?? 'Could not issue verification code.' }
  }
  return {
    ok: true,
    expiresInSeconds: data.expiresInSeconds ?? 180,
    demoCode: data.demoCode,
  }
}

export async function registerWithBackend(payload: {
  name: string
  email: string
  password: string
  neighbourhood: string
  role: MemberRole
  code: string
}): Promise<
  | { ok: true; session: AuthSession }
  | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    session?: AuthSession
    error?: string
  }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.session) {
    return { ok: false, error: data?.error ?? 'Registration failed. Please try again.' }
  }
  return { ok: true, session: data.session }
}

export async function loginWithBackend(
  email: string,
  password: string,
  rememberMe: boolean,
): Promise<
  | { ok: true; session: AuthSession }
  | { ok: false; error: string; lockedSeconds?: number }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    session?: AuthSession
    error?: string
    lockedSeconds?: number
  }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, rememberMe }),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.session) {
    return {
      ok: false,
      error: data?.error ?? 'Incorrect email or password.',
      lockedSeconds: data?.lockedSeconds,
    }
  }
  return { ok: true, session: data.session }
}

export async function logoutFromBackend(): Promise<void> {
  await apiRequest('/auth/logout', { method: 'POST' })
}

export async function fetchAuthAuditLog(): Promise<AuthAuditEvent[]> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    events?: AuthAuditEvent[]
  }>('/auth/audit-log', { method: 'GET' })
  if (networkError || status !== 200 || !data?.ok || !Array.isArray(data.events)) {
    return []
  }
  return data.events
}

// =====================================================
// ADMIN RBAC API CLIENT
// =====================================================

export async function fetchAdminOverview(): Promise<
  { ok: true; stats: AdminOverviewStats } | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    stats?: AdminOverviewStats
    error?: string
  }>('/admin/overview', { method: 'GET' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.stats) {
    return { ok: false, error: data?.error ?? 'Could not load admin overview.' }
  }
  return { ok: true, stats: data.stats }
}

export async function fetchAdminUsers(): Promise<
  { ok: true; users: AdminUserRecord[] } | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    users?: AdminUserRecord[]
    error?: string
  }>('/admin/users', { method: 'GET' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !Array.isArray(data.users)) {
    return { ok: false, error: data?.error ?? 'Could not load user directory.' }
  }
  return { ok: true, users: data.users }
}

export async function fetchAdminAuditLog(): Promise<
  { ok: true; events: AuthAuditEvent[] } | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    events?: AuthAuditEvent[]
    error?: string
  }>('/admin/audit-log', { method: 'GET' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !Array.isArray(data.events)) {
    return { ok: false, error: data?.error ?? 'Could not load audit log.' }
  }
  return { ok: true, events: data.events }
}

export async function adminToggleVerify(
  userId: string,
): Promise<{ ok: true; sourceVerified: boolean } | { ok: false; error: string }> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    sourceVerified?: boolean
    error?: string
  }>(`/admin/users/${encodeURIComponent(userId)}/verify`, { method: 'POST' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Failed to update verification status.' }
  }
  return { ok: true, sourceVerified: Boolean(data.sourceVerified) }
}

export async function adminUnlockUser(
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await apiRequest<{ ok: boolean; error?: string }>(
    `/admin/users/${encodeURIComponent(userId)}/unlock`,
    { method: 'POST' },
  )
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Failed to unlock account.' }
  }
  return { ok: true }
}

export async function adminRevokeSessions(
  userId: string,
): Promise<{ ok: true; revoked: number } | { ok: false; error: string }> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    revoked?: number
    error?: string
  }>(`/admin/users/${encodeURIComponent(userId)}/revoke-sessions`, { method: 'POST' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Failed to revoke sessions.' }
  }
  return { ok: true, revoked: data.revoked ?? 0 }
}

export async function adminUpdateUserRole(
  userId: string,
  role: MemberRole,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await apiRequest<{ ok: boolean; error?: string }>(
    `/admin/users/${encodeURIComponent(userId)}/role`,
    { method: 'POST', body: JSON.stringify({ role }) },
  )
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Failed to update user role.' }
  }
  return { ok: true }
}

export async function adminDeleteUser(
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await apiRequest<{ ok: boolean; error?: string }>(
    `/admin/users/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  )
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Failed to delete user.' }
  }
  return { ok: true }
}

export async function fetchUserProfile(): Promise<
  | { ok: true; profile: UserProfile; stats: UserProfileStats }
  | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    profile?: UserProfile
    stats?: UserProfileStats
    error?: string
  }>('/profile', { method: 'GET' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.profile || !data.stats) {
    return { ok: false, error: data?.error ?? 'Could not load your profile.' }
  }
  return { ok: true, profile: data.profile, stats: data.stats }
}

export async function updateUserProfile(payload: {
  name: string
  neighbourhood: string
  role: MemberRole
  bio: string
  phone: string
  accessibilityNeeds: string[]
}): Promise<
  | { ok: true; session: AuthSession; profile: UserProfile }
  | { ok: false; error: string }
> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    session?: AuthSession
    profile?: UserProfile
    error?: string
  }>('/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.session || !data.profile) {
    return { ok: false, error: data?.error ?? 'Could not update your profile.' }
  }
  return { ok: true, session: data.session, profile: data.profile }
}

export async function changeUserPassword(payload: {
  currentPassword: string
  newPassword: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    error?: string
  }>('/profile/password', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Could not update password.' }
  }
  return { ok: true }
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4
  label: string
  checks: {
    length: boolean
    upper: boolean
    lower: boolean
    number: boolean
    symbol: boolean
  }
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    number: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  }
  const met = Object.values(checks).filter(Boolean).length
  const score = (
    password.length === 0 ? 0 : met >= 5 ? 4 : met >= 4 ? 3 : met >= 3 ? 2 : 1
  ) as 0 | 1 | 2 | 3 | 4
  const label =
    score === 0
      ? 'Enter a password'
      : score === 1
        ? 'Weak'
        : score === 2
          ? 'Fair'
          : score === 3
            ? 'Good'
            : 'Strong'
  return { score, label, checks }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'AC'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function formatSessionExpiry(expiresAt: number): string {
  const diffMs = expiresAt - Date.now()
  if (diffMs <= 0) return 'Expired'
  const hours = Math.floor(diffMs / (60 * 60 * 1000))
  const days = Math.floor(hours / 24)
  if (days >= 1) return `${days}d ${hours % 24}h left`
  if (hours >= 1) return `${hours}h left`
  const mins = Math.max(1, Math.ceil(diffMs / (60 * 1000)))
  return `${mins}m left`
}
