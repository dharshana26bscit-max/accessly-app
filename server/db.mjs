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

  CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY,
    reference_code TEXT NOT NULL UNIQUE,
    user_id TEXT,
    author_name TEXT NOT NULL,
    author_email TEXT,
    type TEXT NOT NULL,
    issue_subtype TEXT,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    location TEXT NOT NULL,
    landmark_note TEXT,
    neighbourhood TEXT NOT NULL,
    severity TEXT NOT NULL,
    description TEXT NOT NULL,
    obstruction_tags TEXT,
    latitude REAL,
    longitude REAL,
    photo_data TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    admin_note TEXT,
    upvotes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS submission_photos (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    data_url TEXT NOT NULL,
    caption TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS submission_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT,
    actor_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS submission_responses (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    admin_id TEXT,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'public',
    status_at_time TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS accessibility_audits (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    author_name TEXT NOT NULL,
    place_id TEXT NOT NULL,
    place_name TEXT NOT NULL,
    neighbourhood TEXT NOT NULL,
    category TEXT NOT NULL,
    score INTEGER NOT NULL,
    ratings_json TEXT NOT NULL,
    note TEXT,
    barrier_tags_json TEXT,
    points_earned INTEGER NOT NULL DEFAULT 40,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    submission_id TEXT,
    reference_code TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL,
    status TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS discussions (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL DEFAULT 'Resident',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    topic TEXT NOT NULL,
    neighbourhood TEXT NOT NULL,
    tags_json TEXT,
    upvotes INTEGER NOT NULL DEFAULT 1,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS discussion_replies (
    id TEXT PRIMARY KEY,
    discussion_id TEXT NOT NULL,
    user_id TEXT,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL DEFAULT 'Resident',
    body TEXT NOT NULL,
    is_official INTEGER NOT NULL DEFAULT 0,
    upvotes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (discussion_id) REFERENCES discussions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS report_comments (
    id TEXT PRIMARY KEY,
    submission_id TEXT NOT NULL,
    user_id TEXT,
    author_name TEXT NOT NULL,
    author_role TEXT NOT NULL DEFAULT 'Resident',
    kind TEXT NOT NULL DEFAULT 'comment',
    body TEXT NOT NULL,
    helpful_votes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS report_bookmarks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    submission_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, submission_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_verification_email ON verification_codes(email);
  CREATE INDEX IF NOT EXISTS idx_audit_email ON auth_audit_log(email);
  CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
  CREATE INDEX IF NOT EXISTS idx_submissions_type ON submissions(type);
  CREATE INDEX IF NOT EXISTS idx_submissions_area ON submissions(neighbourhood);
  CREATE INDEX IF NOT EXISTS idx_submission_photos_sub ON submission_photos(submission_id);
  CREATE INDEX IF NOT EXISTS idx_sub_history_sub ON submission_status_history(submission_id);
  CREATE INDEX IF NOT EXISTS idx_sub_responses_sub ON submission_responses(submission_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_notifications_code ON notifications(reference_code);
  CREATE INDEX IF NOT EXISTS idx_access_audits_created ON accessibility_audits(created_at);
  CREATE INDEX IF NOT EXISTS idx_discussions_topic ON discussions(topic);
  CREATE INDEX IF NOT EXISTS idx_discussions_area ON discussions(neighbourhood);
  CREATE INDEX IF NOT EXISTS idx_disc_replies_disc ON discussion_replies(discussion_id);
  CREATE INDEX IF NOT EXISTS idx_report_comments_sub ON report_comments(submission_id);
  CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON report_bookmarks(user_id);
`)

// Safe additive migration for existing SQLite databases created before prompt 7
const submissionCols = new Set(
  db.prepare('PRAGMA table_info(submissions)').all().map((c) => c.name),
)
const migrations = [
  ['issue_subtype', 'ALTER TABLE submissions ADD COLUMN issue_subtype TEXT'],
  ['landmark_note', 'ALTER TABLE submissions ADD COLUMN landmark_note TEXT'],
  ['obstruction_tags', 'ALTER TABLE submissions ADD COLUMN obstruction_tags TEXT'],
  ['latitude', 'ALTER TABLE submissions ADD COLUMN latitude REAL'],
  ['longitude', 'ALTER TABLE submissions ADD COLUMN longitude REAL'],
  ['photo_data', 'ALTER TABLE submissions ADD COLUMN photo_data TEXT'],
]
for (const [col, sql] of migrations) {
  if (!submissionCols.has(col)) db.exec(sql)
}

// Safe additive migration for user profile fields
const userCols = new Set(
  db.prepare('PRAGMA table_info(users)').all().map((c) => c.name),
)
const userMigrations = [
  ['bio', 'ALTER TABLE users ADD COLUMN bio TEXT'],
  ['phone', 'ALTER TABLE users ADD COLUMN phone TEXT'],
  ['accessibility_needs', 'ALTER TABLE users ADD COLUMN accessibility_needs TEXT'],
]
for (const [col, sql] of userMigrations) {
  if (!userCols.has(col)) db.exec(sql)
}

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

export function seedSubmissions() {
  const count = db.prepare('SELECT COUNT(*) AS count FROM submissions').get().count
  if (count > 0) return

  const now = Date.now()
  const samples = [
    {
      id: 'sub-seed-1',
      reference_code: 'ACC-1041',
      user_id: null,
      author_name: 'Owen T.',
      author_email: 'owen@example.org',
      type: 'complaint',
      category: 'Lighting & Signage',
      title: 'Unlit bollards along north parking ramp',
      location: 'Oakridge Arts & Rec Hall',
      neighbourhood: 'Oakridge',
      severity: 'high',
      description:
        'After dusk the side ramp entrance is very dark because two bollard lamps are out. High-contrast strip tape or temporary lights would make evenings much safer.',
      status: 'in_progress',
      admin_note: 'Facilities team logged work order #4821; bulb replacement scheduled for Friday morning.',
      upvotes: 14,
      created_at: new Date(now - 1000 * 60 * 60 * 18).toISOString(),
      updated_at: new Date(now - 1000 * 60 * 60 * 4).toISOString(),
    },
    {
      id: 'sub-seed-2',
      reference_code: 'ACC-1042',
      user_id: 'usr-demo-maya',
      author_name: 'Maya Rivera',
      author_email: 'maya@accessly.org',
      type: 'feedback',
      category: 'Noise & Sensory',
      title: 'Add a second quiet hour on Thursday evenings',
      location: 'Harvest Fresh Co-op',
      neighbourhood: 'Riverside',
      severity: 'low',
      description:
        'The Tuesday morning quiet shopping hour has been hugely helpful for neurodivergent neighbours. Offering one evening slot would help commuters too.',
      status: 'pending',
      admin_note: null,
      upvotes: 22,
      created_at: new Date(now - 1000 * 60 * 60 * 28).toISOString(),
      updated_at: new Date(now - 1000 * 60 * 60 * 28).toISOString(),
    },
    {
      id: 'sub-seed-3',
      reference_code: 'ACC-1043',
      user_id: null,
      author_name: 'Nadia B.',
      author_email: 'nadia@example.org',
      type: 'complaint',
      category: 'Sidewalks & Curb Cuts',
      title: 'Delivery vans frequently block curb cut at Elm & 4th',
      location: 'Elm Street & 4th Ave Crossing',
      neighbourhood: 'Maplewood',
      severity: 'critical',
      description:
        'Morning deliveries between 8–10 AM park across the tactile curb ramp, forcing wheelchair and stroller users onto the street.',
      status: 'pending',
      admin_note: null,
      upvotes: 19,
      created_at: new Date(now - 1000 * 60 * 60 * 8).toISOString(),
      updated_at: new Date(now - 1000 * 60 * 60 * 8).toISOString(),
    },
    {
      id: 'sub-seed-4',
      reference_code: 'ACC-1044',
      user_id: null,
      author_name: 'Priya S.',
      author_email: 'priya@example.org',
      type: 'feedback',
      category: 'Entrance & Ramps',
      title: 'Permanent ramp at Sunbeam Cafe works wonderfully',
      location: 'Sunbeam Corner Cafe',
      neighbourhood: 'Maplewood',
      severity: 'low',
      description:
        'Thank you to the cafe team for upgrading from a portable threshold ramp to a permanent non-slip slope flush with the sidewalk.',
      status: 'resolved',
      admin_note: 'Verified and updated the cafe accessibility score to reflect the permanent ramp.',
      upvotes: 31,
      created_at: new Date(now - 1000 * 60 * 60 * 52).toISOString(),
      updated_at: new Date(now - 1000 * 60 * 60 * 24).toISOString(),
    },
  ]

  const stmt = db.prepare(
    `INSERT INTO submissions
      (id, reference_code, user_id, author_name, author_email, type, category, title, location, neighbourhood, severity, description, status, admin_note, upvotes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  for (const s of samples) {
    stmt.run(
      s.id,
      s.reference_code,
      s.user_id,
      s.author_name,
      s.author_email,
      s.type,
      s.category,
      s.title,
      s.location,
      s.neighbourhood,
      s.severity,
      s.description,
      s.status,
      s.admin_note,
      s.upvotes,
      s.created_at,
      s.updated_at,
    )
  }
}

seedDemoAccount()
seedSubmissions()
// Backfill subtype & tags on initial seeded samples if missing
db.prepare(
  `UPDATE submissions SET issue_subtype = 'accessibility_problem', obstruction_tags = ?
   WHERE id = 'sub-seed-1' AND issue_subtype IS NULL`,
).run(JSON.stringify(['Dim lighting', 'Evening visibility risk']))
db.prepare(
  `UPDATE submissions SET issue_subtype = 'blocked_pathway', obstruction_tags = ?
   WHERE id = 'sub-seed-3' AND issue_subtype IS NULL`,
).run(JSON.stringify(['Parked vehicle', 'Wheelchair impassable']))

// Migrate any legacy status codes in existing SQLite rows to canonical values
const legacyStatusMap = [
  ['open', 'pending'],
  ['in_review', 'in_progress'],
  ['dismissed', 'rejected'],
]
for (const [oldStatus, newStatus] of legacyStatusMap) {
  db.prepare('UPDATE submissions SET status = ? WHERE status = ?').run(newStatus, oldStatus)
  db.prepare('UPDATE submission_status_history SET status = ? WHERE status = ?').run(
    newStatus,
    oldStatus,
  )
}

// Seed initial status timeline history for any submission missing entries
const allSubs = db
  .prepare('SELECT id, author_name, status, admin_note, created_at, updated_at FROM submissions')
  .all()
const countHist = db.prepare('SELECT COUNT(*) AS c FROM submission_status_history WHERE submission_id = ?')
const insertHist = db.prepare(
  `INSERT INTO submission_status_history (submission_id, status, note, actor_name, created_at)
   VALUES (?, ?, ?, ?, ?)`,
)
for (const sub of allSubs) {
  if (countHist.get(sub.id).c > 0) continue
  insertHist.run(sub.id, 'pending', 'Report received and saved to Accessly database.', sub.author_name, sub.created_at)
  if (sub.status === 'in_progress') {
    insertHist.run(sub.id, 'in_progress', sub.admin_note || 'Assigned and currently in progress.', 'Jordan Hayes (Admin)', sub.updated_at)
  } else if (sub.status === 'resolved') {
    const midTime = new Date(
      Math.round((new Date(sub.created_at).getTime() + new Date(sub.updated_at).getTime()) / 2),
    ).toISOString()
    insertHist.run(sub.id, 'in_progress', 'Reviewed and actively worked on by community team.', 'Jordan Hayes (Admin)', midTime)
    insertHist.run(sub.id, 'resolved', sub.admin_note || 'Marked as resolved.', 'Jordan Hayes (Admin)', sub.updated_at)
  } else if (sub.status === 'rejected') {
    insertHist.run(sub.id, 'rejected', sub.admin_note || 'Report reviewed and rejected.', 'Jordan Hayes (Admin)', sub.updated_at)
  }
}

// Backfill existing admin_note fields into submission_responses if none exist yet
const countResp = db.prepare('SELECT COUNT(*) AS c FROM submission_responses WHERE submission_id = ?')
const insertResp = db.prepare(
  `INSERT INTO submission_responses (id, submission_id, admin_id, author_name, body, visibility, status_at_time, created_at)
   VALUES (?, ?, ?, ?, ?, 'public', ?, ?)`,
)
for (const sub of allSubs) {
  if (!sub.admin_note || countResp.get(sub.id).c > 0) continue
  insertResp.run(
    `rsp-seed-${sub.id}`,
    sub.id,
    DEMO_ADMIN.id,
    `${DEMO_ADMIN.name} (Admin)`,
    sub.admin_note,
    sub.status,
    sub.updated_at,
  )
}

// Seed initial notifications for demo UX if table is empty
const notifCount = db.prepare('SELECT COUNT(*) AS c FROM notifications').get().c
if (notifCount === 0) {
  const insNotif = db.prepare(
    `INSERT INTO notifications (id, user_id, submission_id, reference_code, title, message, type, status, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  )
  const sub1 = db.prepare("SELECT id, updated_at FROM submissions WHERE id = 'sub-seed-1'").get()
  const sub2 = db.prepare("SELECT id, created_at FROM submissions WHERE id = 'sub-seed-2'").get()
  const sub4 = db.prepare("SELECT id, updated_at FROM submissions WHERE id = 'sub-seed-4'").get()
  if (sub1) {
    insNotif.run(
      'ntf-seed-1',
      DEMO_USER.id,
      sub1.id,
      'ACC-1041',
      'ACC-1041 moved to In Progress',
      'Facilities logged work order #4821 for the Oakridge north parking ramp lighting.',
      'status_change',
      'in_progress',
      sub1.updated_at,
    )
  }
  if (sub2) {
    insNotif.run(
      'ntf-seed-2',
      DEMO_USER.id,
      sub2.id,
      'ACC-1042',
      'Feedback ACC-1042 received',
      'Your suggestion for a Thursday quiet hour at Harvest Fresh Co-op is Pending review.',
      'status_change',
      'pending',
      sub2.created_at,
    )
  }
  if (sub4) {
    insNotif.run(
      'ntf-seed-3',
      DEMO_USER.id,
      sub4.id,
      'ACC-1044',
      'ACC-1044 marked Resolved',
      'Permanent ramp at Sunbeam Corner Cafe verified and accessibility score updated.',
      'status_change',
      'resolved',
      sub4.updated_at,
    )
  }
}

// Seed initial community discussions for sharing accessibility suggestions
const discCount = db.prepare('SELECT COUNT(*) AS c FROM discussions').get().c
if (discCount === 0) {
  const nowMs = Date.now()
  const insDisc = db.prepare(
    `INSERT INTO discussions
      (id, user_id, author_name, author_role, title, body, topic, neighbourhood, tags_json, upvotes, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const insReply = db.prepare(
    `INSERT INTO discussion_replies
      (id, discussion_id, user_id, author_name, author_role, body, is_official, upvotes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )

  insDisc.run(
    'disc-seed-1',
    DEMO_ADMIN.id,
    DEMO_ADMIN.name,
    'Administrator',
    'Which local crossings need audible pedestrian signals first?',
    'We are compiling community input for next quarter’s accessibility grant proposal. Share the intersections where audible chimes, longer crossing timers, or tactile curb plates would make the biggest daily difference for your route.',
    'Visual & Braille',
    'Maplewood',
    JSON.stringify(['Crosswalks', 'Audio cues', 'Priority']),
    38,
    1,
    new Date(nowMs - 1000 * 60 * 60 * 48).toISOString(),
    new Date(nowMs - 1000 * 60 * 60 * 3).toISOString(),
  )
  insReply.run(
    'drep-seed-1',
    'disc-seed-1',
    DEMO_USER.id,
    DEMO_USER.name,
    'Accessibility Advocate',
    'Cedar Ave & 2nd St outside the library is my #1 pick. The walk phase only lasts 14 seconds right now and there is no beep when crossing.',
    0,
    19,
    new Date(nowMs - 1000 * 60 * 60 * 26).toISOString(),
  )
  insReply.run(
    'drep-seed-2',
    'disc-seed-1',
    null,
    'Hannah C.',
    'Caregiver',
    'Seconding Cedar & 2nd, plus adding Birch Terrace near Oakridge Clinic — mornings are very busy with medical drop-offs.',
    0,
    12,
    new Date(nowMs - 1000 * 60 * 60 * 14).toISOString(),
  )
  insReply.run(
    'drep-seed-3',
    'disc-seed-1',
    DEMO_ADMIN.id,
    DEMO_ADMIN.name,
    'Administrator',
    'Both Cedar Ave & 2nd St and Birch Terrace are now shortlisted in the draft proposal. Keep suggestions coming through the end of the month!',
    1,
    15,
    new Date(nowMs - 1000 * 60 * 60 * 3).toISOString(),
  )

  insDisc.run(
    'disc-seed-2',
    DEMO_USER.id,
    DEMO_USER.name,
    'Accessibility Advocate',
    'Best quiet hours and sensory-friendly cafes around town?',
    'Trying to build a community list of welcoming spots with lower background music, natural lighting, and calm seating corners for studying or meeting friends. What local venues have surprised you in a good way?',
    'Sensory & Quiet',
    'Riverside',
    JSON.stringify(['Quiet zone', 'Low glare', 'Cafes']),
    27,
    0,
    new Date(nowMs - 1000 * 60 * 60 * 36).toISOString(),
    new Date(nowMs - 1000 * 60 * 60 * 9).toISOString(),
  )
  insReply.run(
    'drep-seed-4',
    'disc-seed-2',
    null,
    'Tomasz W.',
    'Resident',
    'Harvest Fresh Co-op keeps music off and overhead LEDs dimmed every Tuesday 9–11 AM. The back alcove at Maplewood Civic Library is also fantastic.',
    0,
    11,
    new Date(nowMs - 1000 * 60 * 60 * 9).toISOString(),
  )

  insDisc.run(
    'disc-seed-3',
    null,
    'Priya S.',
    'Local Venue',
    'Tips for small shops adding an affordable threshold ramp?',
    'We upgraded our front entry last month and a few neighbouring shopkeepers asked about suppliers, slope ratios, and portable vs. permanent ramps that stay flush on older sidewalks. Happy to share measurements!',
    'Ramps & Entrances',
    'Maplewood',
    JSON.stringify(['Small business', 'Ramps', 'How-to']),
    23,
    0,
    new Date(nowMs - 1000 * 60 * 60 * 20).toISOString(),
    new Date(nowMs - 1000 * 60 * 60 * 6).toISOString(),
  )
  insReply.run(
    'drep-seed-5',
    'disc-seed-3',
    null,
    'Jonas L.',
    'Resident',
    'Aiming for a 1:12 slope or gentler with non-slip brushed aluminum and a subtle bright edge strip makes a huge difference in wet weather.',
    0,
    9,
    new Date(nowMs - 1000 * 60 * 60 * 6).toISOString(),
  )

  insDisc.run(
    'disc-seed-4',
    null,
    'Nadia B.',
    'Resident',
    'Could we add shaded rest benches every 100 m along Canal Road?',
    'The flat riverside path is great for wheelchairs and walkers, but between the station hub and the grocery co-op there is a long sunny stretch with no sturdy seating or armrests.',
    'Restrooms & Seating',
    'Riverside',
    JSON.stringify(['Seating', 'Shade', 'Walking route']),
    16,
    0,
    new Date(nowMs - 1000 * 60 * 60 * 11).toISOString(),
    new Date(nowMs - 1000 * 60 * 60 * 11).toISOString(),
  )
}

// Seed sample community comments & helpful tips on reports if empty
const commentCount = db.prepare('SELECT COUNT(*) AS c FROM report_comments').get().c
if (commentCount === 0) {
  const nowMs = Date.now()
  const insComment = db.prepare(
    `INSERT INTO report_comments (id, submission_id, user_id, author_name, author_role, kind, body, helpful_votes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
  const sub1 = db.prepare("SELECT id FROM submissions WHERE id = 'sub-seed-1'").get()
  const sub3 = db.prepare("SELECT id FROM submissions WHERE id = 'sub-seed-3'").get()
  if (sub1) {
    insComment.run(
      'rcm-seed-1',
      sub1.id,
      DEMO_USER.id,
      DEMO_USER.name,
      'Accessibility Advocate',
      'helpful_tip',
      'Until the bollard lights are replaced, entering from the well-lit east plaza walkway is much easier to see after 6 PM.',
      9,
      new Date(nowMs - 1000 * 60 * 60 * 10).toISOString(),
    )
    insComment.run(
      'rcm-seed-2',
      sub1.id,
      null,
      'David K.',
      'Resident',
      'confirm_issue',
      'Walked past last night around 7:30 PM — both lights are still out. Glad to see work order #4821 is scheduled.',
      4,
      new Date(nowMs - 1000 * 60 * 60 * 5).toISOString(),
    )
  }
  if (sub3) {
    insComment.run(
      'rcm-seed-3',
      sub3.id,
      null,
      'Jonas L.',
      'Resident',
      'helpful_tip',
      'The crosswalk 30 metres north by Cedar Ave stays clear during morning deliveries and has flush curb cuts on both sides.',
      7,
      new Date(nowMs - 1000 * 60 * 60 * 4).toISOString(),
    )
  }
}

// Seed a starter bookmark for demo member if empty
const bmCount = db.prepare('SELECT COUNT(*) AS c FROM report_bookmarks').get().c
if (bmCount === 0) {
  const sub1 = db.prepare("SELECT id FROM submissions WHERE id = 'sub-seed-1'").get()
  const maya = db.prepare('SELECT id FROM users WHERE id = ?').get(DEMO_USER.id)
  if (sub1 && maya) {
    db.prepare(
      `INSERT OR IGNORE INTO report_bookmarks (id, user_id, submission_id, created_at)
       VALUES (?, ?, ?, ?)`,
    ).run('bmk-seed-1', maya.id, sub1.id, new Date().toISOString())
  }
}

cleanupExpiredRows()
