import {
  Activity,
  Bookmark,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  KeyRound,
  Lock,
  LogIn,
  MapPin,
  Plus,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type {
  AccessibilitySubmission,
  AuthAuditEvent,
  AuthSession,
  MemberRole,
  SubmissionSeverity,
  SubmissionStatus,
  UserProfile,
  UserProfileStats,
} from '../types'
import {
  changeUserPassword,
  evaluatePasswordStrength,
  fetchAuthAuditLog,
  fetchUserProfile,
  getInitials,
  updateUserProfile,
} from '../utils/auth'
import {
  deleteMySubmission,
  fetchSubmissions,
  formatRelativeDate,
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  updateMySubmission,
} from '../utils/submissions'

interface ProfileViewProps {
  session: AuthSession | null
  onOpenAuth: (mode: 'login' | 'register') => void
  onSessionUpdated: (session: AuthSession) => void
  onTrackCode: (code: string) => void
  onOpenReport: () => void
  onNotify: (message: string) => void
}

type ProfileSubTab = 'info' | 'reports' | 'security'

const NEIGHBOURHOODS = ['Maplewood', 'Cedar Park', 'Riverfront', 'Oakridge', 'Downtown']

const COMMUNITY_ROLES: MemberRole[] = [
  'Resident',
  'Accessibility Advocate',
  'Caregiver',
  'Local Venue',
]

const ACCESSIBILITY_NEED_OPTIONS = [
  'Wheelchair / Mobility',
  'Low Vision / Screen Reader',
  'Deaf / Hard of Hearing',
  'Sensory Friendly',
  'Step-Free Routes',
  'Stroller / Caregiver',
  'Seating & Rest Stops',
]

export function ProfileView({
  session,
  onOpenAuth,
  onSessionUpdated,
  onTrackCode,
  onOpenReport,
  onNotify,
}: ProfileViewProps) {
  const [subTab, setSubTab] = useState<ProfileSubTab>('info')
  const [loading, setLoading] = useState<boolean>(Boolean(session))
  const [loadError, setLoadError] = useState<string | null>(null)

  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [stats, setStats] = useState<UserProfileStats | null>(null)

  // Personal info form state
  const [name, setName] = useState('')
  const [neighbourhood, setNeighbourhood] = useState('Maplewood')
  const [role, setRole] = useState<MemberRole>('Resident')
  const [phone, setPhone] = useState('')
  const [bio, setBio] = useState('')
  const [accessibilityNeeds, setAccessibilityNeeds] = useState<string[]>([])
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)

  // Submitted reports state
  const [reports, setReports] = useState<AccessibilitySubmission[]>([])
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportQuery, setReportQuery] = useState('')
  const [reportStatusFilter, setReportStatusFilter] = useState<SubmissionStatus | 'all'>('all')
  const [editingReportId, setEditingReportId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editLocation, setEditLocation] = useState('')
  const [editLandmark, setEditLandmark] = useState('')
  const [editNeighbourhood, setEditNeighbourhood] = useState('Maplewood')
  const [editSeverity, setEditSeverity] = useState<SubmissionSeverity>('medium')
  const [editDescription, setEditDescription] = useState('')
  const [savingReport, setSavingReport] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Security tab state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [auditEvents, setAuditEvents] = useState<AuthAuditEvent[]>([])

  useEffect(() => {
    if (!session) return
    let active = true

    void Promise.all([
      fetchUserProfile(),
      fetchSubmissions({ mine: true }),
      fetchAuthAuditLog(),
    ]).then(([profileRes, reportsRes, auditRes]) => {
      if (!active) return
      if (profileRes.ok) {
        setProfile(profileRes.profile)
        setStats(profileRes.stats)
        setName(profileRes.profile.name)
        setNeighbourhood(profileRes.profile.neighbourhood)
        setRole(profileRes.profile.role)
        setPhone(profileRes.profile.phone)
        setBio(profileRes.profile.bio)
        setAccessibilityNeeds(profileRes.profile.accessibilityNeeds)
        setLoadError(null)
      } else {
        setLoadError(profileRes.error)
      }

      if (reportsRes.ok) {
        setReports(reportsRes.submissions)
      }
      setAuditEvents(auditRes)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [session])

  const filteredReports = useMemo(() => {
    const q = reportQuery.trim().toLowerCase()
    return reports.filter((r) => {
      if (reportStatusFilter !== 'all' && r.status !== reportStatusFilter) return false
      if (!q) return true
      return (
        r.title.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.referenceCode.toLowerCase().includes(q) ||
        r.neighbourhood.toLowerCase().includes(q)
      )
    })
  }, [reports, reportQuery, reportStatusFilter])

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(newPassword),
    [newPassword],
  )

  const refreshReports = async () => {
    setReportsLoading(true)
    const [reportsRes, profileRes] = await Promise.all([
      fetchSubmissions({ mine: true }),
      fetchUserProfile(),
    ])
    if (reportsRes.ok) setReports(reportsRes.submissions)
    if (profileRes.ok) {
      setProfile(profileRes.profile)
      setStats(profileRes.stats)
    }
    setReportsLoading(false)
  }

  const toggleNeed = (need: string) => {
    setAccessibilityNeeds((prev) =>
      prev.includes(need) ? prev.filter((item) => item !== need) : [...prev, need],
    )
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setProfileError(null)
    if (name.trim().length < 2) {
      setProfileError('Please enter your full name (at least 2 characters).')
      return
    }
    setSavingProfile(true)
    const res = await updateUserProfile({
      name: name.trim(),
      neighbourhood,
      role,
      bio: bio.trim(),
      phone: phone.trim(),
      accessibilityNeeds,
    })
    setSavingProfile(false)

    if (!res.ok) {
      setProfileError(res.error)
      return
    }

    setProfile(res.profile)
    onSessionUpdated(res.session)
    onNotify('Profile updated and saved')

    const auditRes = await fetchAuthAuditLog()
    setAuditEvents(auditRes)
  }

  const startEditingReport = (r: AccessibilitySubmission) => {
    setEditingReportId(r.id)
    setConfirmDeleteId(null)
    setEditTitle(r.title)
    setEditLocation(r.location)
    setEditLandmark(r.landmarkNote ?? '')
    setEditNeighbourhood(r.neighbourhood)
    setEditSeverity(r.severity)
    setEditDescription(r.description)
  }

  const handleSaveReportEdit = async (e: React.FormEvent, id: string) => {
    e.preventDefault()
    if (editTitle.trim().length < 4 || editLocation.trim().length < 3 || editDescription.trim().length < 10) {
      onNotify('Please provide a valid title, location, and description.')
      return
    }
    setSavingReport(true)
    const res = await updateMySubmission(id, {
      title: editTitle.trim(),
      location: editLocation.trim(),
      landmarkNote: editLandmark.trim(),
      neighbourhood: editNeighbourhood,
      severity: editSeverity,
      description: editDescription.trim(),
    })
    setSavingReport(false)

    if (!res.ok) {
      onNotify(res.error)
      return
    }

    setReports((prev) => prev.map((item) => (item.id === id ? res.submission : item)))
    setEditingReportId(null)
    onNotify('Report details updated')
  }

  const handleDeleteReport = async (id: string) => {
    setDeletingId(id)
    const res = await deleteMySubmission(id)
    setDeletingId(null)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setReports((prev) => prev.filter((r) => r.id !== id))
    setConfirmDeleteId(null)
    onNotify('Report deleted')
    const profileRes = await fetchUserProfile()
    if (profileRes.ok) setStats(profileRes.stats)
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPasswordError(null)
    if (!currentPassword) {
      setPasswordError('Please enter your current password.')
      return
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.')
      return
    }
    setChangingPassword(true)
    const res = await changeUserPassword({ currentPassword, newPassword })
    setChangingPassword(false)

    if (!res.ok) {
      setPasswordError(res.error)
      return
    }

    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    onNotify('Password updated securely')
    const auditRes = await fetchAuthAuditLog()
    setAuditEvents(auditRes)
  }

  if (!session) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-8 text-center shadow-[var(--shadow-card)]">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-4">
            <User className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)]">
            Your Accessly Profile
          </h1>
          <p className="mt-2 text-sm text-[var(--text-muted)] max-w-md mx-auto">
            Sign in or create a free community account to manage your personal details, accessibility
            preferences, submitted reports, and security activity.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)] text-sm font-extrabold hover:bg-[var(--surface)] transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Create Account
            </button>
          </div>
        </div>
      </div>
    )
  }

  const displayName = profile?.name ?? session.name
  const displayRole = profile?.role ?? session.role
  const displayNeighbourhood = profile?.neighbourhood ?? session.neighbourhood
  const isVerified = profile?.sourceVerified ?? session.sourceVerified

  return (
    <div className="space-y-6">
      {/* Profile Hero Header */}
      <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center text-xl font-extrabold shrink-0 shadow-sm">
              {getInitials(displayName)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)] truncate">
                  {displayName}
                </h1>
                {isVerified && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--good-soft)] text-[var(--good)] text-xs font-bold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Source Verified
                  </span>
                )}
                {displayRole === 'Administrator' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0f172a] text-[#7de2d1] text-xs font-extrabold">
                    <Shield className="w-3.5 h-3.5" />
                    Administrator
                  </span>
                )}
              </div>
              <p className="text-sm text-[var(--text-muted)] truncate">{session.email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)]">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {displayNeighbourhood}
                </span>
                <span>•</span>
                <span className="font-semibold">{displayRole}</span>
                {profile?.createdAt && (
                  <>
                    <span>•</span>
                    <span>Member since {new Date(profile.createdAt).toLocaleDateString()}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Accessibility Report
          </button>
        </div>

        {/* Summary Stats */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] p-4">
            <div className="text-xs font-bold text-[var(--text-muted)]">Submitted Reports</div>
            <div className="mt-1 text-2xl font-extrabold text-[var(--text)]">
              {stats?.submittedCount ?? reports.length}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] p-4">
            <div className="text-xs font-bold text-[var(--text-muted)]">Active / Pending</div>
            <div className="mt-1 text-2xl font-extrabold text-[var(--warn)]">
              {(stats?.pendingCount ?? 0) + (stats?.inProgressCount ?? 0)}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] p-4">
            <div className="text-xs font-bold text-[var(--text-muted)]">Resolved</div>
            <div className="mt-1 text-2xl font-extrabold text-[var(--good)]">
              {stats?.resolvedCount ?? 0}
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] p-4">
            <div className="text-xs font-bold text-[var(--text-muted)]">Saved & Comments</div>
            <div className="mt-1 flex items-center gap-2 text-lg font-extrabold text-[var(--text)]">
              <span className="inline-flex items-center gap-1">
                <Bookmark className="w-4 h-4 text-[var(--accent)]" />
                {stats?.bookmarksCount ?? 0}
              </span>
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                · {stats?.commentsCount ?? 0} comments
              </span>
            </div>
          </div>
        </div>

        {/* Sub-tab Switcher */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-[var(--border)] pt-4">
          <button
            type="button"
            onClick={() => setSubTab('info')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              subTab === 'info'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <User className="w-4 h-4" />
            Personal Info
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              subTab === 'reports'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Activity className="w-4 h-4" />
            Submitted Reports ({reports.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('security')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              subTab === 'security'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Lock className="w-4 h-4" />
            Security & Password
          </button>
        </div>
      </section>

      {loadError && (
        <div className="rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 p-4 text-sm font-semibold text-[var(--bad)]">
          {loadError}
        </div>
      )}

      {/* Sub-tab 1: Personal Info */}
      {subTab === 'info' && (
        <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 shadow-[var(--shadow-card)]">
          <div className="mb-5">
            <h2 className="text-lg font-extrabold text-[var(--text)]">Personal Information</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Update your profile details, primary neighbourhood, and accessibility preferences.
            </p>
          </div>

          {loading ? (
            <div className="py-8 text-sm text-[var(--text-muted)]">Loading profile details...</div>
          ) : (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-5">
              {profileError && (
                <div className="rounded-xl bg-[var(--bad-soft)] px-4 py-3 text-xs font-bold text-[var(--bad)]">
                  {profileError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    maxLength={80}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={session.email}
                    disabled
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 text-sm text-[var(--text-muted)] cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                    Primary Neighbourhood
                  </label>
                  <select
                    value={neighbourhood}
                    onChange={(e) => setNeighbourhood(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  >
                    {NEIGHBOURHOODS.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                    Community Role
                  </label>
                  {session.role === 'Administrator' ? (
                    <div className="px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 text-sm font-bold text-[var(--text-muted)]">
                      Administrator (Managed by system)
                    </div>
                  ) : (
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as MemberRole)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    >
                      {COMMUNITY_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                    Phone Number (Optional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+1 (555) 234-5678"
                    maxLength={40}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                  About / Community Bio
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={320}
                  placeholder="Share how you help make your neighbourhood more accessible..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <div className="mt-1 text-right text-[11px] text-[var(--text-muted)]">
                  {bio.length}/320
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-2">
                  Accessibility Focus & Needs
                </label>
                <div className="flex flex-wrap gap-2">
                  {ACCESSIBILITY_NEED_OPTIONS.map((need) => {
                    const selected = accessibilityNeeds.includes(need)
                    return (
                      <button
                        key={need}
                        type="button"
                        onClick={() => toggleNeed(need)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        {need}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {savingProfile ? 'Saving...' : 'Save Profile Changes'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Sub-tab 2: Submitted Reports */}
      {subTab === 'reports' && (
        <section className="space-y-4">
          <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 shadow-[var(--shadow-card)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-[var(--text)]">My Submitted Reports</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Edit report details, track status updates, or remove your submissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshReports()}
                disabled={reportsLoading}
                className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
              >
                {reportsLoading ? 'Refreshing...' : 'Refresh List'}
              </button>
            </div>

            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={reportQuery}
                  onChange={(e) => setReportQuery(e.target.value)}
                  placeholder="Search by title, location, or reference code (e.g. ACC-2026)..."
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'pending', 'in_progress', 'resolved', 'rejected'] as const).map(
                  (statusKey) => (
                    <button
                      key={statusKey}
                      type="button"
                      onClick={() => setReportStatusFilter(statusKey)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        reportStatusFilter === statusKey
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      {statusKey === 'all' ? 'All' : STATUS_META[statusKey].label}
                    </button>
                  ),
                )}
              </div>
            </div>
          </div>

          {filteredReports.length === 0 ? (
            <div className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-8 text-center">
              <p className="text-sm font-bold text-[var(--text)]">No matching reports found</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {reports.length === 0
                  ? 'You have not submitted any accessibility reports yet.'
                  : 'Try clearing your search query or status filter.'}
              </p>
              <button
                type="button"
                onClick={onOpenReport}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Submit Your First Report
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((r) => {
                const statusInfo = STATUS_META[r.status]
                const sevInfo = SEVERITY_META[r.severity]
                const subtypeInfo = r.issueSubtype ? ISSUE_SUBTYPE_META[r.issueSubtype] : null
                const photoCount = r.photos?.length ?? 0
                const isEditing = editingReportId === r.id
                const isConfirmingDelete = confirmDeleteId === r.id

                return (
                  <article
                    key={r.id}
                    className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-5 shadow-[var(--shadow-card)] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[var(--surface-muted)] text-[11px] font-extrabold text-[var(--text)]">
                          {r.referenceCode}
                        </span>
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold"
                          style={{ background: statusInfo.bg, color: statusInfo.color }}
                        >
                          {statusInfo.label}
                        </span>
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                          style={{ background: sevInfo.bg, color: sevInfo.color }}
                        >
                          {sevInfo.label}
                        </span>
                        {subtypeInfo && (
                          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                            {subtypeInfo.label}
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        <Clock className="w-3.5 h-3.5" />
                        {formatRelativeDate(r.createdAt)}
                      </span>
                    </div>

                    {isEditing ? (
                      <form
                        onSubmit={(e) => void handleSaveReportEdit(e, r.id)}
                        className="space-y-3 pt-2 border-t border-[var(--border)]"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                              Title
                            </label>
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              required
                              minLength={4}
                              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                              Location / Street
                            </label>
                            <input
                              type="text"
                              value={editLocation}
                              onChange={(e) => setEditLocation(e.target.value)}
                              required
                              minLength={3}
                              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                              Neighbourhood
                            </label>
                            <select
                              value={editNeighbourhood}
                              onChange={(e) => setEditNeighbourhood(e.target.value)}
                              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                            >
                              {NEIGHBOURHOODS.map((area) => (
                                <option key={area} value={area}>
                                  {area}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                              Severity
                            </label>
                            <select
                              value={editSeverity}
                              onChange={(e) =>
                                setEditSeverity(e.target.value as SubmissionSeverity)
                              }
                              className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                              <option value="critical">Critical</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                            Landmark Note (Optional)
                          </label>
                          <input
                            type="text"
                            value={editLandmark}
                            onChange={(e) => setEditLandmark(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[var(--text-muted)] mb-1">
                            Description
                          </label>
                          <textarea
                            rows={3}
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            required
                            minLength={10}
                            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingReportId(null)}
                            className="px-3.5 py-2 rounded-xl border border-[var(--border)] text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingReport}
                            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer"
                          >
                            {savingReport ? 'Saving...' : 'Save Changes'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div>
                          <h3 className="text-base font-extrabold text-[var(--text)]">{r.title}</h3>
                          <p className="mt-1 text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[var(--accent)]" />
                            {r.location} · {r.neighbourhood}
                            {photoCount > 0 && (
                              <span className="inline-flex items-center gap-1 ml-2 text-[var(--text)]">
                                <Camera className="w-3.5 h-3.5" />
                                {photoCount}
                              </span>
                            )}
                          </p>
                          <p className="mt-2 text-sm text-[var(--text-muted)]">{r.description}</p>
                        </div>

                        <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onTrackCode(r.referenceCode)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-extrabold cursor-pointer"
                          >
                            <Activity className="w-3.5 h-3.5" />
                            Track Timeline
                          </button>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => startEditingReport(r)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-bold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={deletingId === r.id}
                                  onClick={() => void handleDeleteReport(r.id)}
                                  className="px-3 py-1.5 rounded-xl bg-[var(--bad)] text-white text-xs font-extrabold cursor-pointer"
                                >
                                  {deletingId === r.id ? 'Deleting...' : 'Confirm Delete'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] text-xs font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(r.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs font-bold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Sub-tab 3: Security & Password */}
      {subTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 shadow-[var(--shadow-card)]">
            <div className="flex items-center gap-2 mb-4">
              <KeyRound className="w-5 h-5 text-[var(--accent)]" />
              <h2 className="text-lg font-extrabold text-[var(--text)]">Change Password</h2>
            </div>

            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
              {passwordError && (
                <div className="rounded-xl bg-[var(--bad-soft)] px-4 py-3 text-xs font-bold text-[var(--bad)]">
                  {passwordError}
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                  Current Password
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                  New Password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-[var(--text-muted)]">Strength:</span>
                  <span className="font-extrabold text-[var(--text)]">{passwordStrength.label}</span>
                </div>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {[1, 2, 3, 4].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full ${
                        passwordStrength.score >= step
                          ? passwordStrength.score >= 3
                            ? 'bg-[var(--good)]'
                            : 'bg-[var(--warn)]'
                          : 'bg-[var(--border)]'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={changingPassword}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {changingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </section>

          <section className="rounded-3xl bg-[var(--surface)] border border-[var(--border)] p-6 shadow-[var(--shadow-card)] space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--text)]">Session & Security Log</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Verification: {profile?.verificationMethod ?? 'Password & Source Origin'} · Session
                expires {new Date(session.expiresAt).toLocaleString()}
              </p>
            </div>

            {auditEvents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4">
                No recent security events recorded.
              </p>
            ) : (
              <ul className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {auditEvents.slice(0, 12).map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--text)]">
                        {ev.event}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {new Date(ev.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {ev.origin ? `Origin: ${ev.origin}` : 'Authenticated session'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
