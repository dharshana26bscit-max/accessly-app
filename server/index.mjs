import { randomInt } from 'node:crypto'
import { createServer } from 'node:http'
import {
  DB_PATH,
  LOCKOUT_MS,
  MAX_FAILED_ATTEMPTS,
  PBKDF2_ITERATIONS,
  cleanupExpiredRows,
  db,
  generateHex,
  hashPassword,
  logAuthEvent,
  verifyPassword,
} from './db.mjs'

const PORT = Number(process.env.PORT || 3001)
const HOST = process.env.HOST || '127.0.0.1'
const COOKIE_NAME = 'accessly_session'
const SESSION_SHORT_MS = 2 * 60 * 60 * 1000 // 2 hours
const SESSION_REMEMBER_MS = 7 * 24 * 60 * 60 * 1000 // 7 days
const OTP_EXPIRY_MS = 3 * 60 * 1000 // 3 minutes
const MAX_BODY_BYTES = 16 * 1024

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ALLOWED_ROLES = new Set([
  'Resident',
  'Accessibility Advocate',
  'Caregiver',
  'Local Venue',
])
const ALLOWED_AREAS = new Set(['Maplewood', 'Riverside', 'Oakridge'])

function getRequestOrigin(req) {
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin.length > 0) return origin
  const host = req.headers.host || `${HOST}:${PORT}`
  return `http://${host}`
}

function setSecurityHeaders(res, reqOrigin) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (reqOrigin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Vary', 'Origin')
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(body)
}

function parseCookies(header) {
  const result = {}
  if (!header || typeof header !== 'string') return result
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    result[key] = decodeURIComponent(val)
  }
  return result
}

function extractSessionToken(req) {
  const auth = req.headers.authorization
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim()
  }
  const cookies = parseCookies(req.headers.cookie)
  return cookies[COOKIE_NAME] || null
}

function buildSessionCookie(token, maxAgeSeconds) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}`
}

function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('INVALID_JSON'))
      }
    })
    req.on('error', reject)
  })
}

function toPublicSession(row) {
  return {
    nonce: row.nonce,
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    neighbourhood: row.neighbourhood,
    sourceOrigin: row.source_origin,
    sourceVerified: Boolean(row.source_verified),
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
    rememberMe: Boolean(row.remember_me),
    backend: 'sqlite',
  }
}

function createDbSession(user, origin, rememberMe) {
  const token = `acc_${generateHex(24)}`
  const nonce = generateHex(12)
  const now = Date.now()
  const durationMs = rememberMe ? SESSION_REMEMBER_MS : SESSION_SHORT_MS
  const expiresAt = now + durationMs

  db.prepare(
    `INSERT INTO sessions (token, nonce, user_id, source_origin, remember_me, issued_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(token, nonce, user.id, origin, rememberMe ? 1 : 0, now, expiresAt)

  return {
    token,
    maxAgeSeconds: Math.floor(durationMs / 1000),
    session: {
      nonce,
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      neighbourhood: user.neighbourhood,
      sourceOrigin: origin,
      sourceVerified: Boolean(user.source_verified),
      issuedAt: now,
      expiresAt,
      rememberMe: Boolean(rememberMe),
      backend: 'sqlite',
    },
  }
}

function lookupActiveSession(req) {
  cleanupExpiredRows()
  const token = extractSessionToken(req)
  if (!token) return null

  const row = db
    .prepare(
      `SELECT s.token, s.nonce, s.user_id, s.source_origin, s.remember_me, s.issued_at, s.expires_at,
              u.name, u.email, u.role, u.neighbourhood, u.source_verified
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`,
    )
    .get(token)

  if (!row) return null
  if (Date.now() > row.expires_at) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
    return null
  }
  return row
}

function evaluatePasswordBasic(password) {
  if (typeof password !== 'string' || password.length < 8) return false
  let classes = 0
  if (/[a-z]/.test(password)) classes++
  if (/[A-Z]/.test(password)) classes++
  if (/\d/.test(password)) classes++
  if (/[^A-Za-z0-9]/.test(password)) classes++
  return classes >= 2
}

const server = createServer(async (req, res) => {
  const origin = getRequestOrigin(req)
  setSecurityHeaders(res, req.headers.origin)

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`)
  const { pathname } = url

  try {
    // 1. Health check
    if (req.method === 'GET' && pathname === '/api/health') {
      cleanupExpiredRows()
      const usersCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count
      const sessionsCount = db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count
      sendJson(res, 200, {
        ok: true,
        database: 'sqlite',
        dbFile: 'server/data/accessly.db',
        usersCount,
        sessionsCount,
        serverTime: new Date().toISOString(),
      })
      return
    }

    // 2. Get current session from HttpOnly cookie
    if (req.method === 'GET' && pathname === '/api/auth/session') {
      const row = lookupActiveSession(req)
      if (!row) {
        sendJson(res, 401, { ok: false, error: 'No active session' })
        return
      }
      sendJson(res, 200, { ok: true, session: toPublicSession(row) })
      return
    }

    // 3. Request 6-digit source verification code (stored in SQLite)
    if (req.method === 'POST' && pathname === '/api/auth/request-code') {
      const body = await readJsonBody(req)
      const email = String(body.email || '').trim().toLowerCase()

      if (!EMAIL_RE.test(email)) {
        sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' })
        return
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
      if (existing) {
        sendJson(res, 409, {
          ok: false,
          error: 'An account with this email already exists. Switch to Sign In to continue.',
        })
        return
      }

      cleanupExpiredRows()
      // Invalidate any previous unused codes for this email
      db.prepare('UPDATE verification_codes SET used = 1 WHERE email = ? AND used = 0').run(email)

      const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      const id = `otp-${generateHex(8)}`
      const expiresAt = Date.now() + OTP_EXPIRY_MS
      db.prepare(
        `INSERT INTO verification_codes (id, email, code, expires_at, used, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`,
      ).run(id, email, code, expiresAt, new Date().toISOString())

      logAuthEvent({ email, event: 'VERIFICATION_CODE_ISSUED', origin })
      console.log(`[Accessly Auth] Verification code for ${email}: ${code} (expires in 180s)`)

      sendJson(res, 200, {
        ok: true,
        expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
        // Returned for local demo UX since no SMTP email provider is configured
        demoCode: code,
      })
      return
    }

    // 4. Register new user + verify OTP + create SQLite session
    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req)
      const name = String(body.name || '').trim()
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      const neighbourhood = String(body.neighbourhood || 'Maplewood')
      const role = String(body.role || 'Resident')
      const code = String(body.code || '').replace(/\D/g, '')

      if (name.length < 2) {
        sendJson(res, 400, { ok: false, error: 'Please enter your full name.' })
        return
      }
      if (!EMAIL_RE.test(email)) {
        sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' })
        return
      }
      if (!evaluatePasswordBasic(password)) {
        sendJson(res, 400, {
          ok: false,
          error: 'Password must be at least 8 characters and mix letters, numbers, or symbols.',
        })
        return
      }
      if (!ALLOWED_AREAS.has(neighbourhood)) {
        sendJson(res, 400, { ok: false, error: 'Invalid neighbourhood selected.' })
        return
      }
      if (!ALLOWED_ROLES.has(role)) {
        sendJson(res, 400, { ok: false, error: 'Invalid community role selected.' })
        return
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
      if (existing) {
        sendJson(res, 409, {
          ok: false,
          error: 'An account with this email already exists. Try signing in instead.',
        })
        return
      }

      const otpRow = db
        .prepare(
          `SELECT id, code, expires_at FROM verification_codes
           WHERE email = ? AND used = 0
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(email)

      if (!otpRow) {
        sendJson(res, 400, {
          ok: false,
          error: 'No active verification code found. Request a new code to continue.',
        })
        return
      }
      if (Date.now() > otpRow.expires_at) {
        db.prepare('UPDATE verification_codes SET used = 1 WHERE id = ?').run(otpRow.id)
        sendJson(res, 400, {
          ok: false,
          error: 'That verification code expired. Send a new code and try again.',
        })
        return
      }
      if (otpRow.code !== code) {
        logAuthEvent({ email, event: 'OTP_MISMATCH', origin })
        sendJson(res, 400, {
          ok: false,
          error: 'That 6-digit verification code does not match.',
        })
        return
      }

      // Mark OTP used, create user, create session
      db.prepare('UPDATE verification_codes SET used = 1 WHERE id = ?').run(otpRow.id)

      const userId = `usr-${generateHex(8)}`
      const saltHex = generateHex(16)
      const passwordHash = hashPassword(password, saltHex, PBKDF2_ITERATIONS)
      const nowIso = new Date().toISOString()

      db.prepare(
        `INSERT INTO users
          (id, name, email, neighbourhood, role, password_hash, salt_hex, iterations, source_verified, verified_at, auth_source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      ).run(
        userId,
        name,
        email,
        neighbourhood,
        role,
        passwordHash,
        saltHex,
        PBKDF2_ITERATIONS,
        nowIso,
        origin,
        nowIso,
      )

      const user = {
        id: userId,
        name,
        email,
        neighbourhood,
        role,
        source_verified: 1,
      }
      const { token, maxAgeSeconds, session } = createDbSession(user, origin, true)

      logAuthEvent({ userId, email, event: 'ACCOUNT_REGISTERED_VERIFIED', origin })

      sendJson(
        res,
        201,
        { ok: true, session },
        { 'Set-Cookie': buildSessionCookie(token, maxAgeSeconds) },
      )
      return
    }

    // 5. Login with PBKDF2 + timing-safe compare + DB lockout
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req)
      const email = String(body.email || '').trim().toLowerCase()
      const password = String(body.password || '')
      const rememberMe = Boolean(body.rememberMe)

      if (!EMAIL_RE.test(email) || !password) {
        sendJson(res, 400, { ok: false, error: 'Enter a valid email and password.' })
        return
      }

      const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
      if (!user) {
        logAuthEvent({ email, event: 'LOGIN_FAILED_UNKNOWN_EMAIL', origin })
        sendJson(res, 401, { ok: false, error: 'Incorrect email or password.' })
        return
      }

      if (user.locked_until && user.locked_until > Date.now()) {
        const lockedSeconds = Math.ceil((user.locked_until - Date.now()) / 1000)
        sendJson(res, 429, {
          ok: false,
          error: `Account temporarily locked for ${lockedSeconds}s after repeated failed attempts.`,
          lockedSeconds,
        })
        return
      }

      const valid = verifyPassword(password, user.salt_hex, user.password_hash, user.iterations)
      if (!valid) {
        const nextAttempts = (user.failed_attempts || 0) + 1
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          const lockedUntil = Date.now() + LOCKOUT_MS
          db.prepare('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?').run(
            lockedUntil,
            user.id,
          )
          const lockedSeconds = Math.ceil(LOCKOUT_MS / 1000)
          logAuthEvent({ userId: user.id, email, event: 'ACCOUNT_LOCKED', origin })
          sendJson(res, 429, {
            ok: false,
            error: `Account temporarily locked for ${lockedSeconds}s after repeated failed attempts.`,
            lockedSeconds,
          })
          return
        }

        db.prepare('UPDATE users SET failed_attempts = ?, locked_until = NULL WHERE id = ?').run(
          nextAttempts,
          user.id,
        )
        logAuthEvent({ userId: user.id, email, event: 'LOGIN_FAILED_PASSWORD', origin })
        sendJson(res, 401, {
          ok: false,
          error: `Incorrect email or password (${MAX_FAILED_ATTEMPTS - nextAttempts} tries left).`,
        })
        return
      }

      db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(
        user.id,
      )

      const { token, maxAgeSeconds, session } = createDbSession(user, origin, rememberMe)
      logAuthEvent({ userId: user.id, email, event: 'LOGIN_SUCCESS', origin })

      sendJson(
        res,
        200,
        { ok: true, session },
        { 'Set-Cookie': buildSessionCookie(token, maxAgeSeconds) },
      )
      return
    }

    // 6. Logout and revoke session in SQLite
    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      const row = lookupActiveSession(req)
      if (row) {
        db.prepare('DELETE FROM sessions WHERE token = ?').run(row.token)
        logAuthEvent({ userId: row.user_id, email: row.email, event: 'LOGOUT', origin })
      }
      sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() })
      return
    }

    // 7. Authenticated security audit log from SQLite
    if (req.method === 'GET' && pathname === '/api/auth/audit-log') {
      const row = lookupActiveSession(req)
      if (!row) {
        sendJson(res, 401, { ok: false, error: 'Authentication required' })
        return
      }
      const events = db
        .prepare(
          `SELECT id, event, origin, created_at
           FROM auth_audit_log
           WHERE user_id = ? OR email = ?
           ORDER BY id DESC LIMIT 12`,
        )
        .all(row.user_id, row.email.toLowerCase())

      sendJson(res, 200, { ok: true, events })
      return
    }

    sendJson(res, 404, { ok: false, error: 'Endpoint not found' })
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { ok: false, error: 'Request body too large' })
      return
    }
    if (err instanceof Error && err.message === 'INVALID_JSON') {
      sendJson(res, 400, { ok: false, error: 'Malformed JSON body' })
      return
    }
    console.error('[Accessly API Error]', err)
    sendJson(res, 500, { ok: false, error: 'Internal server error' })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[Accessly API] Listening on http://${HOST}:${PORT}`)
  console.log(`[Accessly DB]  SQLite database ready at ${DB_PATH}`)
  console.log(`[Accessly Auth] Seeded demo user: maya@accessly.org / Accessly@2026`)
})

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
