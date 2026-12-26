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
  if (!networkError && status === 200 && data?.ok && data.session) {
    return data.session
  }
  return loadOfflineSession()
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

const OFFLINE_USERS_KEY = 'accessly_offline_users_v1'
const OFFLINE_SESSION_KEY = 'accessly_offline_session_v1'

interface OfflineUserRecord {
  id: string
  name: string
  email: string
  password: string
  neighbourhood: string
  role: MemberRole
  bio: string
  phone: string
  accessibilityNeeds: string[]
  createdAt: string
}

function getDefaultOfflineUsers(): OfflineUserRecord[] {
  const now = new Date().toISOString()
  return [
    {
      id: 'offline-demo-user',
      name: DEMO_ACCOUNT.name,
      email: DEMO_ACCOUNT.email,
      password: DEMO_ACCOUNT.password,
      neighbourhood: DEMO_ACCOUNT.neighbourhood,
      role: DEMO_ACCOUNT.role,
      bio: 'Community accessibility advocate testing routes in Maplewood.',
      phone: '',
      accessibilityNeeds: ['Step-Free Routes', 'Sensory Friendly'],
      createdAt: now,
    },
    {
      id: 'offline-demo-admin',
      name: DEMO_ADMIN_ACCOUNT.name,
      email: DEMO_ADMIN_ACCOUNT.email,
      password: DEMO_ADMIN_ACCOUNT.password,
      neighbourhood: 'Maplewood',
      role: DEMO_ADMIN_ACCOUNT.role,
      bio: 'Local accessibility coordinator.',
      phone: '',
      accessibilityNeeds: [],
      createdAt: now,
    },
  ]
}

function loadOfflineUsers(): OfflineUserRecord[] {
  try {
    const raw = localStorage.getItem(OFFLINE_USERS_KEY)
    if (!raw) {
      const defaults = getDefaultOfflineUsers()
      localStorage.setItem(OFFLINE_USERS_KEY, JSON.stringify(defaults))
      return defaults
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as OfflineUserRecord[]) : getDefaultOfflineUsers()
  } catch {
    return getDefaultOfflineUsers()
  }
}

function saveOfflineUsers(users: OfflineUserRecord[]): void {
  try {
    localStorage.setItem(OFFLINE_USERS_KEY, JSON.stringify(users))
  } catch {
    // ignore storage errors
  }
}

function loadOfflineSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(OFFLINE_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthSession
    if (!parsed || typeof parsed.expiresAt !== 'number' || Date.now() > parsed.expiresAt) {
      localStorage.removeItem(OFFLINE_SESSION_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

function saveOfflineSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(OFFLINE_SESSION_KEY)
    } else {
      localStorage.setItem(OFFLINE_SESSION_KEY, JSON.stringify(session))
    }
  } catch {
    // ignore storage errors
  }
}

function buildOfflineSession(user: OfflineUserRecord, rememberMe = true): AuthSession {
  const now = Date.now()
  const ttl = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
  return {
    nonce: `offline-${now}`,
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    neighbourhood: user.neighbourhood,
    sourceOrigin: getCurrentSourceOrigin(),
    sourceVerified: true,
    issuedAt: now,
    expiresAt: now + ttl,
    rememberMe,
    backend: 'offline',
  }
}

export function registerOfflineAccount(payload: {
  name: string
  email: string
  password: string
  neighbourhood: string
  role: MemberRole
}): { ok: true; session: AuthSession } | { ok: false; error: string } {
  const email = payload.email.trim().toLowerCase()
  const users = loadOfflineUsers()
  if (users.some((u) => u.email.toLowerCase() === email)) {
    return {
      ok: false,
      error: 'An offline account with this email already exists. Switch to Sign In to continue.',
    }
  }
  const newUser: OfflineUserRecord = {
    id: `offline-${Date.now()}`,
    name: payload.name.trim(),
    email,
    password: payload.password,
    neighbourhood: payload.neighbourhood || 'Maplewood',
    role: payload.role || 'Resident',
    bio: '',
    phone: '',
    accessibilityNeeds: [],
    createdAt: new Date().toISOString(),
  }
  saveOfflineUsers([newUser, ...users])
  const session = buildOfflineSession(newUser, true)
  saveOfflineSession(session)
  return { ok: true, session }
}

export function loginOfflineDemo(kind: 'user' | 'admin' = 'user'): AuthSession {
  const users = loadOfflineUsers()
  const targetEmail = kind === 'admin' ? DEMO_ADMIN_ACCOUNT.email : DEMO_ACCOUNT.email
  const found = users.find((u) => u.email.toLowerCase() === targetEmail) ?? getDefaultOfflineUsers()[kind === 'admin' ? 1 : 0]
  const session = buildOfflineSession(found, true)
  saveOfflineSession(session)
  return session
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

  if (networkError) {
    return registerOfflineAccount(payload)
  }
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

  if (networkError) {
    const cleanEmail = email.trim().toLowerCase()
    const user = loadOfflineUsers().find((u) => u.email.toLowerCase() === cleanEmail)
    if (!user || user.password !== password) {
      return {
        ok: false,
        error: 'Incorrect email or password for local offline account.',
      }
    }
    const session = buildOfflineSession(user, rememberMe)
    saveOfflineSession(session)
    return { ok: true, session }
  }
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
  saveOfflineSession(null)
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
  const offlineSess = loadOfflineSession()
  if (offlineSess?.backend === 'offline') {
    const user = loadOfflineUsers().find((u) => u.id === offlineSess.userId)
    if (user) {
      return {
        ok: true,
        profile: {
          userId: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          neighbourhood: user.neighbourhood,
          bio: user.bio,
          phone: user.phone,
          accessibilityNeeds: user.accessibilityNeeds,
          sourceVerified: true,
          verificationMethod: 'Local Offline Mode',
          createdAt: user.createdAt,
          lastLoginAt: new Date(offlineSess.issuedAt).toISOString(),
        },
        stats: {
          submittedCount: 0,
          pendingCount: 0,
          inProgressCount: 0,
          resolvedCount: 0,
          bookmarksCount: 0,
          commentsCount: 0,
          discussionsCount: 0,
        },
      }
    }
  }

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
  const offlineSess = loadOfflineSession()
  if (offlineSess?.backend === 'offline') {
    const users = loadOfflineUsers()
    const idx = users.findIndex((u) => u.id === offlineSess.userId)
    if (idx !== -1) {
      const updatedUser: OfflineUserRecord = {
        ...users[idx],
        name: payload.name,
        neighbourhood: payload.neighbourhood,
        role: users[idx].role === 'Administrator' ? 'Administrator' : payload.role,
        bio: payload.bio,
        phone: payload.phone,
        accessibilityNeeds: payload.accessibilityNeeds,
      }
      users[idx] = updatedUser
      saveOfflineUsers(users)
      const nextSession = buildOfflineSession(updatedUser, offlineSess.rememberMe)
      saveOfflineSession(nextSession)
      return {
        ok: true,
        session: nextSession,
        profile: {
          userId: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          role: updatedUser.role,
          neighbourhood: updatedUser.neighbourhood,
          bio: updatedUser.bio,
          phone: updatedUser.phone,
          accessibilityNeeds: updatedUser.accessibilityNeeds,
          sourceVerified: true,
          verificationMethod: 'Local Offline Mode',
          createdAt: updatedUser.createdAt,
          lastLoginAt: new Date(nextSession.issuedAt).toISOString(),
        },
      }
    }
  }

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
  const offlineSess = loadOfflineSession()
  if (offlineSess?.backend === 'offline') {
    const users = loadOfflineUsers()
    const idx = users.findIndex((u) => u.id === offlineSess.userId)
    if (idx !== -1) {
      if (users[idx].password !== payload.currentPassword) {
        return { ok: false, error: 'Current password is incorrect.' }
      }
      users[idx] = { ...users[idx], password: payload.newPassword }
      saveOfflineUsers(users)
      return { ok: true }
    }
  }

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
