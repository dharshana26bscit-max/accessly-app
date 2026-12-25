import type { AuthSession, AuthUser, MemberRole } from '../types'

const USERS_KEY = 'accessly_auth_users_v1'
const SESSION_KEY = 'accessly_auth_session_v1'
const ATTEMPTS_KEY = 'accessly_auth_attempts_v1'
const PBKDF2_ITERATIONS = 100_000
const MAX_FAILED_ATTEMPTS = 5
const LOCKOUT_MS = 30_000

const SESSION_DURATION_SHORT_MS = 2 * 60 * 60 * 1000 // 2 hours
const SESSION_DURATION_REMEMBER_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export const DEMO_ACCOUNT = {
  name: 'Maya Rivera',
  email: 'maya@accessly.org',
  password: 'Accessly@2026',
  neighbourhood: 'Maplewood',
  role: 'Accessibility Advocate' as MemberRole,
}

interface FailedAttemptState {
  count: number
  lockedUntil: number | null
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function getCurrentSourceOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return 'local://accessly'
}

export function generateRandomHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength)
  crypto.getRandomValues(arr)
  return bytesToHex(arr)
}

export function generateVerificationCode(): string {
  const arr = new Uint32Array(1)
  crypto.getRandomValues(arr)
  return String(arr[0] % 1_000_000).padStart(6, '0')
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Derives a password hash using Web Crypto PBKDF2-HMAC-SHA-256.
 * Plaintext passwords are never persisted to storage.
 */
export async function hashPassword(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS,
): Promise<string> {
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )
  const saltBytes = hexToBytes(saltHex)
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  )
  return bytesToHex(new Uint8Array(derivedBits))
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

function readUsers(): AuthUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as AuthUser[]) : []
  } catch {
    return []
  }
}

function writeUsers(users: AuthUser[]): void {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users))
  } catch {
    // Ignore quota errors
  }
}

function readAttempts(): Record<string, FailedAttemptState> {
  try {
    const raw = localStorage.getItem(ATTEMPTS_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, FailedAttemptState>
  } catch {
    return {}
  }
}

function writeAttempts(map: Record<string, FailedAttemptState>): void {
  try {
    localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage errors
  }
}

export function getLockoutRemainingSeconds(email: string): number {
  const key = email.trim().toLowerCase()
  const entry = readAttempts()[key]
  if (!entry?.lockedUntil) return 0
  const remaining = entry.lockedUntil - Date.now()
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0
}

function recordFailedAttempt(email: string): { count: number; lockedSeconds: number } {
  const key = email.trim().toLowerCase()
  const map = readAttempts()
  const prev = map[key] ?? { count: 0, lockedUntil: null }
  const count = prev.count + 1
  if (count >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = Date.now() + LOCKOUT_MS
    map[key] = { count: 0, lockedUntil }
    writeAttempts(map)
    return { count: MAX_FAILED_ATTEMPTS, lockedSeconds: Math.ceil(LOCKOUT_MS / 1000) }
  }
  map[key] = { count, lockedUntil: null }
  writeAttempts(map)
  return { count, lockedSeconds: 0 }
}

function clearFailedAttempts(email: string): void {
  const key = email.trim().toLowerCase()
  const map = readAttempts()
  if (map[key]) {
    delete map[key]
    writeAttempts(map)
  }
}

export async function ensureSeedUser(): Promise<void> {
  const users = readUsers()
  if (users.some((u) => u.email.toLowerCase() === DEMO_ACCOUNT.email)) return
  const saltHex = generateRandomHex(16)
  const passwordHash = await hashPassword(DEMO_ACCOUNT.password, saltHex, PBKDF2_ITERATIONS)
  const now = new Date().toISOString()
  users.push({
    id: 'usr-demo-maya',
    name: DEMO_ACCOUNT.name,
    email: DEMO_ACCOUNT.email,
    neighbourhood: DEMO_ACCOUNT.neighbourhood,
    role: DEMO_ACCOUNT.role,
    passwordHash,
    saltHex,
    iterations: PBKDF2_ITERATIONS,
    sourceVerified: true,
    verifiedAt: now,
    createdAt: now,
    authSource: getCurrentSourceOrigin(),
  })
  writeUsers(users)
}

export function emailExists(email: string): boolean {
  const normalized = email.trim().toLowerCase()
  return readUsers().some((u) => u.email.toLowerCase() === normalized)
}

export async function registerUser(payload: {
  name: string
  email: string
  password: string
  neighbourhood: string
  role: MemberRole
  sourceVerified: boolean
}): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const normalizedEmail = payload.email.trim().toLowerCase()
  const users = readUsers()
  if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    return { ok: false, error: 'An account with this email already exists. Try signing in instead.' }
  }

  const saltHex = generateRandomHex(16)
  const passwordHash = await hashPassword(payload.password, saltHex, PBKDF2_ITERATIONS)
  const now = new Date().toISOString()

  const user: AuthUser = {
    id: `usr-${generateRandomHex(8)}`,
    name: payload.name.trim(),
    email: normalizedEmail,
    neighbourhood: payload.neighbourhood,
    role: payload.role,
    passwordHash,
    saltHex,
    iterations: PBKDF2_ITERATIONS,
    sourceVerified: payload.sourceVerified,
    verifiedAt: payload.sourceVerified ? now : undefined,
    createdAt: now,
    authSource: getCurrentSourceOrigin(),
  }

  writeUsers([user, ...users])
  return { ok: true, user }
}

export async function authenticateUser(
  email: string,
  password: string,
): Promise<
  | { ok: true; user: AuthUser }
  | { ok: false; error: string; lockedSeconds?: number }
> {
  const normalizedEmail = email.trim().toLowerCase()
  const lockedSeconds = getLockoutRemainingSeconds(normalizedEmail)
  if (lockedSeconds > 0) {
    return {
      ok: false,
      error: `Too many failed attempts. Please wait ${lockedSeconds}s before trying again.`,
      lockedSeconds,
    }
  }

  const user = readUsers().find((u) => u.email.toLowerCase() === normalizedEmail)
  if (!user) {
    const attempt = recordFailedAttempt(normalizedEmail)
    if (attempt.lockedSeconds > 0) {
      return {
        ok: false,
        error: `Account temporarily locked for ${attempt.lockedSeconds}s after repeated failed attempts.`,
        lockedSeconds: attempt.lockedSeconds,
      }
    }
    return {
      ok: false,
      error: `No matching account or incorrect password (${MAX_FAILED_ATTEMPTS - attempt.count} tries left).`,
    }
  }

  const candidateHash = await hashPassword(password, user.saltHex, user.iterations)
  if (!constantTimeEqual(candidateHash, user.passwordHash)) {
    const attempt = recordFailedAttempt(normalizedEmail)
    if (attempt.lockedSeconds > 0) {
      return {
        ok: false,
        error: `Account temporarily locked for ${attempt.lockedSeconds}s after repeated failed attempts.`,
        lockedSeconds: attempt.lockedSeconds,
      }
    }
    return {
      ok: false,
      error: `Incorrect email or password (${MAX_FAILED_ATTEMPTS - attempt.count} tries left).`,
    }
  }

  clearFailedAttempts(normalizedEmail)
  return { ok: true, user }
}

export function createSession(user: AuthUser, rememberMe: boolean): AuthSession {
  const now = Date.now()
  const session: AuthSession = {
    token: `acc_${generateRandomHex(24)}`,
    nonce: generateRandomHex(12),
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    neighbourhood: user.neighbourhood,
    sourceOrigin: getCurrentSourceOrigin(),
    sourceVerified: user.sourceVerified,
    issuedAt: now,
    expiresAt: now + (rememberMe ? SESSION_DURATION_REMEMBER_MS : SESSION_DURATION_SHORT_MS),
    rememberMe,
  }

  try {
    localStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(SESSION_KEY)
    const target = rememberMe ? localStorage : sessionStorage
    target.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage errors
  }

  return session
}

export function loadValidSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as AuthSession
    if (!session?.token || !session?.sourceOrigin || !session?.expiresAt) {
      clearSession()
      return null
    }
    // Verify session hasn't expired and matches the current source origin
    if (Date.now() > session.expiresAt) {
      clearSession()
      return null
    }
    if (session.sourceOrigin !== getCurrentSourceOrigin()) {
      clearSession()
      return null
    }
    return session
  } catch {
    return null
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // Ignore storage errors
  }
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
