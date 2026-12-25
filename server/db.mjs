import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
export const DB_PATH = join(__dirname, 'data', 'accessly.db')
export const PBKDF2_ITERATIONS = 100_000
export const MAX_FAILED_ATTEMPTS = 5
export const LOCKOUT_MS = 30_000

export const DEMO_USER = {
  id: 'usr-demo-maya',
  name: 'Maya Rivera',
  email: 'maya@accessly.org',
  password: 'Accessly@2026',
  neighbourhood: 'Maplewood',
  role: 'Accessibility Advocate',
}

export const DEMO_ADMIN = {
  id: 'usr-demo-admin',
  name: 'Jordan Hayes',
  email: 'admin@accessly.org',
  password: 'Admin@2026',
  neighbourhood: 'Maplewood',
  role: 'Administrator',
}

mkdirSync(dirname(DB_PATH), { recursive: true })

export const db = new DatabaseSync(DB_PATH)

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    neighbourhood TEXT NOT NULL,
    role TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    salt_hex TEXT NOT NULL,
    iterations INTEGER NOT NULL,
    source_verified INTEGER NOT NULL DEFAULT 0,
    verified_at TEXT,
    auth_source TEXT NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    nonce TEXT NOT NULL,
    user_id TEXT NOT NULL,
    source_origin TEXT NOT NULL,
    remember_me INTEGER NOT NULL DEFAULT 0,
    issued_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS verification_codes (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE,
    code TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    email TEXT NOT NULL,
    event TEXT NOT NULL,
    origin TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_verification_email ON verification_codes(email);
  CREATE INDEX IF NOT EXISTS idx_audit_email ON auth_audit_log(email);
`)

export function generateHex(byteLength = 16) {
  return randomBytes(byteLength).toString('hex')
}

export function hashPassword(password, saltHex, iterations = PBKDF2_ITERATIONS) {
  const salt = Buffer.from(saltHex, 'hex')
  return pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex')
}

export function verifyPassword(password, saltHex, storedHash, iterations) {
  const candidate = Buffer.from(hashPassword(password, saltHex, iterations), 'hex')
  const expected = Buffer.from(storedHash, 'hex')
  if (candidate.length !== expected.length) return false
  return timingSafeEqual(candidate, expected)
}

export function logAuthEvent({ userId = null, email, event, origin }) {
  db.prepare(
    `INSERT INTO auth_audit_log (user_id, email, event, origin, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(userId, email.toLowerCase(), event, origin, new Date().toISOString())
}

function seedUserIfMissing(account, defaultOrigin) {
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(account.email)
  if (existing) return

  const saltHex = generateHex(16)
  const passwordHash = hashPassword(account.password, saltHex, PBKDF2_ITERATIONS)
  const now = new Date().toISOString()

  db.prepare(
    `INSERT INTO users
      (id, name, email, neighbourhood, role, password_hash, salt_hex, iterations, source_verified, verified_at, auth_source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
  ).run(
    account.id,
    account.name,
    account.email,
    account.neighbourhood,
    account.role,
    passwordHash,
    saltHex,
    PBKDF2_ITERATIONS,
    now,
    defaultOrigin,
    now,
  )

  logAuthEvent({
    userId: account.id,
    email: account.email,
    event: account.role === 'Administrator' ? 'ADMIN_ACCOUNT_SEEDED' : 'ACCOUNT_SEEDED',
    origin: defaultOrigin,
  })
}

// Seed default demo user and administrator accounts if missing
export function seedDemoAccount(defaultOrigin = 'http://localhost:5173') {
  seedUserIfMissing(DEMO_USER, defaultOrigin)
  seedUserIfMissing(DEMO_ADMIN, defaultOrigin)
}

export function cleanupExpiredRows() {
  const now = Date.now()
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
  db.prepare('DELETE FROM verification_codes WHERE expires_at <= ? OR used = 1').run(now)
}

seedDemoAccount()
cleanupExpiredRows()
