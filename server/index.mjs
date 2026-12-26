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
const MAX_BODY_BYTES = 2 * 1024 * 1024 // Allows up to 4 compressed photo attachments
const MAX_PHOTOS_PER_SUBMISSION = 4
const MAX_SINGLE_PHOTO_CHARS = 360_000
const PHOTO_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ALLOWED_ROLES = new Set([
  'Resident',
  'Accessibility Advocate',
  'Caregiver',
  'Local Venue',
])
const ALL_ADMIN_ASSIGNABLE_ROLES = new Set([...ALLOWED_ROLES, 'Administrator'])
const ALLOWED_AREAS = new Set(['Maplewood', 'Riverside', 'Oakridge'])
const ALLOWED_DISCUSSION_TOPICS = new Set([
  'Ramps & Entrances',
  'Sidewalks & Paths',
  'Public Transit',
  'Sensory & Quiet',
  'Visual & Braille',
  'Restrooms & Seating',
  'Community Events',
  'Policy & Ideas',
])

function toDiscussionReplyDto(row) {
  return {
    id: row.id,
    discussionId: row.discussion_id,
    userId: row.user_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    body: row.body,
    isOfficial: Boolean(row.is_official),
    upvotes: row.upvotes,
    createdAt: row.created_at,
  }
}

function toDiscussionDto(row, includeReplies = false) {
  const replyCount = db
    .prepare('SELECT COUNT(*) AS c FROM discussion_replies WHERE discussion_id = ?')
    .get(row.id).c
  const base = {
    id: row.id,
    userId: row.user_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    title: row.title,
    body: row.body,
    topic: row.topic,
    neighbourhood: row.neighbourhood,
    tags: safeParseTags(row.tags_json),
    upvotes: row.upvotes,
    pinned: Boolean(row.pinned),
    replyCount,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
  if (includeReplies) {
    const replies = db
      .prepare(
        `SELECT * FROM discussion_replies
         WHERE discussion_id = ?
         ORDER BY created_at ASC`,
      )
      .all(row.id)
      .map(toDiscussionReplyDto)
    return { ...base, replies }
  }
  return base
}
const ALLOWED_SUB_TYPES = new Set(['feedback', 'complaint'])
const ALLOWED_ISSUE_SUBTYPES = new Set([
  'damaged_footpath',
  'blocked_pathway',
  'accessibility_problem',
])
const ALLOWED_SEVERITIES = new Set(['low', 'medium', 'high', 'critical'])
const ALLOWED_SUB_STATUSES = new Set(['pending', 'in_progress', 'resolved', 'rejected'])
const ALLOWED_SUB_CATEGORIES = new Set([
  'Damaged Footpath',
  'Blocked Pathway',
  'Entrance & Ramps',
  'Sidewalks & Curb Cuts',
  'Public Transit',
  'Restrooms',
  'Lighting & Signage',
  'Noise & Sensory',
  'Parking',
  'Service / Staff',
  'Other',
])

function safeParseJsonObject(raw) {
  if (!raw || typeof raw !== 'string') return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function toPlaceDto(row) {
  const reviews = db
    .prepare(
      `SELECT id, author, date_label, score, note, tags_json
       FROM place_reviews
       WHERE place_id = ?
       ORDER BY created_at DESC`,
    )
    .all(row.id)
    .map((r) => ({
      id: r.id,
      author: r.author,
      date: r.date_label,
      score: r.score,
      note: r.note,
      tags: safeParseTags(r.tags_json),
    }))

  return {
    id: row.id,
    name: row.name,
    address: row.address,
    category: row.category,
    neighbourhood: row.neighbourhood,
    distanceKm: row.distance_km,
    score: row.score,
    verifications: row.verifications,
    lastVerified: row.last_verified,
    features: safeParseTags(row.features_json),
    featureDetails: safeParseJsonObject(row.feature_details_json),
    highlights: safeParseTags(row.highlights_json),
    caution: row.caution ?? undefined,
    mapX: row.map_x,
    mapY: row.map_y,
    reviews,
  }
}

function toCommunityUpdateDto(row, currentUserId = null) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    location: row.location,
    neighbourhood: row.neighbourhood,
    description: row.description,
    author: row.author,
    createdAt: row.created_label,
    confirmations: row.confirmations,
    submittedByMe: Boolean(currentUserId && row.user_id && row.user_id === currentUserId),
    severity: row.severity ?? undefined,
    resolved: Boolean(row.resolved),
    placeId: row.place_id ?? undefined,
    score: row.score ?? undefined,
  }
}

function safeParseTags(raw) {
  if (!raw || typeof raw !== 'string') return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string') : []
  } catch {
    return []
  }
}

function getSubmissionPhotos(row) {
  const rows = db
    .prepare(
      `SELECT id, data_url, caption, sort_order
       FROM submission_photos
       WHERE submission_id = ?
       ORDER BY sort_order ASC`,
    )
    .all(row.id)
  if (rows.length > 0) {
    return rows.map((p) => ({
      id: p.id,
      dataUrl: p.data_url,
      caption: p.caption ?? '',
    }))
  }
  if (row.photo_data) {
    return [{ id: `legacy-${row.id}`, dataUrl: row.photo_data, caption: '' }]
  }
  return []
}

function getSubmissionHistory(submissionId) {
  return db
    .prepare(
      `SELECT id, status, note, actor_name, created_at
       FROM submission_status_history
       WHERE submission_id = ?
       ORDER BY id ASC`,
    )
    .all(submissionId)
    .map((h) => ({
      id: h.id,
      status: h.status,
      note: h.note ?? '',
      actorName: h.actor_name,
      createdAt: h.created_at,
    }))
}

function getSubmissionResponses(submissionId, includeInternal = false) {
  const querySql = includeInternal
    ? `SELECT id, submission_id, author_name, body, visibility, status_at_time, created_at
       FROM submission_responses
       WHERE submission_id = ?
       ORDER BY created_at ASC`
    : `SELECT id, submission_id, author_name, body, visibility, status_at_time, created_at
       FROM submission_responses
       WHERE submission_id = ? AND visibility = 'public'
       ORDER BY created_at ASC`

  return db
    .prepare(querySql)
    .all(submissionId)
    .map((r) => ({
      id: r.id,
      submissionId: r.submission_id,
      authorName: r.author_name,
      body: r.body,
      visibility: r.visibility,
      statusAtTime: r.status_at_time,
      createdAt: r.created_at,
    }))
}

const STATUS_LABEL = {
  pending: 'Pending',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
}

function createNotification({
  userId = null,
  submissionId,
  referenceCode,
  title,
  message,
  type,
  status = null,
}) {
  db.prepare(
    `INSERT INTO notifications (id, user_id, submission_id, reference_code, title, message, type, status, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(
    `ntf-${generateHex(8)}`,
    userId,
    submissionId,
    referenceCode,
    title,
    message,
    type,
    status,
    new Date().toISOString(),
  )
}

function toNotificationDto(row) {
  return {
    id: row.id,
    submissionId: row.submission_id,
    referenceCode: row.reference_code,
    title: row.title,
    message: row.message,
    type: row.type,
    status: row.status,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  }
}

function syncLatestPublicAdminNote(submissionId) {
  const latest = db
    .prepare(
      `SELECT body FROM submission_responses
       WHERE submission_id = ? AND visibility = 'public'
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(submissionId)
  db.prepare('UPDATE submissions SET admin_note = ? WHERE id = ?').run(
    latest ? latest.body : null,
    submissionId,
  )
}

const ALLOWED_COMMENT_KINDS = new Set([
  'comment',
  'helpful_tip',
  'confirm_issue',
  'fixed_update',
])

function toReportCommentDto(row) {
  return {
    id: row.id,
    submissionId: row.submission_id,
    userId: row.user_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    kind: row.kind,
    body: row.body,
    helpfulVotes: row.helpful_votes,
    createdAt: row.created_at,
  }
}

function toSubmissionDto(row, includeEmail = false, includeHistory = false) {
  const photos = getSubmissionPhotos(row)
  const responses = getSubmissionResponses(row.id, includeEmail)
  const commentCount = db
    .prepare('SELECT COUNT(*) AS c FROM report_comments WHERE submission_id = ?')
    .get(row.id).c
  return {
    id: row.id,
    referenceCode: row.reference_code,
    userId: row.user_id,
    authorName: row.author_name,
    ...(includeEmail ? { authorEmail: row.author_email } : {}),
    type: row.type,
    issueSubtype: row.issue_subtype ?? null,
    category: row.category,
    title: row.title,
    location: row.location,
    landmarkNote: row.landmark_note ?? null,
    neighbourhood: row.neighbourhood,
    severity: row.severity,
    description: row.description,
    obstructionTags: safeParseTags(row.obstruction_tags),
    latitude: typeof row.latitude === 'number' ? row.latitude : null,
    longitude: typeof row.longitude === 'number' ? row.longitude : null,
    photoData: photos[0]?.dataUrl ?? row.photo_data ?? null,
    photos,
    responses,
    commentCount,
    ...(includeHistory ? { history: getSubmissionHistory(row.id) } : {}),
    status: row.status,
    adminNote: row.admin_note,
    upvotes: row.upvotes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function generateReferenceCode() {
  for (let i = 0; i < 8; i++) {
    const code = `ACC-${randomInt(1000, 9999)}`
    const exists = db.prepare('SELECT id FROM submissions WHERE reference_code = ?').get(code)
    if (!exists) return code
  }
  return `ACC-${Date.now().toString().slice(-6)}`
}

function requireAdmin(req, res) {
  const row = lookupActiveSession(req)
  if (!row) {
    sendJson(res, 401, { ok: false, error: 'Authentication required' })
    return null
  }
  if (row.role !== 'Administrator') {
    sendJson(res, 403, { ok: false, error: 'Administrator privileges required' })
    return null
  }
  return row
}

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
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()')
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none')
  if (
    reqOrigin &&
    (/^(https?|capacitor|ionic):\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin))
  ) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
    res.setHeader('Vary', 'Origin')
  }
}

const ALLOWED_PLACE_CATEGORIES = new Set([
  'Library',
  'Cafe',
  'Park',
  'Transit',
  'Grocery',
  'Clinic',
  'Community',
  'Restaurant',
  'Other',
])

const authRateBuckets = new Map()
function checkAuthRateLimit(req, res, bucketName, maxRequests = 25, windowMs = 60_000) {
  const ip = req.socket?.remoteAddress || 'unknown'
  const key = `${bucketName}:${ip}`
  const now = Date.now()
  const cutoff = now - windowMs
  const timestamps = (authRateBuckets.get(key) || []).filter((t) => t > cutoff)
  if (timestamps.length >= maxRequests) {
    const retrySec = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000))
    sendJson(
      res,
      429,
      { ok: false, error: `Too many requests. Please wait ${retrySec}s and try again.` },
      { 'Retry-After': String(retrySec) },
    )
    return false
  }
  timestamps.push(now)
  authRateBuckets.set(key, timestamps)
  if (authRateBuckets.size > 500) {
    for (const [k, list] of authRateBuckets.entries()) {
      if (list.every((t) => t <= cutoff)) authRateBuckets.delete(k)
    }
  }
  return true
}

function isValidSafeId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(id)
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
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new Error('INVALID_JSON_OBJECT'))
          return
        }
        resolve(parsed)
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
      if (!checkAuthRateLimit(req, res, 'request-code', 15, 60_000)) return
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
      if (!checkAuthRateLimit(req, res, 'register', 15, 60_000)) return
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
      if (!checkAuthRateLimit(req, res, 'login', 25, 60_000)) return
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

    // =====================================================
    // ADMIN-ONLY RBAC ENDPOINTS
    // =====================================================

    // 8. Admin overview stats from SQLite
    if (req.method === 'GET' && pathname === '/api/admin/overview') {
      const admin = requireAdmin(req, res)
      if (!admin) return

      const now = Date.now()
      const totalUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count
      const verifiedUsers = db
        .prepare('SELECT COUNT(*) AS count FROM users WHERE source_verified = 1')
        .get().count
      const lockedUsers = db
        .prepare('SELECT COUNT(*) AS count FROM users WHERE locked_until IS NOT NULL AND locked_until > ?')
        .get(now).count
      const activeSessions = db
        .prepare('SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?')
        .get(now).count
      const auditEventsCount = db
        .prepare('SELECT COUNT(*) AS count FROM auth_audit_log')
        .get().count
      const pendingCodes = db
        .prepare('SELECT COUNT(*) AS count FROM verification_codes WHERE used = 0 AND expires_at > ?')
        .get(now).count

      const byRole = db
        .prepare('SELECT role, COUNT(*) AS count FROM users GROUP BY role ORDER BY count DESC')
        .all()
      const byNeighbourhood = db
        .prepare(
          'SELECT neighbourhood, COUNT(*) AS count FROM users GROUP BY neighbourhood ORDER BY count DESC',
        )
        .all()
      const submissionsCount = db.prepare('SELECT COUNT(*) AS count FROM submissions').get().count
      const photosCount = db.prepare('SELECT COUNT(*) AS count FROM submission_photos').get().count
      const checkInAuditsCount = db
        .prepare('SELECT COUNT(*) AS count FROM accessibility_audits')
        .get().count

      sendJson(res, 200, {
        ok: true,
        stats: {
          totalUsers,
          verifiedUsers,
          lockedUsers,
          activeSessions,
          auditEventsCount,
          pendingCodes,
          submissionsCount,
          photosCount,
          checkInAuditsCount,
          dbFile: 'server/data/accessly.db',
          byRole,
          byNeighbourhood,
        },
      })
      return
    }

    // 9. Admin list all users (sanitized - never returns hashes or salts)
    if (req.method === 'GET' && pathname === '/api/admin/users') {
      const admin = requireAdmin(req, res)
      if (!admin) return

      const now = Date.now()
      const users = db
        .prepare(
          `SELECT u.id, u.name, u.email, u.neighbourhood, u.role, u.source_verified,
                  u.verified_at, u.auth_source, u.failed_attempts, u.locked_until, u.created_at,
                  (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?) AS active_sessions
           FROM users u
           ORDER BY u.created_at DESC`,
        )
        .all(now)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          neighbourhood: u.neighbourhood,
          role: u.role,
          sourceVerified: Boolean(u.source_verified),
          verifiedAt: u.verified_at,
          authSource: u.auth_source,
          failedAttempts: u.failed_attempts,
          lockedUntil: u.locked_until && u.locked_until > now ? u.locked_until : null,
          activeSessions: u.active_sessions,
          createdAt: u.created_at,
        }))

      sendJson(res, 200, { ok: true, users })
      return
    }

    // 10. Admin global security audit log
    if (req.method === 'GET' && pathname === '/api/admin/audit-log') {
      const admin = requireAdmin(req, res)
      if (!admin) return

      const events = db
        .prepare(
          `SELECT id, user_id, email, event, origin, created_at
           FROM auth_audit_log
           ORDER BY id DESC LIMIT 40`,
        )
        .all()

      sendJson(res, 200, { ok: true, events })
      return
    }

    // 11. Admin toggle user verification
    const verifyMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/verify$/)
    if (req.method === 'POST' && verifyMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(verifyMatch[1])
      const target = db.prepare('SELECT id, email, source_verified FROM users WHERE id = ?').get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'User not found' })
        return
      }
      const nextVerified = target.source_verified ? 0 : 1
      db.prepare('UPDATE users SET source_verified = ?, verified_at = ? WHERE id = ?').run(
        nextVerified,
        nextVerified ? new Date().toISOString() : null,
        targetId,
      )
      logAuthEvent({
        userId: target.id,
        email: target.email,
        event: nextVerified ? 'ADMIN_USER_VERIFIED' : 'ADMIN_USER_UNVERIFIED',
        origin,
      })
      sendJson(res, 200, { ok: true, sourceVerified: Boolean(nextVerified) })
      return
    }

    // 12. Admin unlock locked account
    const unlockMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/unlock$/)
    if (req.method === 'POST' && unlockMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(unlockMatch[1])
      const target = db.prepare('SELECT id, email FROM users WHERE id = ?').get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'User not found' })
        return
      }
      db.prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?').run(
        targetId,
      )
      logAuthEvent({
        userId: target.id,
        email: target.email,
        event: 'ADMIN_ACCOUNT_UNLOCKED',
        origin,
      })
      sendJson(res, 200, { ok: true })
      return
    }

    // 13. Admin revoke active sessions for a user
    const revokeMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/revoke-sessions$/)
    if (req.method === 'POST' && revokeMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(revokeMatch[1])
      const target = db.prepare('SELECT id, email FROM users WHERE id = ?').get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'User not found' })
        return
      }
      const result = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId)
      logAuthEvent({
        userId: target.id,
        email: target.email,
        event: 'ADMIN_SESSIONS_REVOKED',
        origin,
      })
      sendJson(res, 200, { ok: true, revoked: result.changes })
      return
    }

    // 14. Admin update user role
    const roleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/)
    if (req.method === 'POST' && roleMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(roleMatch[1])
      const body = await readJsonBody(req)
      const nextRole = String(body.role || '')

      if (!ALL_ADMIN_ASSIGNABLE_ROLES.has(nextRole)) {
        sendJson(res, 400, { ok: false, error: 'Invalid role specified' })
        return
      }
      if (targetId === admin.user_id && nextRole !== 'Administrator') {
        sendJson(res, 400, {
          ok: false,
          error: 'You cannot remove Administrator role from your own active account.',
        })
        return
      }
      const target = db.prepare('SELECT id, email FROM users WHERE id = ?').get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'User not found' })
        return
      }
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, targetId)
      logAuthEvent({
        userId: target.id,
        email: target.email,
        event: 'ADMIN_ROLE_UPDATED',
        origin,
      })
      sendJson(res, 200, { ok: true, role: nextRole })
      return
    }

    // 15. Admin delete user
    const deleteMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/)
    if (req.method === 'DELETE' && deleteMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(deleteMatch[1])
      if (targetId === admin.user_id) {
        sendJson(res, 400, {
          ok: false,
          error: 'You cannot delete your own active administrator account.',
        })
        return
      }
      const target = db.prepare('SELECT id, email FROM users WHERE id = ?').get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'User not found' })
        return
      }
      db.prepare('DELETE FROM users WHERE id = ?').run(targetId)
      logAuthEvent({
        userId: target.id,
        email: target.email,
        event: 'ADMIN_USER_DELETED',
        origin,
      })
      sendJson(res, 200, { ok: true })
      return
    }

    // =====================================================
    // NEIGHBOURHOOD FEEDBACK & COMPLAINTS ENDPOINTS
    // =====================================================

    // 16. List community submissions (public read, strips email)
    if (req.method === 'GET' && pathname === '/api/submissions') {
      const type = url.searchParams.get('type')
      const area = url.searchParams.get('neighbourhood')
      const status = url.searchParams.get('status')
      const mine = url.searchParams.get('mine') === '1'
      const activeUser = lookupActiveSession(req)

      const clauses = []
      const params = []

      if (type && ALLOWED_SUB_TYPES.has(type)) {
        clauses.push('type = ?')
        params.push(type)
      }
      if (area && ALLOWED_AREAS.has(area)) {
        clauses.push('neighbourhood = ?')
        params.push(area)
      }
      if (status && ALLOWED_SUB_STATUSES.has(status)) {
        clauses.push('status = ?')
        params.push(status)
      }
      if (mine) {
        if (!activeUser) {
          sendJson(res, 200, { ok: true, submissions: [] })
          return
        }
        clauses.push('user_id = ?')
        params.push(activeUser.user_id)
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
      const rows = db
        .prepare(`SELECT * FROM submissions ${where} ORDER BY created_at DESC LIMIT 100`)
        .all(...params)

      sendJson(res, 200, {
        ok: true,
        submissions: rows.map((r) => toSubmissionDto(r, false)),
      })
      return
    }

    // 17. Create new feedback or complaint (saved in SQLite)
    if (req.method === 'POST' && pathname === '/api/submissions') {
      const body = await readJsonBody(req)
      const activeUser = lookupActiveSession(req)

      const type = String(body.type || 'feedback')
      const rawSubtype = body.issueSubtype ? String(body.issueSubtype) : null
      const issueSubtype = rawSubtype && ALLOWED_ISSUE_SUBTYPES.has(rawSubtype) ? rawSubtype : null
      const category = String(body.category || 'Other')
      const title = String(body.title || '').trim()
      const location = String(body.location || '').trim()
      const landmarkNote =
        typeof body.landmarkNote === 'string' && body.landmarkNote.trim()
          ? body.landmarkNote.trim().slice(0, 140)
          : null
      const neighbourhood = String(body.neighbourhood || 'Maplewood')
      const severity = String(body.severity || (type === 'complaint' ? 'medium' : 'low'))
      const description = String(body.description || '').trim()
      const isAnonymous = Boolean(body.anonymous)

      const obstructionTags = Array.isArray(body.obstructionTags)
        ? body.obstructionTags
            .filter((t) => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 48))
            .slice(0, 8)
        : []

      const lat =
        typeof body.latitude === 'number' && Number.isFinite(body.latitude) && Math.abs(body.latitude) <= 90
          ? body.latitude
          : null
      const lng =
        typeof body.longitude === 'number' && Number.isFinite(body.longitude) && Math.abs(body.longitude) <= 180
          ? body.longitude
          : null

      // Validate optional multi-photo array OR legacy single photoData field
      const validatedPhotos = []
      if (Array.isArray(body.photos) && body.photos.length > 0) {
        if (body.photos.length > MAX_PHOTOS_PER_SUBMISSION) {
          sendJson(res, 400, {
            ok: false,
            error: `You can upload up to ${MAX_PHOTOS_PER_SUBMISSION} photos per report.`,
          })
          return
        }
        for (const item of body.photos) {
          const dataUrl = typeof item?.dataUrl === 'string' ? item.dataUrl : ''
          const caption =
            typeof item?.caption === 'string' ? item.caption.trim().slice(0, 200) : ''
          if (!PHOTO_DATA_URL_RE.test(dataUrl) || dataUrl.length > MAX_SINGLE_PHOTO_CHARS) {
            sendJson(res, 400, {
              ok: false,
              error: 'Each photo must be a compressed JPEG, PNG, or WebP image under 270 KB.',
            })
            return
          }
          validatedPhotos.push({ dataUrl, caption })
        }
      } else if (typeof body.photoData === 'string' && body.photoData.length > 0) {
        if (
          !PHOTO_DATA_URL_RE.test(body.photoData) ||
          body.photoData.length > MAX_SINGLE_PHOTO_CHARS
        ) {
          sendJson(res, 400, {
            ok: false,
            error: 'Photo attachment must be a compressed JPEG, PNG, or WebP image under 270 KB.',
          })
          return
        }
        validatedPhotos.push({ dataUrl: body.photoData, caption: '' })
      }
      const photoData = validatedPhotos[0]?.dataUrl ?? null

      const authorName = activeUser
        ? isAnonymous
          ? 'Anonymous Neighbour'
          : activeUser.name
        : String(body.authorName || '').trim() || 'Community Guest'
      const authorEmail = activeUser
        ? activeUser.email
        : String(body.authorEmail || '').trim().toLowerCase() || null

      if (!ALLOWED_SUB_TYPES.has(type)) {
        sendJson(res, 400, { ok: false, error: 'Choose either Feedback or Complaint.' })
        return
      }
      if (!ALLOWED_SUB_CATEGORIES.has(category)) {
        sendJson(res, 400, { ok: false, error: 'Select a valid accessibility category.' })
        return
      }
      if (!ALLOWED_AREAS.has(neighbourhood)) {
        sendJson(res, 400, { ok: false, error: 'Select a valid neighbourhood.' })
        return
      }
      if (!ALLOWED_SEVERITIES.has(severity)) {
        sendJson(res, 400, { ok: false, error: 'Select a valid impact level.' })
        return
      }
      if (title.length < 4 || title.length > 120) {
        sendJson(res, 400, {
          ok: false,
          error: 'Please enter a concise title (4–120 characters).',
        })
        return
      }
      if (location.length < 3 || location.length > 120) {
        sendJson(res, 400, {
          ok: false,
          error: 'Please include the street, landmark, or venue location.',
        })
        return
      }
      if (description.length < 10 || description.length > 1500) {
        sendJson(res, 400, {
          ok: false,
          error: 'Please add a short description (at least 10 characters).',
        })
        return
      }
      if (authorEmail && !EMAIL_RE.test(authorEmail)) {
        sendJson(res, 400, { ok: false, error: 'Please enter a valid contact email address.' })
        return
      }

      const id = `sub-${generateHex(8)}`
      const referenceCode = generateReferenceCode()
      const nowIso = new Date().toISOString()

      db.prepare(
        `INSERT INTO submissions
          (id, reference_code, user_id, author_name, author_email, type, issue_subtype, category, title, location, landmark_note, neighbourhood, severity, description, obstruction_tags, latitude, longitude, photo_data, status, admin_note, upvotes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, 1, ?, ?)`,
      ).run(
        id,
        referenceCode,
        activeUser ? activeUser.user_id : null,
        authorName,
        authorEmail,
        type,
        issueSubtype,
        category,
        title,
        location,
        landmarkNote,
        neighbourhood,
        severity,
        description,
        obstructionTags.length > 0 ? JSON.stringify(obstructionTags) : null,
        lat,
        lng,
        photoData,
        nowIso,
        nowIso,
      )

      if (validatedPhotos.length > 0) {
        const insertPhoto = db.prepare(
          `INSERT INTO submission_photos (id, submission_id, data_url, caption, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        validatedPhotos.forEach((photo, idx) => {
          insertPhoto.run(
            `pho-${generateHex(8)}`,
            id,
            photo.dataUrl,
            photo.caption || null,
            idx,
            nowIso,
          )
        })
      }

      db.prepare(
        `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
         VALUES (?, 'pending', ?, ?, ?)`,
      ).run(
        id,
        'Report received and saved to the Accessly database.',
        authorName,
        nowIso,
      )

      logAuthEvent({
        userId: activeUser ? activeUser.user_id : null,
        email: authorEmail || 'guest@accessly.local',
        event: type === 'complaint' ? 'COMPLAINT_SUBMITTED' : 'FEEDBACK_SUBMITTED',
        origin,
      })

      const created = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id)
      sendJson(res, 201, {
        ok: true,
        submission: toSubmissionDto(created, Boolean(activeUser), true),
      })
      return
    }

    // 17b. Track a specific submission by reference code (ACC-XXXX) with timeline history
    const trackMatch = pathname.match(/^\/api\/submissions\/track\/([^/]+)$/)
    if (req.method === 'GET' && trackMatch) {
      const code = decodeURIComponent(trackMatch[1]).trim().toUpperCase()
      const row = db
        .prepare('SELECT * FROM submissions WHERE UPPER(reference_code) = ?')
        .get(code)
      if (!row) {
        sendJson(res, 404, {
          ok: false,
          error: `No report found matching reference code "${code}". Check the code and try again.`,
        })
        return
      }
      sendJson(res, 200, {
        ok: true,
        submission: toSubmissionDto(row, false, true),
      })
      return
    }

    // 18. Upvote / support a submission
    const upvoteMatch = pathname.match(/^\/api\/submissions\/([^/]+)\/upvote$/)
    if (req.method === 'POST' && upvoteMatch) {
      const targetId = decodeURIComponent(upvoteMatch[1])
      const existing = db.prepare('SELECT id FROM submissions WHERE id = ?').get(targetId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Submission not found' })
        return
      }
      db.prepare(
        'UPDATE submissions SET upvotes = upvotes + 1, updated_at = ? WHERE id = ?',
      ).run(new Date().toISOString(), targetId)
      const updated = db.prepare('SELECT upvotes FROM submissions WHERE id = ?').get(targetId)
      sendJson(res, 200, { ok: true, upvotes: updated.upvotes })
      return
    }

    // 19. Admin list all submissions (includes reporter email and status timeline history)
    if (req.method === 'GET' && pathname === '/api/admin/submissions') {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const rows = db
        .prepare('SELECT * FROM submissions ORDER BY created_at DESC LIMIT 250')
        .all()
      sendJson(res, 200, {
        ok: true,
        submissions: rows.map((r) => toSubmissionDto(r, true, true)),
      })
      return
    }

    // 19b. Admin bulk status update
    if (req.method === 'POST' && pathname === '/api/admin/submissions/bulk-status') {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const body = await readJsonBody(req)
      const ids = Array.isArray(body.ids)
        ? Array.from(new Set(body.ids.filter((id) => typeof id === 'string' && id.trim())))
        : []
      const nextStatus = String(body.status || '')
      const adminNote =
        typeof body.adminNote === 'string' ? body.adminNote.trim().slice(0, 600) : ''

      if (ids.length === 0) {
        sendJson(res, 400, { ok: false, error: 'Select at least one report to update.' })
        return
      }
      if (!ALLOWED_SUB_STATUSES.has(nextStatus)) {
        sendJson(res, 400, { ok: false, error: 'Invalid status specified.' })
        return
      }

      const nowIso = new Date().toISOString()
      const updateStmt = db.prepare(
        'UPDATE submissions SET status = ?, admin_note = COALESCE(NULLIF(?, \'\'), admin_note), updated_at = ? WHERE id = ?',
      )
      const histStmt = db.prepare(
        `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      const findStmt = db.prepare('SELECT id, user_id, reference_code, title FROM submissions WHERE id = ?')

      let updatedCount = 0
      db.exec('BEGIN')
      try {
        for (const id of ids) {
          const found = findStmt.get(id)
          if (!found) continue
          updateStmt.run(nextStatus, adminNote, nowIso, id)
          histStmt.run(
            id,
            nextStatus,
            adminNote || `Bulk updated to ${nextStatus.replace('_', ' ')}.`,
            `${admin.name} (Admin)`,
            nowIso,
          )
          createNotification({
            userId: found.user_id,
            submissionId: found.id,
            referenceCode: found.reference_code,
            title: `${found.reference_code} moved to ${STATUS_LABEL[nextStatus] ?? nextStatus}`,
            message: adminNote || `${found.title} is now ${STATUS_LABEL[nextStatus] ?? nextStatus}.`,
            type: 'status_change',
            status: nextStatus,
          })
          updatedCount++
        }
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }

      logAuthEvent({
        userId: admin.user_id,
        email: admin.email,
        event: 'ADMIN_BULK_STATUS_UPDATE',
        origin,
      })

      sendJson(res, 200, { ok: true, updatedCount, status: nextStatus })
      return
    }

    // 19c. Admin bulk delete
    if (req.method === 'POST' && pathname === '/api/admin/submissions/bulk-delete') {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const body = await readJsonBody(req)
      const ids = Array.isArray(body.ids)
        ? Array.from(new Set(body.ids.filter((id) => typeof id === 'string' && id.trim())))
        : []

      if (ids.length === 0) {
        sendJson(res, 400, { ok: false, error: 'Select at least one report to delete.' })
        return
      }

      const delStmt = db.prepare('DELETE FROM submissions WHERE id = ?')
      let deletedCount = 0
      db.exec('BEGIN')
      try {
        for (const id of ids) {
          const resDel = delStmt.run(id)
          deletedCount += resDel.changes
        }
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }

      logAuthEvent({
        userId: admin.user_id,
        email: admin.email,
        event: 'ADMIN_BULK_DELETE',
        origin,
      })

      sendJson(res, 200, { ok: true, deletedCount })
      return
    }

    // 20. Admin update submission status & official response note
    const subStatusMatch = pathname.match(/^\/api\/admin\/submissions\/([^/]+)\/status$/)
    if (req.method === 'POST' && subStatusMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(subStatusMatch[1])
      const body = await readJsonBody(req)
      const nextStatus = String(body.status || '')
      const adminNote =
        typeof body.adminNote === 'string' ? body.adminNote.trim().slice(0, 600) : null

      if (!ALLOWED_SUB_STATUSES.has(nextStatus)) {
        sendJson(res, 400, { ok: false, error: 'Invalid status specified' })
        return
      }

      const target = db
        .prepare('SELECT id, user_id, reference_code, title, author_email FROM submissions WHERE id = ?')
        .get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'Submission not found' })
        return
      }

      const nowIso = new Date().toISOString()
      db.prepare(
        'UPDATE submissions SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?',
      ).run(nextStatus, adminNote || null, nowIso, targetId)

      db.prepare(
        `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        targetId,
        nextStatus,
        adminNote || `Status updated to ${nextStatus.replace('_', ' ')}.`,
        `${admin.name} (Admin)`,
        nowIso,
      )

      createNotification({
        userId: target.user_id,
        submissionId: target.id,
        referenceCode: target.reference_code,
        title: `${target.reference_code} is now ${STATUS_LABEL[nextStatus] ?? nextStatus}`,
        message:
          adminNote || `An administrator updated "${target.title}" to ${STATUS_LABEL[nextStatus] ?? nextStatus}.`,
        type: 'status_change',
        status: nextStatus,
      })

      logAuthEvent({
        userId: admin.user_id,
        email: admin.email,
        event: 'ADMIN_SUBMISSION_UPDATED',
        origin,
      })

      const updated = db.prepare('SELECT * FROM submissions WHERE id = ?').get(targetId)
      sendJson(res, 200, { ok: true, submission: toSubmissionDto(updated, true, true) })
      return
    }

    // 20b. Admin post official response (public OR internal note) with optional atomic status update
    const respCreateMatch = pathname.match(/^\/api\/admin\/submissions\/([^/]+)\/responses$/)
    if (req.method === 'POST' && respCreateMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(respCreateMatch[1])
      const body = await readJsonBody(req)
      const message = typeof body.body === 'string' ? body.body.trim() : ''
      const visibility = body.visibility === 'internal' ? 'internal' : 'public'
      const requestedStatus =
        typeof body.status === 'string' && body.status.length > 0 ? body.status : null

      if (message.length < 3 || message.length > 1000) {
        sendJson(res, 400, {
          ok: false,
          error: 'Response message must be between 3 and 1,000 characters.',
        })
        return
      }
      if (requestedStatus && !ALLOWED_SUB_STATUSES.has(requestedStatus)) {
        sendJson(res, 400, { ok: false, error: 'Invalid status specified.' })
        return
      }

      const target = db
        .prepare('SELECT id, user_id, reference_code, title, status FROM submissions WHERE id = ?')
        .get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'Submission not found' })
        return
      }

      const nextStatus = requestedStatus ?? target.status
      const nowIso = new Date().toISOString()
      const respId = `rsp-${generateHex(8)}`
      const actorName = `${admin.name} (Admin)`

      db.prepare(
        `INSERT INTO submission_responses (id, submission_id, admin_id, author_name, body, visibility, status_at_time, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(respId, targetId, admin.user_id, actorName, message, visibility, nextStatus, nowIso)

      if (visibility === 'public') {
        db.prepare(
          'UPDATE submissions SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?',
        ).run(nextStatus, message, nowIso, targetId)
      } else {
        db.prepare('UPDATE submissions SET status = ?, updated_at = ? WHERE id = ?').run(
          nextStatus,
          nowIso,
          targetId,
        )
      }

      if (requestedStatus && requestedStatus !== target.status) {
        db.prepare(
          `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(
          targetId,
          nextStatus,
          visibility === 'public'
            ? message
            : `Status updated to ${nextStatus.replace('_', ' ')} (internal note saved).`,
          actorName,
          nowIso,
        )
      } else if (visibility === 'public') {
        db.prepare(
          `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(targetId, nextStatus, `Official response: ${message}`, actorName, nowIso)
      }

      if (visibility === 'public') {
        createNotification({
          userId: target.user_id,
          submissionId: target.id,
          referenceCode: target.reference_code,
          title:
            requestedStatus && requestedStatus !== target.status
              ? `${target.reference_code}: ${STATUS_LABEL[nextStatus]} + new reply`
              : `New admin reply on ${target.reference_code}`,
          message: message,
          type: 'admin_response',
          status: nextStatus,
        })
      } else if (requestedStatus && requestedStatus !== target.status) {
        createNotification({
          userId: target.user_id,
          submissionId: target.id,
          referenceCode: target.reference_code,
          title: `${target.reference_code} is now ${STATUS_LABEL[nextStatus] ?? nextStatus}`,
          message: `An administrator updated "${target.title}" to ${STATUS_LABEL[nextStatus] ?? nextStatus}.`,
          type: 'status_change',
          status: nextStatus,
        })
      }

      logAuthEvent({
        userId: admin.user_id,
        email: admin.email,
        event:
          visibility === 'internal'
            ? 'ADMIN_INTERNAL_NOTE_ADDED'
            : 'ADMIN_RESPONSE_POSTED',
        origin,
      })

      const updated = db.prepare('SELECT * FROM submissions WHERE id = ?').get(targetId)
      sendJson(res, 201, { ok: true, submission: toSubmissionDto(updated, true, true) })
      return
    }

    // 20c. Admin delete an individual response / internal note
    const respDelMatch = pathname.match(/^\/api\/admin\/responses\/([^/]+)$/)
    if (req.method === 'DELETE' && respDelMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const respId = decodeURIComponent(respDelMatch[1])
      const existing = db
        .prepare('SELECT id, submission_id FROM submission_responses WHERE id = ?')
        .get(respId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Response not found' })
        return
      }
      db.prepare('DELETE FROM submission_responses WHERE id = ?').run(respId)
      syncLatestPublicAdminNote(existing.submission_id)
      const updated = db
        .prepare('SELECT * FROM submissions WHERE id = ?')
        .get(existing.submission_id)
      logAuthEvent({
        userId: admin.user_id,
        email: admin.email,
        event: 'ADMIN_RESPONSE_DELETED',
        origin,
      })
      sendJson(res, 200, { ok: true, submission: toSubmissionDto(updated, true, true) })
      return
    }

    // 21. Admin delete submission
    const subDelMatch = pathname.match(/^\/api\/admin\/submissions\/([^/]+)$/)
    if (req.method === 'DELETE' && subDelMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const targetId = decodeURIComponent(subDelMatch[1])
      const target = db.prepare('SELECT id FROM submissions WHERE id = ?').get(targetId)
      if (!target) {
        sendJson(res, 404, { ok: false, error: 'Submission not found' })
        return
      }
      db.prepare('DELETE FROM submissions WHERE id = ?').run(targetId)
      logAuthEvent({
        userId: admin.user_id,
        email: admin.email,
        event: 'ADMIN_SUBMISSION_DELETED',
        origin,
      })
      sendJson(res, 200, { ok: true })
      return
    }

    // =====================================================
    // CHECK-IN ACCESSIBILITY AUDITS (SQLite Persistence)
    // =====================================================

    // 22. List saved accessibility check-in audits from SQLite
    if (req.method === 'GET' && pathname === '/api/audits') {
      const rows = db
        .prepare('SELECT * FROM accessibility_audits ORDER BY created_at DESC LIMIT 100')
        .all()
      sendJson(res, 200, {
        ok: true,
        audits: rows.map((r) => {
          let ratings = {}
          let barrierTags = []
          try {
            ratings = JSON.parse(r.ratings_json || '{}')
          } catch {
            ratings = {}
          }
          try {
            barrierTags = JSON.parse(r.barrier_tags_json || '[]')
          } catch {
            barrierTags = []
          }
          return {
            id: r.id,
            placeId: r.place_id,
            placeName: r.place_name,
            neighbourhood: r.neighbourhood,
            category: r.category,
            completedAt: new Date(r.created_at).toLocaleString(),
            score: r.score,
            ratings,
            note: r.note || '',
            barrierTags,
            pointsEarned: r.points_earned,
            authorName: r.author_name,
            createdAt: r.created_at,
          }
        }),
      })
      return
    }

    // 23. Save a completed check-in audit to SQLite
    if (req.method === 'POST' && pathname === '/api/audits') {
      const body = await readJsonBody(req)
      const activeUser = lookupActiveSession(req)

      const placeId = String(body.placeId || '').trim() || `pl-${generateHex(6)}`
      const placeName = String(body.placeName || '').trim()
      const neighbourhood = String(body.neighbourhood || 'Maplewood')
      const category = String(body.category || 'Community')
      const score = Math.max(0, Math.min(100, Math.round(Number(body.score || 0))))
      const ratings = body.ratings && typeof body.ratings === 'object' ? body.ratings : {}
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : ''
      const barrierTags = Array.isArray(body.barrierTags)
        ? body.barrierTags.filter((t) => typeof t === 'string').slice(0, 10)
        : []
      const pointsEarned = Math.max(0, Math.min(200, Math.round(Number(body.pointsEarned || 40))))

      if (!placeName) {
        sendJson(res, 400, { ok: false, error: 'Place name is required' })
        return
      }

      const id = String(body.id || `aud-${generateHex(8)}`)
      const nowIso = new Date().toISOString()
      const authorName = activeUser ? activeUser.name : 'Community Guest'

      db.prepare(
        `INSERT OR REPLACE INTO accessibility_audits
          (id, user_id, author_name, place_id, place_name, neighbourhood, category, score, ratings_json, note, barrier_tags_json, points_earned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        activeUser ? activeUser.user_id : null,
        authorName,
        placeId,
        placeName,
        neighbourhood,
        category,
        score,
        JSON.stringify(ratings),
        note || null,
        JSON.stringify(barrierTags),
        pointsEarned,
        nowIso,
      )

      logAuthEvent({
        userId: activeUser ? activeUser.user_id : null,
        email: activeUser ? activeUser.email : 'guest@accessly.local',
        event: 'AUDIT_REPORT_SAVED',
        origin,
      })

      sendJson(res, 201, {
        ok: true,
        audit: {
          id,
          placeId,
          placeName,
          neighbourhood,
          category,
          completedAt: 'Just now',
          score,
          ratings,
          note,
          barrierTags,
          pointsEarned,
          createdAt: nowIso,
        },
      })
      return
    }

    // 24. Delete a check-in audit from SQLite (owner or admin)
    const auditDelMatch = pathname.match(/^\/api\/audits\/([^/]+)$/)
    if (req.method === 'DELETE' && auditDelMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required to delete a check-in audit.' })
        return
      }
      const targetId = decodeURIComponent(auditDelMatch[1])
      const existing = db
        .prepare('SELECT id, user_id FROM accessibility_audits WHERE id = ?')
        .get(targetId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Check-in audit not found.' })
        return
      }
      if (
        activeUser.role !== 'Administrator' &&
        existing.user_id &&
        existing.user_id !== activeUser.user_id
      ) {
        sendJson(res, 403, { ok: false, error: 'You can only delete your own check-in audits.' })
        return
      }
      db.prepare('DELETE FROM accessibility_audits WHERE id = ?').run(targetId)
      sendJson(res, 200, { ok: true })
      return
    }

    // =====================================================
    // NOTIFICATIONS ENDPOINTS (Status Updates & Replies)
    // =====================================================

    // 25. List notifications for signed-in user (or tracked codes for guests)
    if (req.method === 'GET' && pathname === '/api/notifications') {
      const activeUser = lookupActiveSession(req)
      const rawCodes = url.searchParams.get('codes') || ''
      const trackedCodes = rawCodes
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^ACC-\d{4,6}$/.test(c))
        .slice(0, 10)

      let rows = []
      if (activeUser) {
        if (trackedCodes.length > 0) {
          const placeholders = trackedCodes.map(() => '?').join(',')
          rows = db
            .prepare(
              `SELECT * FROM notifications
               WHERE user_id = ? OR UPPER(reference_code) IN (${placeholders})
               ORDER BY created_at DESC LIMIT 40`,
            )
            .all(activeUser.user_id, ...trackedCodes)
        } else {
          rows = db
            .prepare(
              `SELECT * FROM notifications
               WHERE user_id = ?
               ORDER BY created_at DESC LIMIT 40`,
            )
            .all(activeUser.user_id)
        }
      } else if (trackedCodes.length > 0) {
        const placeholders = trackedCodes.map(() => '?').join(',')
        rows = db
          .prepare(
            `SELECT * FROM notifications
             WHERE UPPER(reference_code) IN (${placeholders})
             ORDER BY created_at DESC LIMIT 30`,
          )
          .all(...trackedCodes)
      }

      const notifications = rows.map(toNotificationDto)
      const unreadCount = notifications.filter((n) => !n.isRead).length
      sendJson(res, 200, { ok: true, notifications, unreadCount })
      return
    }

    // 26. Mark single notification read
    const notifReadMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/)
    if (req.method === 'POST' && notifReadMatch) {
      const id = decodeURIComponent(notifReadMatch[1])
      const existing = db.prepare('SELECT id, user_id FROM notifications WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Notification not found.' })
        return
      }
      if (existing.user_id) {
        const activeUser = lookupActiveSession(req)
        if (!activeUser) {
          sendJson(res, 401, { ok: false, error: 'Authentication required.' })
          return
        }
        if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
          sendJson(res, 403, { ok: false, error: 'Access denied for this notification.' })
          return
        }
      }
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id)
      sendJson(res, 200, { ok: true })
      return
    }

    // 27. Mark all notifications read for current user / tracked codes
    if (req.method === 'POST' && pathname === '/api/notifications/read-all') {
      const activeUser = lookupActiveSession(req)
      const body = await readJsonBody(req)
      const codes = Array.isArray(body.codes)
        ? body.codes
            .filter((c) => typeof c === 'string')
            .map((c) => c.trim().toUpperCase())
            .filter((c) => /^ACC-\d{4,6}$/.test(c))
            .slice(0, 10)
        : []

      if (activeUser) {
        db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(
          activeUser.user_id,
        )
      }
      if (codes.length > 0) {
        const placeholders = codes.map(() => '?').join(',')
        db.prepare(
          `UPDATE notifications SET is_read = 1 WHERE UPPER(reference_code) IN (${placeholders})`,
        ).run(...codes)
      }
      sendJson(res, 200, { ok: true })
      return
    }

    // 28. Dismiss/delete notification
    const notifDelMatch = pathname.match(/^\/api\/notifications\/([^/]+)$/)
    if (req.method === 'DELETE' && notifDelMatch) {
      const id = decodeURIComponent(notifDelMatch[1])
      const existing = db.prepare('SELECT id, user_id FROM notifications WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Notification not found.' })
        return
      }
      if (existing.user_id) {
        const activeUser = lookupActiveSession(req)
        if (!activeUser) {
          sendJson(res, 401, { ok: false, error: 'Authentication required.' })
          return
        }
        if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
          sendJson(res, 403, { ok: false, error: 'Access denied for this notification.' })
          return
        }
      }
      db.prepare('DELETE FROM notifications WHERE id = ?').run(id)
      sendJson(res, 200, { ok: true })
      return
    }

    // =====================================================
    // COMMUNITY DISCUSSIONS & SUGGESTIONS ENDPOINTS
    // =====================================================

    // 29. List discussions with optional topic, area, search, and sort
    if (req.method === 'GET' && pathname === '/api/discussions') {
      const topic = url.searchParams.get('topic')
      const area = url.searchParams.get('neighbourhood')
      const sort = url.searchParams.get('sort') || 'active'
      const q = (url.searchParams.get('q') || '').trim().toLowerCase()

      const clauses = []
      const params = []
      if (topic && ALLOWED_DISCUSSION_TOPICS.has(topic)) {
        clauses.push('topic = ?')
        params.push(topic)
      }
      if (area && ALLOWED_AREAS.has(area)) {
        clauses.push('neighbourhood = ?')
        params.push(area)
      }
      if (q) {
        clauses.push(
          '(LOWER(title) LIKE ? OR LOWER(body) LIKE ? OR LOWER(author_name) LIKE ? OR LOWER(COALESCE(tags_json, \'\')) LIKE ?)',
        )
        const pattern = `%${q}%`
        params.push(pattern, pattern, pattern, pattern)
      }

      const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
      const orderBy =
        sort === 'top'
          ? 'pinned DESC, upvotes DESC, updated_at DESC'
          : sort === 'newest'
            ? 'pinned DESC, created_at DESC'
            : 'pinned DESC, updated_at DESC'

      const rows = db
        .prepare(`SELECT * FROM discussions ${where} ORDER BY ${orderBy} LIMIT 100`)
        .all(...params)

      sendJson(res, 200, {
        ok: true,
        discussions: rows.map((r) => toDiscussionDto(r, false)),
      })
      return
    }

    // 30. Get single discussion with all replies
    const discGetMatch = pathname.match(/^\/api\/discussions\/([^/]+)$/)
    if (req.method === 'GET' && discGetMatch) {
      const id = decodeURIComponent(discGetMatch[1])
      const row = db.prepare('SELECT * FROM discussions WHERE id = ?').get(id)
      if (!row) {
        sendJson(res, 404, { ok: false, error: 'Discussion not found' })
        return
      }
      sendJson(res, 200, { ok: true, discussion: toDiscussionDto(row, true) })
      return
    }

    // 31. Create a new accessibility suggestion discussion
    if (req.method === 'POST' && pathname === '/api/discussions') {
      const body = await readJsonBody(req)
      const activeUser = lookupActiveSession(req)

      const title = String(body.title || '').trim()
      const text = String(body.body || '').trim()
      const topic = String(body.topic || 'Policy & Ideas')
      const neighbourhood = String(body.neighbourhood || 'Maplewood')
      const tags = Array.isArray(body.tags)
        ? body.tags
            .filter((t) => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 28))
            .slice(0, 4)
        : []

      if (title.length < 6 || title.length > 140) {
        sendJson(res, 400, { ok: false, error: 'Title must be between 6 and 140 characters.' })
        return
      }
      if (text.length < 15 || text.length > 2000) {
        sendJson(res, 400, {
          ok: false,
          error: 'Please share a suggestion or question (15–2,000 characters).',
        })
        return
      }
      if (!ALLOWED_DISCUSSION_TOPICS.has(topic)) {
        sendJson(res, 400, { ok: false, error: 'Please select a valid discussion topic.' })
        return
      }
      if (!ALLOWED_AREAS.has(neighbourhood)) {
        sendJson(res, 400, { ok: false, error: 'Please select a valid neighbourhood.' })
        return
      }

      const id = `disc-${generateHex(8)}`
      const nowIso = new Date().toISOString()
      const authorName = activeUser
        ? activeUser.name
        : String(body.authorName || '').trim().slice(0, 60) || 'Community Guest'
      const authorRole = activeUser ? activeUser.role : 'Resident'

      db.prepare(
        `INSERT INTO discussions
          (id, user_id, author_name, author_role, title, body, topic, neighbourhood, tags_json, upvotes, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
      ).run(
        id,
        activeUser ? activeUser.user_id : null,
        authorName,
        authorRole,
        title,
        text,
        topic,
        neighbourhood,
        tags.length > 0 ? JSON.stringify(tags) : null,
        nowIso,
        nowIso,
      )

      logAuthEvent({
        userId: activeUser ? activeUser.user_id : null,
        email: activeUser ? activeUser.email : 'guest@accessly.local',
        event: 'DISCUSSION_CREATED',
        origin,
      })

      const created = db.prepare('SELECT * FROM discussions WHERE id = ?').get(id)
      sendJson(res, 201, { ok: true, discussion: toDiscussionDto(created, true) })
      return
    }

    // 32. Upvote a discussion
    const discVoteMatch = pathname.match(/^\/api\/discussions\/([^/]+)\/upvote$/)
    if (req.method === 'POST' && discVoteMatch) {
      const id = decodeURIComponent(discVoteMatch[1])
      const existing = db.prepare('SELECT id FROM discussions WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Discussion not found' })
        return
      }
      db.prepare('UPDATE discussions SET upvotes = upvotes + 1 WHERE id = ?').run(id)
      const updated = db.prepare('SELECT upvotes FROM discussions WHERE id = ?').get(id)
      sendJson(res, 200, { ok: true, upvotes: updated.upvotes })
      return
    }

    // 33. Add reply to a discussion
    const discReplyMatch = pathname.match(/^\/api\/discussions\/([^/]+)\/replies$/)
    if (req.method === 'POST' && discReplyMatch) {
      const discId = decodeURIComponent(discReplyMatch[1])
      const disc = db.prepare('SELECT id FROM discussions WHERE id = ?').get(discId)
      if (!disc) {
        sendJson(res, 404, { ok: false, error: 'Discussion not found' })
        return
      }
      const body = await readJsonBody(req)
      const activeUser = lookupActiveSession(req)
      const text = String(body.body || '').trim()

      if (text.length < 3 || text.length > 1200) {
        sendJson(res, 400, { ok: false, error: 'Reply must be between 3 and 1,200 characters.' })
        return
      }

      const replyId = `drep-${generateHex(8)}`
      const nowIso = new Date().toISOString()
      const authorName = activeUser
        ? activeUser.name
        : String(body.authorName || '').trim().slice(0, 60) || 'Community Guest'
      const authorRole = activeUser ? activeUser.role : 'Resident'
      const isOfficial = activeUser && activeUser.role === 'Administrator' ? 1 : 0

      db.prepare(
        `INSERT INTO discussion_replies
          (id, discussion_id, user_id, author_name, author_role, body, is_official, upvotes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      ).run(
        replyId,
        discId,
        activeUser ? activeUser.user_id : null,
        authorName,
        authorRole,
        text,
        isOfficial,
        nowIso,
      )
      db.prepare('UPDATE discussions SET updated_at = ? WHERE id = ?').run(nowIso, discId)

      const updated = db.prepare('SELECT * FROM discussions WHERE id = ?').get(discId)
      sendJson(res, 201, { ok: true, discussion: toDiscussionDto(updated, true) })
      return
    }

    // 34. Upvote a discussion reply
    const replyVoteMatch = pathname.match(/^\/api\/discussion-replies\/([^/]+)\/upvote$/)
    if (req.method === 'POST' && replyVoteMatch) {
      const id = decodeURIComponent(replyVoteMatch[1])
      const existing = db.prepare('SELECT id FROM discussion_replies WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Reply not found' })
        return
      }
      db.prepare('UPDATE discussion_replies SET upvotes = upvotes + 1 WHERE id = ?').run(id)
      const updated = db.prepare('SELECT upvotes FROM discussion_replies WHERE id = ?').get(id)
      sendJson(res, 200, { ok: true, upvotes: updated.upvotes })
      return
    }

    // 35. Admin toggle pin on a discussion
    const discPinMatch = pathname.match(/^\/api\/admin\/discussions\/([^/]+)\/pin$/)
    if (req.method === 'POST' && discPinMatch) {
      const admin = requireAdmin(req, res)
      if (!admin) return
      const id = decodeURIComponent(discPinMatch[1])
      const existing = db.prepare('SELECT id, pinned FROM discussions WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Discussion not found' })
        return
      }
      const nextPinned = existing.pinned ? 0 : 1
      db.prepare('UPDATE discussions SET pinned = ? WHERE id = ?').run(nextPinned, id)
      const updated = db.prepare('SELECT * FROM discussions WHERE id = ?').get(id)
      sendJson(res, 200, { ok: true, discussion: toDiscussionDto(updated, true) })
      return
    }

    // 36. Delete discussion (author or administrator)
    const discDelMatch = pathname.match(/^\/api\/discussions\/([^/]+)$/)
    if (req.method === 'DELETE' && discDelMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required to delete a discussion.' })
        return
      }
      const id = decodeURIComponent(discDelMatch[1])
      const existing = db.prepare('SELECT id, user_id FROM discussions WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Discussion not found' })
        return
      }
      if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
        sendJson(res, 403, { ok: false, error: 'You can only delete your own discussions.' })
        return
      }
      db.prepare('DELETE FROM discussions WHERE id = ?').run(id)
      sendJson(res, 200, { ok: true })
      return
    }

    // 37. Delete discussion reply (author or administrator)
    const replyDelMatch = pathname.match(/^\/api\/discussion-replies\/([^/]+)$/)
    if (req.method === 'DELETE' && replyDelMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required to delete a reply.' })
        return
      }
      const id = decodeURIComponent(replyDelMatch[1])
      const existing = db
        .prepare('SELECT id, discussion_id, user_id FROM discussion_replies WHERE id = ?')
        .get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Reply not found' })
        return
      }
      if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
        sendJson(res, 403, { ok: false, error: 'You can only delete your own replies.' })
        return
      }
      db.prepare('DELETE FROM discussion_replies WHERE id = ?').run(id)
      const updated = db.prepare('SELECT * FROM discussions WHERE id = ?').get(existing.discussion_id)
      sendJson(res, 200, { ok: true, discussion: updated ? toDiscussionDto(updated, true) : null })
      return
    }

    // =====================================================
    // REPORT COMMENTS & HELPFUL FEEDBACK ENDPOINTS
    // =====================================================

    // 38. List comments for a submission
    const subCommentsGetMatch = pathname.match(/^\/api\/submissions\/([^/]+)\/comments$/)
    if (req.method === 'GET' && subCommentsGetMatch) {
      const subId = decodeURIComponent(subCommentsGetMatch[1])
      const sub = db.prepare('SELECT id FROM submissions WHERE id = ?').get(subId)
      if (!sub) {
        sendJson(res, 404, { ok: false, error: 'Report not found' })
        return
      }
      const rows = db
        .prepare(
          `SELECT * FROM report_comments
           WHERE submission_id = ?
           ORDER BY created_at ASC`,
        )
        .all(subId)
      sendJson(res, 200, { ok: true, comments: rows.map(toReportCommentDto) })
      return
    }

    // 39. Post a comment or helpful tip on a report
    const subCommentsPostMatch = pathname.match(/^\/api\/submissions\/([^/]+)\/comments$/)
    if (req.method === 'POST' && subCommentsPostMatch) {
      const subId = decodeURIComponent(subCommentsPostMatch[1])
      const sub = db
        .prepare('SELECT id, user_id, reference_code, title, status FROM submissions WHERE id = ?')
        .get(subId)
      if (!sub) {
        sendJson(res, 404, { ok: false, error: 'Report not found' })
        return
      }
      const body = await readJsonBody(req)
      const activeUser = lookupActiveSession(req)
      const text = String(body.body || '').trim()
      const kind = ALLOWED_COMMENT_KINDS.has(String(body.kind || 'comment'))
        ? String(body.kind || 'comment')
        : 'comment'

      if (text.length < 3 || text.length > 800) {
        sendJson(res, 400, { ok: false, error: 'Comment must be between 3 and 800 characters.' })
        return
      }

      const id = `rcm-${generateHex(8)}`
      const nowIso = new Date().toISOString()
      const authorName = activeUser
        ? activeUser.name
        : String(body.authorName || '').trim().slice(0, 60) || 'Community Guest'
      const authorRole = activeUser ? activeUser.role : 'Resident'

      db.prepare(
        `INSERT INTO report_comments
          (id, submission_id, user_id, author_name, author_role, kind, body, helpful_votes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      ).run(
        id,
        subId,
        activeUser ? activeUser.user_id : null,
        authorName,
        authorRole,
        kind,
        text,
        nowIso,
      )

      // Notify the report author when someone else adds helpful feedback
      if (!activeUser || activeUser.user_id !== sub.user_id) {
        const label =
          kind === 'helpful_tip'
            ? 'New helpful tip'
            : kind === 'confirm_issue'
              ? 'Issue confirmed'
              : kind === 'fixed_update'
                ? 'Fix update posted'
                : 'New comment'
        createNotification({
          userId: sub.user_id,
          submissionId: sub.id,
          referenceCode: sub.reference_code,
          title: `${label} on ${sub.reference_code}`,
          message: `${authorName}: ${text.slice(0, 140)}`,
          type: 'comment',
          status: sub.status,
        })
      }

      const created = db.prepare('SELECT * FROM report_comments WHERE id = ?').get(id)
      const commentCount = db
        .prepare('SELECT COUNT(*) AS c FROM report_comments WHERE submission_id = ?')
        .get(subId).c
      sendJson(res, 201, {
        ok: true,
        comment: toReportCommentDto(created),
        commentCount,
      })
      return
    }

    // 40. Mark a comment as helpful
    const commentVoteMatch = pathname.match(/^\/api\/report-comments\/([^/]+)\/helpful$/)
    if (req.method === 'POST' && commentVoteMatch) {
      const id = decodeURIComponent(commentVoteMatch[1])
      const existing = db.prepare('SELECT id FROM report_comments WHERE id = ?').get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Comment not found' })
        return
      }
      db.prepare('UPDATE report_comments SET helpful_votes = helpful_votes + 1 WHERE id = ?').run(
        id,
      )
      const updated = db.prepare('SELECT helpful_votes FROM report_comments WHERE id = ?').get(id)
      sendJson(res, 200, { ok: true, helpfulVotes: updated.helpful_votes })
      return
    }

    // 41. Delete a comment (author or administrator)
    const commentDelMatch = pathname.match(/^\/api\/report-comments\/([^/]+)$/)
    if (req.method === 'DELETE' && commentDelMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required to delete a comment.' })
        return
      }
      const id = decodeURIComponent(commentDelMatch[1])
      const existing = db
        .prepare('SELECT id, submission_id, user_id FROM report_comments WHERE id = ?')
        .get(id)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Comment not found' })
        return
      }
      if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
        sendJson(res, 403, { ok: false, error: 'You can only delete your own comments.' })
        return
      }
      db.prepare('DELETE FROM report_comments WHERE id = ?').run(id)
      const commentCount = db
        .prepare('SELECT COUNT(*) AS c FROM report_comments WHERE submission_id = ?')
        .get(existing.submission_id).c
      sendJson(res, 200, { ok: true, commentCount })
      return
    }

    // =====================================================
    // REPORT BOOKMARKS ENDPOINTS (SQLite Per-User)
    // =====================================================

    // 42. List bookmarked reports for signed-in user
    if (req.method === 'GET' && pathname === '/api/bookmarks') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 200, { ok: true, submissionIds: [], submissions: [] })
        return
      }
      const rows = db
        .prepare(
          `SELECT s.*, b.created_at AS bookmarked_at
           FROM report_bookmarks b
           JOIN submissions s ON s.id = b.submission_id
           WHERE b.user_id = ?
           ORDER BY b.created_at DESC`,
        )
        .all(activeUser.user_id)
      sendJson(res, 200, {
        ok: true,
        submissionIds: rows.map((r) => r.id),
        submissions: rows.map((r) => toSubmissionDto(r, false)),
      })
      return
    }

    // 43. Toggle bookmark on a report
    if (req.method === 'POST' && pathname === '/api/bookmarks/toggle') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in to sync report bookmarks.' })
        return
      }
      const body = await readJsonBody(req)
      const submissionId = String(body.submissionId || '').trim()
      const sub = db.prepare('SELECT id FROM submissions WHERE id = ?').get(submissionId)
      if (!sub) {
        sendJson(res, 404, { ok: false, error: 'Report not found.' })
        return
      }

      const existing = db
        .prepare('SELECT id FROM report_bookmarks WHERE user_id = ? AND submission_id = ?')
        .get(activeUser.user_id, submissionId)

      let bookmarked = false
      if (existing) {
        db.prepare('DELETE FROM report_bookmarks WHERE id = ?').run(existing.id)
      } else {
        db.prepare(
          `INSERT INTO report_bookmarks (id, user_id, submission_id, created_at)
           VALUES (?, ?, ?, ?)`,
        ).run(`bmk-${generateHex(8)}`, activeUser.user_id, submissionId, new Date().toISOString())
        bookmarked = true
      }

      const ids = db
        .prepare('SELECT submission_id FROM report_bookmarks WHERE user_id = ? ORDER BY created_at DESC')
        .all(activeUser.user_id)
        .map((r) => r.submission_id)

      sendJson(res, 200, { ok: true, bookmarked, submissionIds: ids })
      return
    }

    // 44. Remove a bookmark directly
    const bmkDelMatch = pathname.match(/^\/api\/bookmarks\/([^/]+)$/)
    if (req.method === 'DELETE' && bmkDelMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required.' })
        return
      }
      const submissionId = decodeURIComponent(bmkDelMatch[1])
      db.prepare('DELETE FROM report_bookmarks WHERE user_id = ? AND submission_id = ?').run(
        activeUser.user_id,
        submissionId,
      )
      const ids = db
        .prepare('SELECT submission_id FROM report_bookmarks WHERE user_id = ? ORDER BY created_at DESC')
        .all(activeUser.user_id)
        .map((r) => r.submission_id)
      sendJson(res, 200, { ok: true, submissionIds: ids })
      return
    }

    // =====================================================
    // USER PROFILE & MY SUBMITTED REPORTS MANAGEMENT
    // =====================================================

    // 45. Get authenticated user's full profile + activity stats
    if (req.method === 'GET' && pathname === '/api/profile') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in to view your profile.' })
        return
      }

      const userRow = db
        .prepare(
          `SELECT id, name, email, neighbourhood, role, bio, phone, accessibility_needs,
                  source_verified, verified_at, auth_source, created_at
           FROM users WHERE id = ?`,
        )
        .get(activeUser.user_id)
      if (!userRow) {
        sendJson(res, 404, { ok: false, error: 'Account not found.' })
        return
      }

      const submittedCount = db
        .prepare('SELECT COUNT(*) AS c FROM submissions WHERE user_id = ?')
        .get(userRow.id).c
      const pendingCount = db
        .prepare("SELECT COUNT(*) AS c FROM submissions WHERE user_id = ? AND status = 'pending'")
        .get(userRow.id).c
      const inProgressCount = db
        .prepare("SELECT COUNT(*) AS c FROM submissions WHERE user_id = ? AND status = 'in_progress'")
        .get(userRow.id).c
      const resolvedCount = db
        .prepare("SELECT COUNT(*) AS c FROM submissions WHERE user_id = ? AND status = 'resolved'")
        .get(userRow.id).c
      const bookmarksCount = db
        .prepare('SELECT COUNT(*) AS c FROM report_bookmarks WHERE user_id = ?')
        .get(userRow.id).c
      const commentsCount = db
        .prepare('SELECT COUNT(*) AS c FROM report_comments WHERE user_id = ?')
        .get(userRow.id).c
      const discussionsCount = db
        .prepare('SELECT COUNT(*) AS c FROM discussions WHERE user_id = ?')
        .get(userRow.id).c

      sendJson(res, 200, {
        ok: true,
        profile: {
          id: userRow.id,
          name: userRow.name,
          email: userRow.email,
          neighbourhood: userRow.neighbourhood,
          role: userRow.role,
          bio: userRow.bio ?? '',
          phone: userRow.phone ?? '',
          accessibilityNeeds: safeParseTags(userRow.accessibility_needs),
          sourceVerified: Boolean(userRow.source_verified),
          verifiedAt: userRow.verified_at ?? null,
          authSource: userRow.auth_source,
          createdAt: userRow.created_at,
        },
        stats: {
          submittedCount,
          pendingCount,
          inProgressCount,
          resolvedCount,
          bookmarksCount,
          commentsCount,
          discussionsCount,
        },
      })
      return
    }

    // 46. Update personal profile information
    if ((req.method === 'PATCH' || req.method === 'POST') && pathname === '/api/profile') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in to update your profile.' })
        return
      }
      const body = await readJsonBody(req)
      const name = String(body.name || '').trim()
      const neighbourhood = String(body.neighbourhood || activeUser.neighbourhood)
      const requestedRole = String(body.role || activeUser.role)
      const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 400) : ''
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : ''
      const accessibilityNeeds = Array.isArray(body.accessibilityNeeds)
        ? body.accessibilityNeeds
            .filter((n) => typeof n === 'string' && n.trim().length > 0)
            .map((n) => n.trim().slice(0, 48))
            .slice(0, 10)
        : []

      if (name.length < 2 || name.length > 80) {
        sendJson(res, 400, { ok: false, error: 'Name must be between 2 and 80 characters.' })
        return
      }
      if (!ALLOWED_AREAS.has(neighbourhood)) {
        sendJson(res, 400, { ok: false, error: 'Please select a valid neighbourhood.' })
        return
      }

      // Administrators keep Administrator role; members can switch between member roles
      let nextRole = activeUser.role
      if (activeUser.role !== 'Administrator') {
        if (!ALLOWED_ROLES.has(requestedRole)) {
          sendJson(res, 400, { ok: false, error: 'Please select a valid community role.' })
          return
        }
        nextRole = requestedRole
      }

      db.prepare(
        `UPDATE users
         SET name = ?, neighbourhood = ?, role = ?, bio = ?, phone = ?, accessibility_needs = ?
         WHERE id = ?`,
      ).run(
        name,
        neighbourhood,
        nextRole,
        bio || null,
        phone || null,
        accessibilityNeeds.length > 0 ? JSON.stringify(accessibilityNeeds) : null,
        activeUser.user_id,
      )

      // Keep author_name synced on user's submitted reports
      db.prepare('UPDATE submissions SET author_name = ? WHERE user_id = ?').run(
        name,
        activeUser.user_id,
      )

      logAuthEvent({
        userId: activeUser.user_id,
        email: activeUser.email,
        event: 'PROFILE_UPDATED',
        origin,
      })

      const refreshedSession = lookupActiveSession(req)
      const userRow = db
        .prepare(
          `SELECT id, name, email, neighbourhood, role, bio, phone, accessibility_needs,
                  source_verified, verified_at, auth_source, created_at
           FROM users WHERE id = ?`,
        )
        .get(activeUser.user_id)

      sendJson(res, 200, {
        ok: true,
        session: toPublicSession(refreshedSession),
        profile: {
          id: userRow.id,
          name: userRow.name,
          email: userRow.email,
          neighbourhood: userRow.neighbourhood,
          role: userRow.role,
          bio: userRow.bio ?? '',
          phone: userRow.phone ?? '',
          accessibilityNeeds: safeParseTags(userRow.accessibility_needs),
          sourceVerified: Boolean(userRow.source_verified),
          verifiedAt: userRow.verified_at ?? null,
          authSource: userRow.auth_source,
          createdAt: userRow.created_at,
        },
      })
      return
    }

    // 47. Change password for authenticated user
    if (req.method === 'POST' && pathname === '/api/profile/password') {
      if (!checkAuthRateLimit(req, res, 'password-change', 15, 60_000)) return
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required.' })
        return
      }
      const body = await readJsonBody(req)
      const currentPassword = String(body.currentPassword || '')
      const newPassword = String(body.newPassword || '')

      if (!currentPassword || !newPassword) {
        sendJson(res, 400, { ok: false, error: 'Enter both your current and new password.' })
        return
      }
      if (!evaluatePasswordBasic(newPassword)) {
        sendJson(res, 400, {
          ok: false,
          error: 'New password must be at least 8 characters and mix letters, numbers, or symbols.',
        })
        return
      }

      const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(activeUser.user_id)
      if (
        !userRow ||
        !verifyPassword(currentPassword, userRow.salt_hex, userRow.password_hash, userRow.iterations)
      ) {
        logAuthEvent({
          userId: activeUser.user_id,
          email: activeUser.email,
          event: 'PASSWORD_CHANGE_FAILED',
          origin,
        })
        sendJson(res, 400, { ok: false, error: 'Current password is incorrect.' })
        return
      }

      const newSalt = generateHex(16)
      const newHash = hashPassword(newPassword, newSalt, PBKDF2_ITERATIONS)
      db.prepare('UPDATE users SET password_hash = ?, salt_hex = ?, iterations = ? WHERE id = ?').run(
        newHash,
        newSalt,
        PBKDF2_ITERATIONS,
        activeUser.user_id,
      )

      logAuthEvent({
        userId: activeUser.user_id,
        email: activeUser.email,
        event: 'PASSWORD_CHANGED',
        origin,
      })

      sendJson(res, 200, { ok: true })
      return
    }

    // 48. Owner edit of their own submitted report
    const mySubEditMatch = pathname.match(/^\/api\/submissions\/([^/]+)$/)
    if (req.method === 'PATCH' && mySubEditMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required to edit a report.' })
        return
      }
      const subId = decodeURIComponent(mySubEditMatch[1])
      const existing = db.prepare('SELECT * FROM submissions WHERE id = ?').get(subId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Report not found.' })
        return
      }
      if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
        sendJson(res, 403, { ok: false, error: 'You can only edit your own submitted reports.' })
        return
      }

      const body = await readJsonBody(req)
      const title = String(body.title ?? existing.title).trim()
      const location = String(body.location ?? existing.location).trim()
      const landmarkNote =
        typeof body.landmarkNote === 'string'
          ? body.landmarkNote.trim().slice(0, 140) || null
          : existing.landmark_note
      const neighbourhood = String(body.neighbourhood ?? existing.neighbourhood)
      const severity = String(body.severity ?? existing.severity)
      const description = String(body.description ?? existing.description).trim()

      if (title.length < 4 || title.length > 120) {
        sendJson(res, 400, { ok: false, error: 'Title must be 4–120 characters.' })
        return
      }
      if (location.length < 3 || location.length > 120) {
        sendJson(res, 400, { ok: false, error: 'Location must be 3–120 characters.' })
        return
      }
      if (description.length < 10 || description.length > 1500) {
        sendJson(res, 400, { ok: false, error: 'Description must be 10–1500 characters.' })
        return
      }
      if (!ALLOWED_AREAS.has(neighbourhood)) {
        sendJson(res, 400, { ok: false, error: 'Invalid neighbourhood selected.' })
        return
      }
      if (!ALLOWED_SEVERITIES.has(severity)) {
        sendJson(res, 400, { ok: false, error: 'Invalid urgency level.' })
        return
      }

      const nowIso = new Date().toISOString()
      db.prepare(
        `UPDATE submissions
         SET title = ?, location = ?, landmark_note = ?, neighbourhood = ?, severity = ?, description = ?, updated_at = ?
         WHERE id = ?`,
      ).run(title, location, landmarkNote, neighbourhood, severity, description, nowIso, subId)

      db.prepare(
        `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        subId,
        existing.status,
        'Report details updated by submitter.',
        activeUser.name,
        nowIso,
      )

      const updated = db.prepare('SELECT * FROM submissions WHERE id = ?').get(subId)
      sendJson(res, 200, { ok: true, submission: toSubmissionDto(updated, true, true) })
      return
    }

    // 49. Owner delete of their own submitted report
    const mySubDelMatch = pathname.match(/^\/api\/submissions\/([^/]+)$/)
    if (req.method === 'DELETE' && mySubDelMatch) {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in required to delete a report.' })
        return
      }
      const subId = decodeURIComponent(mySubDelMatch[1])
      const existing = db.prepare('SELECT id, user_id, reference_code FROM submissions WHERE id = ?').get(subId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Report not found.' })
        return
      }
      if (activeUser.role !== 'Administrator' && existing.user_id !== activeUser.user_id) {
        sendJson(res, 403, { ok: false, error: 'You can only delete your own submitted reports.' })
        return
      }

      db.prepare('DELETE FROM submissions WHERE id = ?').run(subId)
      logAuthEvent({
        userId: activeUser.user_id,
        email: activeUser.email,
        event: 'USER_REPORT_DELETED',
        origin,
      })
      sendJson(res, 200, { ok: true })
      return
    }

    // =====================================================
    // PLACES, PLACE REVIEWS, VERIFICATIONS, SAVED PLACES,
    // COMMUNITY UPDATES & USER ACCESSIBILITY PREFERENCES
    // =====================================================

    // 49. List all places + user's saved/verified IDs
    if (req.method === 'GET' && pathname === '/api/places') {
      const activeUser = lookupActiveSession(req)
      const places = db
        .prepare('SELECT * FROM places ORDER BY score DESC, verifications DESC')
        .all()
        .map(toPlaceDto)

      let savedPlaceIds = []
      let verifiedPlaceIds = []
      if (activeUser) {
        savedPlaceIds = db
          .prepare('SELECT place_id FROM saved_places WHERE user_id = ? ORDER BY created_at DESC')
          .all(activeUser.user_id)
          .map((r) => r.place_id)
        verifiedPlaceIds = db
          .prepare('SELECT place_id FROM place_verifications WHERE user_id = ?')
          .all(activeUser.user_id)
          .map((r) => r.place_id)
      }

      sendJson(res, 200, { ok: true, places, savedPlaceIds, verifiedPlaceIds })
      return
    }

    // 50. Create a new place (e.g. from Check-In audit)
    if (req.method === 'POST' && pathname === '/api/places') {
      const activeUser = lookupActiveSession(req)
      const body = await readJsonBody(req)
      const name = String(body.name || '').trim()
      const address = String(body.address || '').trim()
      const rawCategory = String(body.category || 'Community').trim()
      const category = ALLOWED_PLACE_CATEGORIES.has(rawCategory) ? rawCategory : 'Community'
      const neighbourhood = String(body.neighbourhood || 'Maplewood').trim().slice(0, 60)
      const score = Math.max(0, Math.min(100, Math.round(Number(body.score) || 75)))
      const features = Array.isArray(body.features)
        ? body.features.filter((f) => typeof f === 'string').slice(0, 12)
        : ['stepFree']
      const highlights = Array.isArray(body.highlights)
        ? body.highlights.filter((h) => typeof h === 'string').slice(0, 8)
        : ['Community submitted']
      const mapX = Math.max(5, Math.min(95, Number(body.mapX) || 50))
      const mapY = Math.max(5, Math.min(95, Number(body.mapY) || 50))

      if (name.length < 2 || name.length > 100 || address.length < 2 || address.length > 160) {
        sendJson(res, 400, {
          ok: false,
          error: 'Valid place name (2-100 chars) and address (2-160 chars) are required.',
        })
        return
      }

      const requestedId = String(body.id || '').trim()
      if (requestedId && !isValidSafeId(requestedId)) {
        sendJson(res, 400, { ok: false, error: 'Invalid place identifier format.' })
        return
      }
      const id = requestedId || `pl-${generateHex(6)}`
      const dup = db.prepare('SELECT id FROM places WHERE id = ?').get(id)
      if (dup) {
        sendJson(res, 409, { ok: false, error: 'A place with this identifier already exists.' })
        return
      }
      const nowIso = new Date().toISOString()

      db.prepare(
        `INSERT INTO places (
          id, name, address, category, neighbourhood, distance_km, score, verifications,
          last_verified, features_json, feature_details_json, highlights_json, caution,
          map_x, map_y, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        name,
        address,
        category,
        neighbourhood,
        Number(body.distanceKm) || 0.5,
        score,
        1,
        'Just now',
        JSON.stringify(features),
        JSON.stringify({}),
        JSON.stringify(highlights),
        null,
        mapX,
        mapY,
        nowIso,
        nowIso,
      )

      if (body.initialReview && typeof body.initialReview === 'object') {
        const rev = body.initialReview
        db.prepare(
          `INSERT INTO place_reviews (id, place_id, user_id, author, date_label, score, note, tags_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          `rev-${generateHex(6)}`,
          id,
          activeUser?.user_id ?? null,
          String(rev.author || activeUser?.name || 'Community Member').trim(),
          'Just now',
          Math.max(0, Math.min(100, Number(rev.score) || score)),
          String(rev.note || 'Added this spot to Accessly with a fresh check-in.').trim(),
          JSON.stringify(Array.isArray(rev.tags) ? rev.tags : []),
          nowIso,
        )
      }

      const row = db.prepare('SELECT * FROM places WHERE id = ?').get(id)
      sendJson(res, 201, { ok: true, place: toPlaceDto(row) })
      return
    }

    // 51. Verify a place
    const placeVerifyMatch = pathname.match(/^\/api\/places\/([^/]+)\/verify$/)
    if (req.method === 'POST' && placeVerifyMatch) {
      const placeId = decodeURIComponent(placeVerifyMatch[1])
      const activeUser = lookupActiveSession(req)
      const existing = db.prepare('SELECT * FROM places WHERE id = ?').get(placeId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Place not found.' })
        return
      }

      const nowIso = new Date().toISOString()
      if (activeUser) {
        const already = db
          .prepare('SELECT 1 FROM place_verifications WHERE user_id = ? AND place_id = ?')
          .get(activeUser.user_id, placeId)
        if (!already) {
          db.prepare(
            'INSERT INTO place_verifications (user_id, place_id, created_at) VALUES (?, ?, ?)',
          ).run(activeUser.user_id, placeId, nowIso)
          db.prepare(
            'UPDATE places SET verifications = verifications + 1, last_verified = ?, updated_at = ? WHERE id = ?',
          ).run('Just now', nowIso, placeId)
        }
      } else {
        db.prepare(
          'UPDATE places SET verifications = verifications + 1, last_verified = ?, updated_at = ? WHERE id = ?',
        ).run('Just now', nowIso, placeId)
      }

      const updated = db.prepare('SELECT * FROM places WHERE id = ?').get(placeId)
      const verifiedPlaceIds = activeUser
        ? db
            .prepare('SELECT place_id FROM place_verifications WHERE user_id = ?')
            .all(activeUser.user_id)
            .map((r) => r.place_id)
        : [placeId]

      sendJson(res, 200, { ok: true, place: toPlaceDto(updated), verifiedPlaceIds })
      return
    }

    // 52. Add a review / check-in update to an existing place
    const placeReviewMatch = pathname.match(/^\/api\/places\/([^/]+)\/reviews$/)
    if (req.method === 'POST' && placeReviewMatch) {
      const placeId = decodeURIComponent(placeReviewMatch[1])
      const activeUser = lookupActiveSession(req)
      const existing = db.prepare('SELECT * FROM places WHERE id = ?').get(placeId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Place not found.' })
        return
      }

      const body = await readJsonBody(req)
      const score = Math.max(0, Math.min(100, Number(body.score) || existing.score))
      const note = String(body.note || 'Completed a fresh accessibility check-in.').trim()
      const author = String(body.author || activeUser?.name || 'Community Member').trim()
      const tags = Array.isArray(body.tags) ? body.tags.filter((t) => typeof t === 'string') : []
      const yesFeatures = Array.isArray(body.yesFeatures)
        ? body.yesFeatures.filter((f) => typeof f === 'string')
        : []

      const nowIso = new Date().toISOString()
      const blendedScore = Math.round((existing.score * 2 + score) / 3)
      const mergedFeatures = Array.from(
        new Set([...safeParseTags(existing.features_json), ...yesFeatures]),
      )

      db.prepare(
        `INSERT INTO place_reviews (id, place_id, user_id, author, date_label, score, note, tags_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        `rev-${generateHex(6)}`,
        placeId,
        activeUser?.user_id ?? null,
        author,
        'Just now',
        score,
        note,
        JSON.stringify(tags),
        nowIso,
      )

      db.prepare(
        `UPDATE places
         SET score = ?, verifications = verifications + 1, last_verified = ?, features_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(blendedScore, 'Just now', JSON.stringify(mergedFeatures), nowIso, placeId)

      const updated = db.prepare('SELECT * FROM places WHERE id = ?').get(placeId)
      sendJson(res, 201, { ok: true, place: toPlaceDto(updated) })
      return
    }

    // 53. Toggle saved place for authenticated user
    if (req.method === 'POST' && pathname === '/api/places/saved/toggle') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in to sync saved places.' })
        return
      }
      const body = await readJsonBody(req)
      const placeId = String(body.placeId || '').trim()
      const place = db.prepare('SELECT id FROM places WHERE id = ?').get(placeId)
      if (!place) {
        sendJson(res, 404, { ok: false, error: 'Place not found.' })
        return
      }

      const existing = db
        .prepare('SELECT 1 FROM saved_places WHERE user_id = ? AND place_id = ?')
        .get(activeUser.user_id, placeId)

      let saved = false
      if (existing) {
        db.prepare('DELETE FROM saved_places WHERE user_id = ? AND place_id = ?').run(
          activeUser.user_id,
          placeId,
        )
      } else {
        db.prepare(
          'INSERT INTO saved_places (user_id, place_id, created_at) VALUES (?, ?, ?)',
        ).run(activeUser.user_id, placeId, new Date().toISOString())
        saved = true
      }

      const savedPlaceIds = db
        .prepare('SELECT place_id FROM saved_places WHERE user_id = ? ORDER BY created_at DESC')
        .all(activeUser.user_id)
        .map((r) => r.place_id)

      sendJson(res, 200, { ok: true, saved, savedPlaceIds })
      return
    }

    // 54. List community updates
    if (req.method === 'GET' && pathname === '/api/updates') {
      const activeUser = lookupActiveSession(req)
      const rows = db
        .prepare('SELECT * FROM community_updates ORDER BY created_at DESC')
        .all()
      sendJson(res, 200, {
        ok: true,
        updates: rows.map((r) => toCommunityUpdateDto(r, activeUser?.user_id ?? null)),
      })
      return
    }

    // 55. Create a community update
    if (req.method === 'POST' && pathname === '/api/updates') {
      const activeUser = lookupActiveSession(req)
      const body = await readJsonBody(req)
      const type = ['barrier', 'verified', 'audit'].includes(body.type) ? body.type : 'audit'
      const title = String(body.title || '').trim()
      const location = String(body.location || '').trim()
      const neighbourhood = String(body.neighbourhood || 'Maplewood').trim()
      const description = String(body.description || '').trim()
      const author = String(body.author || activeUser?.name || 'Community Member').trim()

      if (!title || !location) {
        sendJson(res, 400, { ok: false, error: 'Title and location are required.' })
        return
      }

      const id = String(body.id || '').trim() || `upd-${generateHex(6)}`
      const nowIso = new Date().toISOString()

      db.prepare(
        `INSERT INTO community_updates (
          id, user_id, type, title, location, neighbourhood, description, author,
          created_label, confirmations, severity, resolved, place_id, score, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        activeUser?.user_id ?? null,
        type,
        title,
        location,
        neighbourhood,
        description,
        author,
        'Just now',
        1,
        body.severity ? String(body.severity) : null,
        body.resolved ? 1 : 0,
        body.placeId ? String(body.placeId) : null,
        typeof body.score === 'number' ? body.score : null,
        nowIso,
      )

      const row = db.prepare('SELECT * FROM community_updates WHERE id = ?').get(id)
      sendJson(res, 201, {
        ok: true,
        update: toCommunityUpdateDto(row, activeUser?.user_id ?? null),
      })
      return
    }

    // 56. Update community update status (resolve/reopen or confirm)
    const updateMatch = pathname.match(/^\/api\/updates\/([^/]+)$/)
    if (req.method === 'PATCH' && updateMatch) {
      const updateId = decodeURIComponent(updateMatch[1])
      const activeUser = lookupActiveSession(req)
      const existing = db.prepare('SELECT * FROM community_updates WHERE id = ?').get(updateId)
      if (!existing) {
        sendJson(res, 404, { ok: false, error: 'Community update not found.' })
        return
      }
      const body = await readJsonBody(req)
      if (typeof body.resolved === 'boolean') {
        if (!activeUser) {
          sendJson(res, 401, { ok: false, error: 'Sign in required to change barrier resolution status.' })
          return
        }
        if (
          activeUser.role !== 'Administrator' &&
          existing.user_id &&
          existing.user_id !== activeUser.user_id
        ) {
          sendJson(res, 403, { ok: false, error: 'Only the submitter or an administrator can resolve/reopen this update.' })
          return
        }
        db.prepare('UPDATE community_updates SET resolved = ? WHERE id = ?').run(
          body.resolved ? 1 : 0,
          updateId,
        )
      }
      if (body.confirm === true) {
        db.prepare('UPDATE community_updates SET confirmations = confirmations + 1 WHERE id = ?').run(
          updateId,
        )
      }
      const updated = db.prepare('SELECT * FROM community_updates WHERE id = ?').get(updateId)
      sendJson(res, 200, {
        ok: true,
        update: toCommunityUpdateDto(updated, activeUser?.user_id ?? null),
      })
      return
    }

    // 57. Get user accessibility preferences
    if (req.method === 'GET' && pathname === '/api/preferences') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in to load synced preferences.' })
        return
      }
      const row = db
        .prepare('SELECT * FROM user_preferences WHERE user_id = ?')
        .get(activeUser.user_id)
      const userRow = db
        .prepare('SELECT neighbourhood FROM users WHERE id = ?')
        .get(activeUser.user_id)

      sendJson(res, 200, {
        ok: true,
        neighbourhood: row?.neighbourhood ?? userRow?.neighbourhood ?? 'Maplewood',
        settings: {
          theme: row?.theme === 'dark' ? 'dark' : 'light',
          largeText: Boolean(row?.large_text),
          highContrast: Boolean(row?.high_contrast),
          reducedMotion: Boolean(row?.reduced_motion),
          comfortableSpacing: Boolean(row?.comfortable_spacing),
        },
      })
      return
    }

    // 58. Save user accessibility preferences
    if ((req.method === 'PUT' || req.method === 'PATCH') && pathname === '/api/preferences') {
      const activeUser = lookupActiveSession(req)
      if (!activeUser) {
        sendJson(res, 401, { ok: false, error: 'Sign in to sync preferences.' })
        return
      }
      const body = await readJsonBody(req)
      const settings = body.settings && typeof body.settings === 'object' ? body.settings : body
      const neighbourhood = String(body.neighbourhood || activeUser.neighbourhood || 'Maplewood').trim()
      const theme = settings.theme === 'dark' ? 'dark' : 'light'
      const largeText = settings.largeText ? 1 : 0
      const highContrast = settings.highContrast ? 1 : 0
      const reducedMotion = settings.reducedMotion ? 1 : 0
      const comfortableSpacing = settings.comfortableSpacing ? 1 : 0
      const nowIso = new Date().toISOString()

      db.prepare(
        `INSERT INTO user_preferences (
          user_id, neighbourhood, theme, large_text, high_contrast, reduced_motion, comfortable_spacing, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          neighbourhood = excluded.neighbourhood,
          theme = excluded.theme,
          large_text = excluded.large_text,
          high_contrast = excluded.high_contrast,
          reduced_motion = excluded.reduced_motion,
          comfortable_spacing = excluded.comfortable_spacing,
          updated_at = excluded.updated_at`,
      ).run(
        activeUser.user_id,
        neighbourhood,
        theme,
        largeText,
        highContrast,
        reducedMotion,
        comfortableSpacing,
        nowIso,
      )

      sendJson(res, 200, {
        ok: true,
        neighbourhood,
        settings: {
          theme,
          largeText: Boolean(largeText),
          highContrast: Boolean(highContrast),
          reducedMotion: Boolean(reducedMotion),
          comfortableSpacing: Boolean(comfortableSpacing),
        },
      })
      return
    }

    sendJson(res, 404, { ok: false, error: 'Endpoint not found' })
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { ok: false, error: 'Request body too large' })
      return
    }
    if (err instanceof Error && (err.message === 'INVALID_JSON' || err.message === 'INVALID_JSON_OBJECT')) {
      sendJson(res, 400, { ok: false, error: 'Request body must be a valid JSON object' })
      return
    }
    if (err instanceof Error && /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(err.message)) {
      sendJson(res, 409, { ok: false, error: 'Conflict: duplicate or invalid reference' })
      return
    }
    console.error('[Accessly API Error]', err)
    sendJson(res, 500, { ok: false, error: 'Internal server error' })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[Accessly API] Listening on http://${HOST}:${PORT}`)
  console.log(`[Accessly DB]  SQLite database ready at ${DB_PATH}`)
  console.log(`[Accessly Auth] Seeded user:  maya@accessly.org / Accessly@2026`)
  console.log(`[Accessly Auth] Seeded admin: admin@accessly.org / Admin@2026`)
})

function shutdown() {
  server.close(() => {
    db.close()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
