import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  KeyRound,
  LockOpen,
  LogOut,
  MapPin,
  MessageSquareText,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  AccessibilitySubmission,
  AdminOverviewStats,
  AdminUserRecord,
  AppState,
  AuthAuditEvent,
  AuthSession,
  MemberRole,
  Place,
  SubmissionStatus,
} from '../types'
import {
  adminDeleteUser,
  adminRevokeSessions,
  adminToggleVerify,
  adminUnlockUser,
  adminUpdateUserRole,
  fetchAdminAuditLog,
  fetchAdminOverview,
  fetchAdminUsers,
  getInitials,
} from '../utils/auth'
import { scoreTone } from '../utils/scoring'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  SUBMISSION_STATUS_OPTIONS,
  adminDeleteSubmission,
  adminUpdateSubmissionStatus,
  fetchAdminSubmissions,
  formatRelativeDate,
} from '../utils/submissions'
import { PhotoGallery } from './PhotoGallery'

interface AdminDashboardViewProps {
  session: AuthSession
  state: AppState
  onResolveBarrier: (updateId: string) => void
  onReopenBarrier: (updateId: string) => void
  onDeleteUpdate: (updateId: string) => void
  onOpenPlace: (place: Place) => void
  onOpenUserDashboard: () => void
  onNotify: (msg: string) => void
}

type AdminSection = 'overview' | 'submissions' | 'users' | 'security' | 'moderation'
type LogFilter = 'all' | 'login' | 'register' | 'risk' | 'admin'

const ASSIGNABLE_ROLES: MemberRole[] = [
  'Resident',
  'Accessibility Advocate',
  'Caregiver',
  'Local Venue',
  'Administrator',
]

export function AdminDashboardView({
  session,
  state,
  onResolveBarrier,
  onReopenBarrier,
  onDeleteUpdate,
  onOpenPlace,
  onOpenUserDashboard,
  onNotify,
}: AdminDashboardViewProps) {
  const [section, setSection] = useState<AdminSection>('overview')
  const [stats, setStats] = useState<AdminOverviewStats | null>(null)
  const [users, setUsers] = useState<AdminUserRecord[]>([])
  const [events, setEvents] = useState<AuthAuditEvent[]>([])
  const [submissions, setSubmissions] = useState<AccessibilitySubmission[]>([])
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({})
  const [draftStatuses, setDraftStatuses] = useState<Record<string, SubmissionStatus>>({})
  const [subTypeFilter, setSubTypeFilter] = useState<'all' | 'complaint' | 'feedback'>('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [userQuery, setUserQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('ALL')
  const [logFilter, setLogFilter] = useState<LogFilter>('all')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [ov, us, lg, sb] = await Promise.all([
      fetchAdminOverview(),
      fetchAdminUsers(),
      fetchAdminAuditLog(),
      fetchAdminSubmissions(),
    ])
    if (!ov.ok) {
      setError(ov.error)
      setLoading(false)
      return
    }
    setStats(ov.stats)
    if (us.ok) setUsers(us.users)
    if (lg.ok) setEvents(lg.events)
    if (sb.ok) setSubmissions(sb.submissions)
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([
      fetchAdminOverview(),
      fetchAdminUsers(),
      fetchAdminAuditLog(),
      fetchAdminSubmissions(),
    ]).then(([ov, us, lg, sb]) => {
      if (!active) return
      if (!ov.ok) {
        setError(ov.error)
        setLoading(false)
        return
      }
      setStats(ov.stats)
      if (us.ok) setUsers(us.users)
      if (lg.ok) setEvents(lg.events)
      if (sb.ok) setSubmissions(sb.submissions)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  const openBarriers = useMemo(
    () => state.updates.filter((u) => u.type === 'barrier' && !u.resolved),
    [state.updates],
  )
  const resolvedBarriers = useMemo(
    () => state.updates.filter((u) => u.type === 'barrier' && u.resolved),
    [state.updates],
  )
  const lowScorePlaces = useMemo(
    () => [...state.places].filter((p) => p.score < 75).sort((a, b) => a.score - b.score),
    [state.places],
  )

  const openSubmissionsCount = useMemo(
    () => submissions.filter((s) => s.status === 'pending' || s.status === 'in_progress').length,
    [submissions],
  )
  const filteredSubmissions = useMemo(
    () => submissions.filter((s) => (subTypeFilter === 'all' ? true : s.type === subTypeFilter)),
    [submissions, subTypeFilter],
  )

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false
      if (!userQuery.trim()) return true
      const q = userQuery.toLowerCase()
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.neighbourhood.toLowerCase().includes(q)
      )
    })
  }, [users, roleFilter, userQuery])

  const filteredEvents = useMemo(() => {
    return events.filter((e) => {
      if (logFilter === 'login') return e.event.includes('LOGIN') || e.event === 'LOGOUT'
      if (logFilter === 'register') return e.event.includes('REGISTERED') || e.event.includes('VERIFICATION')
      if (logFilter === 'risk') {
        return e.event.includes('FAILED') || e.event.includes('LOCKED') || e.event.includes('MISMATCH')
      }
      if (logFilter === 'admin') return e.event.startsWith('ADMIN_')
      return true
    })
  }, [events, logFilter])

  const runAction = async (userId: string, fn: () => Promise<void>) => {
    setBusyId(userId)
    try {
      await fn()
      await loadAll()
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-6 pb-8 animate-fade-in">
      {/* ADMIN COMMAND HEADER */}
      <section
        aria-label="Administrator dashboard"
        className="relative overflow-hidden rounded-[2rem] p-6 sm:p-8 text-white shadow-[var(--shadow-card)]"
        style={{
          background:
            'linear-gradient(135deg, #0f172a 0%, #163038 55%, #0f6e66 100%)',
        }}
      >
        <div
          className="absolute -right-16 -top-20 w-72 h-72 rounded-full border border-white/10 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute right-12 -bottom-24 w-64 h-64 rounded-full bg-[#38b8ac]/20 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/12 border border-white/15 text-[11px] font-extrabold uppercase tracking-wider">
              <Shield className="w-3.5 h-3.5 text-[#7de2d1]" aria-hidden="true" />
              Administrator Console · RBAC Protected
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              Welcome back, {session.name.split(' ')[0]}
            </h1>
            <p className="text-sm text-white/80 max-w-xl">
              Monitor SQLite accounts, active sessions, security logs, and community barrier moderation in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/14 hover:bg-white/24 border border-white/20 text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh DB
            </button>
            <button
              type="button"
              onClick={onOpenUserDashboard}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white text-[#0f172a] text-xs sm:text-sm font-extrabold hover:bg-[#e7f5f3] transition-colors cursor-pointer"
            >
              View User Dashboard
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 p-4 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] text-sm font-semibold"
        >
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* ADMIN KPI GRID */}
      <section aria-label="Administrator metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <AdminKpi
          label="Registered Users"
          value={stats ? String(stats.totalUsers) : '—'}
          hint={stats ? `${stats.verifiedUsers} source verified` : 'Loading...'}
          icon={<Users className="w-4 h-4" />}
          color="var(--accent)"
          bg="var(--accent-soft)"
          onClick={() => setSection('users')}
        />
        <AdminKpi
          label="Active Sessions"
          value={stats ? String(stats.activeSessions) : '—'}
          hint={stats ? `${stats.pendingCodes} pending OTPs` : 'Loading...'}
          icon={<KeyRound className="w-4 h-4" />}
          color="var(--info)"
          bg="var(--info-soft)"
          onClick={() => setSection('users')}
        />
        <AdminKpi
          label="Locked Accounts"
          value={stats ? String(stats.lockedUsers) : '—'}
          hint={stats ? `${stats.auditEventsCount} audit events` : 'Loading...'}
          icon={<ShieldAlert className="w-4 h-4" />}
          color={stats && stats.lockedUsers > 0 ? 'var(--bad)' : 'var(--good)'}
          bg={stats && stats.lockedUsers > 0 ? 'var(--bad-soft)' : 'var(--good-soft)'}
          onClick={() => setSection('security')}
        />
        <AdminKpi
          label="Open Feedback"
          value={String(openSubmissionsCount)}
          hint={`${submissions.length} total in SQLite`}
          icon={<MessageSquareText className="w-4 h-4" />}
          color="var(--warn)"
          bg="var(--warn-soft)"
          onClick={() => setSection('submissions')}
        />
      </section>

      {/* SECTION TABS */}
      <div
        role="tablist"
        aria-label="Administrator sections"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5"
      >
        {(
          [
            { id: 'overview', label: 'Overview', icon: Activity },
            { id: 'submissions', label: `Feedback (${openSubmissionsCount})`, icon: MessageSquareText },
            { id: 'users', label: `Users (${users.length})`, icon: Users },
            { id: 'security', label: `Security Log (${events.length})`, icon: ShieldCheck },
            { id: 'moderation', label: `Moderation (${openBarriers.length})`, icon: AlertTriangle },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = section === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          )
        })}
      </div>

      {/* OVERVIEW TAB */}
      {section === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 animate-fade-in">
          {/* Role Breakdown */}
          <div className="lg:col-span-6 app-card rounded-[1.75rem] p-5 sm:p-6 space-y-4">
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
              Accounts by role
            </h2>
            <div className="space-y-3">
              {(stats?.byRole ?? []).map((row) => {
                const pct = stats?.totalUsers
                  ? Math.round((row.count / stats.totalUsers) * 100)
                  : 0
                return (
                  <div key={row.role}>
                    <div className="flex items-center justify-between text-xs sm:text-sm font-bold mb-1">
                      <span>{row.role}</span>
                      <span className="text-[var(--text-muted)]">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Neighbourhood Breakdown + DB Status */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="app-card rounded-[1.75rem] p-5 sm:p-6 space-y-3.5">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Members by neighbourhood
              </h2>
              <div className="grid grid-cols-3 gap-2.5">
                {(stats?.byNeighbourhood ?? []).map((row) => (
                  <div
                    key={row.neighbourhood}
                    className="p-3.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-center"
                  >
                    <div className="text-xl font-extrabold">{row.count}</div>
                    <div className="text-[11px] font-bold text-[var(--text-muted)] mt-0.5 truncate">
                      {row.neighbourhood}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="app-card rounded-[1.75rem] p-5 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[var(--good-soft)] text-[var(--good)] flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold">SQLite Database Online</div>
                    <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                      {stats?.dbFile ?? 'server/data/accessly.db'}
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[var(--good-soft)] text-[var(--good)] text-[11px] font-extrabold shrink-0">
                  WAL Mode
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-center">
                <div className="p-2 rounded-xl bg-[var(--surface-muted)]">
                  <div className="text-base font-extrabold">{stats?.submissionsCount ?? 0}</div>
                  <div className="text-[10.5px] font-bold text-[var(--text-muted)]">Reports</div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--surface-muted)]">
                  <div className="text-base font-extrabold">{stats?.photosCount ?? 0}</div>
                  <div className="text-[10.5px] font-bold text-[var(--text-muted)]">Photos</div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--surface-muted)]">
                  <div className="text-base font-extrabold">{stats?.checkInAuditsCount ?? 0}</div>
                  <div className="text-[10.5px] font-bold text-[var(--text-muted)]">Check-Ins</div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick Moderation Preview */}
          <div className="lg:col-span-12 app-card rounded-[1.75rem] p-5 sm:p-6 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Open barrier moderation queue
              </h2>
              <button
                type="button"
                onClick={() => setSection('moderation')}
                className="text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Open moderation
              </button>
            </div>
            {openBarriers.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] py-2">
                All reported community barriers have been resolved.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {openBarriers.slice(0, 4).map((b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--bad-soft)] text-[var(--bad)]">
                        {b.severity ?? 'medium'}
                      </span>
                      <div className="text-sm font-extrabold mt-1.5 leading-snug">{b.title}</div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        {b.location} · {b.neighbourhood}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onResolveBarrier(b.id)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--good-soft)] text-[var(--good)] text-xs font-bold shrink-0 cursor-pointer hover:opacity-90"
                    >
                      Resolve
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FEEDBACK & COMPLAINTS TRIAGE TAB */}
      {section === 'submissions' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${submissions.length})` },
                { id: 'complaint', label: `Complaints (${submissions.filter((s) => s.type === 'complaint').length})` },
                { id: 'feedback', label: `Feedback (${submissions.filter((s) => s.type === 'feedback').length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTypeFilter(t.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  subTypeFilter === t.id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {filteredSubmissions.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-[var(--text-muted)]">
              No feedback or complaints in this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSubmissions.map((item) => {
                const statusVal = draftStatuses[item.id] ?? item.status
                const noteVal = draftNotes[item.id] ?? item.adminNote ?? ''
                const sevMeta = SEVERITY_META[item.severity]
                const stMeta = STATUS_META[item.status]
                const busy = busyId === item.id
                return (
                  <article key={item.id} className="app-card rounded-3xl p-5 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-[var(--surface-muted)] border border-[var(--border)]">
                          {item.referenceCode}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            item.type === 'complaint'
                              ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                              : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          }`}
                        >
                          {item.type}
                        </span>
                        {item.issueSubtype && ISSUE_SUBTYPE_META[item.issueSubtype] && (
                          <span
                            className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: ISSUE_SUBTYPE_META[item.issueSubtype].bg,
                              color: ISSUE_SUBTYPE_META[item.issueSubtype].color,
                            }}
                          >
                            {ISSUE_SUBTYPE_META[item.issueSubtype].shortLabel}
                          </span>
                        )}
                        <span
                          className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
                          style={{ backgroundColor: sevMeta.bg, color: sevMeta.color }}
                        >
                          {sevMeta.label}
                        </span>
                      </div>

                      <span
                        className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
                        style={{ backgroundColor: stMeta.bg, color: stMeta.color }}
                      >
                        {stMeta.label}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold">{item.title}</h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        {item.location} · {item.neighbourhood} · {item.category} ·{' '}
                        {item.authorName}
                        {item.authorEmail ? ` (${item.authorEmail})` : ''} ·{' '}
                        {formatRelativeDate(item.createdAt)} · {item.upvotes} support
                      </p>
                    </div>

                    <p className="text-sm text-[var(--text)] leading-relaxed">{item.description}</p>

                    {item.obstructionTags && item.obstructionTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.obstructionTags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-muted)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <PhotoGallery
                      photos={item.photos}
                      fallbackPhotoData={item.photoData}
                      title={item.title}
                      compact
                    />

                    {/* Admin Response & Status Controls */}
                    <div className="p-3.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] space-y-3">
                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-bold text-[var(--text-muted)]">
                          Update status
                        </span>
                        <div
                          role="group"
                          aria-label={`Status options for ${item.referenceCode}`}
                          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                        >
                          {SUBMISSION_STATUS_OPTIONS.map((opt) => {
                            const meta = STATUS_META[opt]
                            const active = statusVal === opt
                            return (
                              <button
                                key={opt}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  setDraftStatuses((prev) => ({
                                    ...prev,
                                    [item.id]: opt,
                                  }))
                                }
                                className={`py-2 px-3 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                                  active
                                    ? 'border-transparent shadow-xs ring-2 ring-current/30'
                                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--border-strong)]'
                                }`}
                                style={
                                  active ? { backgroundColor: meta.bg, color: meta.color } : undefined
                                }
                              >
                                {meta.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold mb-1 text-[var(--text-muted)]">
                          Official admin response (visible to community)
                        </label>
                        <input
                          type="text"
                          value={noteVal}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Share action taken, reason for rejection, work order ID, or thank-you note..."
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-medium"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(item.id, async () => {
                              const res = await adminDeleteSubmission(item.id)
                              if (res.ok) onNotify(`Removed ${item.referenceCode}`)
                              else onNotify(res.error)
                            })
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(item.id, async () => {
                              const res = await adminUpdateSubmissionStatus(item.id, {
                                status: statusVal,
                                adminNote: noteVal,
                              })
                              if (res.ok) {
                                onNotify(
                                  `Updated ${item.referenceCode} to ${STATUS_META[statusVal].label}`,
                                )
                              } else onNotify(res.error)
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Save Response
                        </button>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* USERS MANAGEMENT TAB */}
      {section === 'users' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search users by name, email, or neighbourhood..."
                aria-label="Search registered users"
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter users by role"
              className="px-3.5 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-sm font-semibold focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="ALL">All Roles</option>
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {filteredUsers.map((u) => {
              const isSelf = u.id === session.userId
              const isLocked = Boolean(u.lockedUntil)
              const busy = busyId === u.id
              return (
                <article
                  key={u.id}
                  className="app-card rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4"
                >
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center font-extrabold text-sm shrink-0 ${
                        u.role === 'Administrator'
                          ? 'bg-[#0f172a] text-[#7de2d1] dark:bg-[#7de2d1] dark:text-[#0f172a]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      }`}
                    >
                      {getInitials(u.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm sm:text-base font-extrabold truncate">{u.name}</h3>
                        {isSelf && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--info-soft)] text-[var(--info)]">
                            You
                          </span>
                        )}
                        {u.sourceVerified ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--good-soft)] text-[var(--good)]">
                            <ShieldCheck className="w-3 h-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--warn-soft)] text-[var(--warn)]">
                            Unverified
                          </span>
                        )}
                        {isLocked && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--bad-soft)] text-[var(--bad)]">
                            Locked
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                        {u.email} · {u.neighbourhood} · {u.activeSessions} active session
                        {u.activeSessions === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>

                  {/* Admin Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Role for ${u.name}`}
                      value={u.role}
                      disabled={busy || isSelf}
                      onChange={(e) => {
                        const nextRole = e.target.value as MemberRole
                        void runAction(u.id, async () => {
                          const res = await adminUpdateUserRole(u.id, nextRole)
                          if (res.ok) onNotify(`Updated ${u.name} to ${nextRole}`)
                          else onNotify(res.error)
                        })
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold disabled:opacity-60"
                    >
                      {ASSIGNABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(u.id, async () => {
                          const res = await adminToggleVerify(u.id)
                          if (res.ok) {
                            onNotify(
                              `${u.name} marked ${res.sourceVerified ? 'verified' : 'unverified'}`,
                            )
                          } else onNotify(res.error)
                        })
                      }
                      className="px-2.5 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-bold hover:border-[var(--accent)] cursor-pointer disabled:opacity-60"
                    >
                      {u.sourceVerified ? 'Unverify' : 'Verify'}
                    </button>

                    {isLocked && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(u.id, async () => {
                            const res = await adminUnlockUser(u.id)
                            if (res.ok) onNotify(`Unlocked ${u.name}`)
                            else onNotify(res.error)
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--good-soft)] text-[var(--good)] text-xs font-bold cursor-pointer"
                      >
                        <LockOpen className="w-3.5 h-3.5" />
                        Unlock
                      </button>
                    )}

                    {u.activeSessions > 0 && !isSelf && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(u.id, async () => {
                            const res = await adminRevokeSessions(u.id)
                            if (res.ok) onNotify(`Revoked ${res.revoked} session(s) for ${u.name}`)
                            else onNotify(res.error)
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border-strong)] text-xs font-bold text-[var(--warn)] hover:bg-[var(--warn-soft)] cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Revoke
                      </button>
                    )}

                    {!isSelf &&
                      (confirmDeleteId === u.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-xl border border-[var(--border)] text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(u.id, async () => {
                                const res = await adminDeleteUser(u.id)
                                setConfirmDeleteId(null)
                                if (res.ok) onNotify(`Deleted ${u.name}`)
                                else onNotify(res.error)
                              })
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-[var(--bad)] text-white text-xs font-bold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(u.id)}
                          aria-label={`Delete ${u.name}`}
                          className="p-1.5 rounded-xl text-[var(--text-subtle)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      )}

      {/* SECURITY AUDIT LOG TAB */}
      {section === 'security' && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Events' },
                { id: 'login', label: 'Logins / Logouts' },
                { id: 'register', label: 'Registrations & OTP' },
                { id: 'risk', label: 'Failed & Locks' },
                { id: 'admin', label: 'Admin Actions' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLogFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  logFilter === f.id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="app-card rounded-[1.75rem] divide-y divide-[var(--border)] overflow-hidden">
            {filteredEvents.length === 0 ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                No security events match this filter.
              </div>
            ) : (
              filteredEvents.map((ev) => {
                const isRisk =
                  ev.event.includes('FAILED') ||
                  ev.event.includes('LOCKED') ||
                  ev.event.includes('MISMATCH')
                const isAdmin = ev.event.startsWith('ADMIN_')
                return (
                  <div
                    key={ev.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                          isRisk
                            ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                            : isAdmin
                              ? 'bg-[var(--info-soft)] text-[var(--info)]'
                              : 'bg-[var(--good-soft)] text-[var(--good)]'
                        }`}
                      >
                        {ev.event.replaceAll('_', ' ')}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold truncate">
                          {ev.email ?? 'system'}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-subtle)] truncate">
                          {ev.origin}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--text-subtle)] shrink-0">
                      {new Date(ev.created_at).toLocaleString()}
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {/* MODERATION TAB */}
      {section === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-fade-in">
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-base font-extrabold px-1">
              Barrier alerts ({openBarriers.length} open · {resolvedBarriers.length} resolved)
            </h2>
            {[...openBarriers, ...resolvedBarriers].map((item) => (
              <article key={item.id} className="app-card rounded-2xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        item.resolved
                          ? 'bg-[var(--good-soft)] text-[var(--good)]'
                          : 'bg-[var(--bad-soft)] text-[var(--bad)]'
                      }`}
                    >
                      {item.resolved ? 'Resolved' : `${item.severity ?? 'medium'} barrier`}
                    </span>
                    <h3 className="text-sm font-extrabold mt-1.5">{item.title}</h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      {item.location} · {item.neighbourhood} · Reported by {item.author}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[var(--text)] leading-relaxed">{item.description}</p>
                <div className="flex items-center gap-2 pt-1">
                  {item.resolved ? (
                    <button
                      type="button"
                      onClick={() => onReopenBarrier(item.id)}
                      className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] text-xs font-bold cursor-pointer"
                    >
                      Reopen
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onResolveBarrier(item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--good-soft)] text-[var(--good)] text-xs font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Resolved
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteUpdate(item.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>

          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-base font-extrabold px-1">
              Low-scoring spots needing review
            </h2>
            <div className="app-card rounded-[1.5rem] divide-y divide-[var(--border)] overflow-hidden">
              {lowScorePlaces.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => onOpenPlace(place)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-muted)]/60 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold truncate">{place.name}</div>
                    <div className="text-xs text-[var(--text-muted)] truncate">
                      {place.neighbourhood} · {place.verifications} checks
                    </div>
                  </div>
                  <span
                    className="text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0"
                    style={{
                      backgroundColor: scoreTone(place.score).bg,
                      color: scoreTone(place.score).color,
                    }}
                  >
                    {place.score}/100
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function AdminKpi({
  label,
  value,
  hint,
  icon,
  color,
  bg,
  onClick,
}: {
  label: string
  value: string
  hint: string
  icon: React.ReactNode
  color: string
  bg: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="app-card rounded-3xl p-4 sm:p-5 text-left hover:border-[var(--accent)]/50 transition-all cursor-pointer"
    >
      <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-3" style={{ backgroundColor: bg, color }}>
        {icon}
      </div>
      <div className="text-2xl font-extrabold tracking-tight leading-none">{value}</div>
      <div className="text-xs font-bold text-[var(--text-muted)] mt-1.5">{label}</div>
      <div className="text-[11px] font-semibold mt-0.5 truncate" style={{ color }}>
        {hint}
      </div>
    </button>
  )
}
