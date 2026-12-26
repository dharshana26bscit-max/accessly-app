import {
  AlignJustify,
  Award,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Contrast,
  Footprints,
  Heart,
  LogIn,
  LogOut,
  Moon,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Type,
  ZapOff,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type {
  AccessibilitySettings,
  AccessibilitySubmission,
  AppState,
  AuthAuditEvent,
  AuthSession,
  BadgeDef,
  Place,
} from '../types'
import {
  fetchAuthAuditLog,
  formatSessionExpiry,
  getInitials,
} from '../utils/auth'
import {
  computeBadges,
  computePoints,
  getContributorLevel,
  scoreTone,
} from '../utils/scoring'
import { categoryTint } from '../utils/categoryTint'
import {
  STATUS_META,
  fetchSubmissions,
  formatRelativeDate,
} from '../utils/submissions'
import { CategoryIcon } from './Icons'
import { ReportTrackerPanel } from './ReportTracker'

interface ProgressViewProps {
  state: AppState
  session: AuthSession | null
  bookmarkedReportIds?: string[]
  onToggleReportBookmark?: (submissionId: string, label?: string) => void
  onUpdateSettings: (patch: Partial<AccessibilitySettings>) => void
  onOpenPlace: (place: Place) => void
  onToggleSave: (placeId: string) => void
  onDeleteAudit: (auditId: string) => void
  onResetDemoData: () => void
  onStartAudit: () => void
  onOpenAuth: (mode: 'login' | 'register') => void
  onSignOut: () => void
  onTrackCode: (code: string) => void
}

function BadgeGlyph({ icon }: { icon: BadgeDef['icon'] }) {
  switch (icon) {
    case 'award':
      return <Award className="w-5 h-5" />
    case 'footprints':
      return <Footprints className="w-5 h-5" />
    case 'shield':
      return <Shield className="w-5 h-5" />
    case 'sparkles':
      return <Sparkles className="w-5 h-5" />
    case 'bookmark':
      return <Bookmark className="w-5 h-5" />
    case 'heart':
      return <Heart className="w-5 h-5" />
  }
}

export function ProgressView({
  state,
  session,
  bookmarkedReportIds = [],
  onToggleReportBookmark,
  onUpdateSettings,
  onOpenPlace,
  onToggleSave,
  onDeleteAudit,
  onResetDemoData,
  onStartAudit,
  onOpenAuth,
  onSignOut,
  onTrackCode,
}: ProgressViewProps) {
  const [section, setSection] = useState<'track' | 'audits' | 'saved' | 'badges' | 'settings'>('track')
  const [confirmReset, setConfirmReset] = useState(false)
  const [auditEvents, setAuditEvents] = useState<AuthAuditEvent[]>([])
  const [myReports, setMyReports] = useState<AccessibilitySubmission[]>([])
  const [allReports, setAllReports] = useState<AccessibilitySubmission[]>([])
  const [trackerCode, setTrackerCode] = useState('')

  useEffect(() => {
    let active = true
    void fetchSubmissions().then((res) => {
      if (active && res.ok) setAllReports(res.submissions)
    })
    return () => {
      active = false
    }
  }, [bookmarkedReportIds.length])

  useEffect(() => {
    if (!session) {
      return
    }
    let active = true
    void Promise.all([
      fetchAuthAuditLog(),
      fetchSubmissions({ mine: true }),
    ]).then(([events, mineRes]) => {
      if (!active) return
      setAuditEvents(events)
      if (mineRes.ok) setMyReports(mineRes.submissions)
    })
    return () => {
      active = false
    }
  }, [session])

  const savedReports = allReports.filter((r) => bookmarkedReportIds.includes(r.id))

  const points = computePoints(state)
  const level = getContributorLevel(points)
  const badges = computeBadges(state)
  const unlockedCount = badges.filter((b) => b.current >= b.goal).length
  const savedPlaces = state.places.filter((p) => state.savedPlaceIds.includes(p.id))

  return (
    <div className="space-y-5 safe-pt pb-6 animate-fade-in">
      <header className="pt-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
          Your saved progress
        </h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Track check-ins, bookmarked spots, badges, and display preferences.
        </p>
      </header>

      {/* Account & Source Authentication Status */}
      <section className="app-card rounded-[1.75rem] p-5 space-y-4">
        {session ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center font-extrabold text-sm shrink-0">
                  {getInitials(session.name)}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold truncate">{session.name}</h2>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--good-soft)] text-[var(--good)] text-[10px] font-extrabold">
                      <ShieldCheck className="w-3 h-3" />
                      SQLite Verified
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                    {session.email} · {session.role} · Session {formatSessionExpiry(session.expiresAt)}
                  </p>
                  <p className="text-[11px] font-mono text-[var(--text-subtle)] truncate mt-0.5">
                    Origin: {session.sourceOrigin} · Nonce: {session.nonce.slice(0, 10)}…
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            {auditEvents.length > 0 && (
              <div className="pt-3 border-t border-[var(--border)]">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-2">
                  Recent Database Security Log
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {auditEvents.slice(0, 4).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface-muted)] text-[11px]"
                    >
                      <span className="font-bold text-[var(--text)] truncate">
                        {ev.event.replaceAll('_', ' ')}
                      </span>
                      <span className="text-[var(--text-subtle)] shrink-0">
                        {new Date(ev.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold">Browsing as Guest</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Sign in or create a source-verified account to sign your check-ins and barrier alerts.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="px-3.5 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Contributor Impact Card */}
      <section className="app-card rounded-[1.75rem] p-5 space-y-4">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm shrink-0">
            <Award className="w-7 h-7" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
              Level {level.level} · {level.title}
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-extrabold tracking-tight">{points} pts</span>
              <span className="text-xs font-medium text-[var(--text-subtle)]">
                of {level.nextGoal} to next tier
              </span>
            </div>
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
            style={{ width: `${Math.max(8, level.percent)}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <div className="p-3 rounded-2xl bg-[var(--surface-muted)] text-center">
            <div className="text-lg font-extrabold">{state.audits.length}</div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Check-Ins</div>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--surface-muted)] text-center">
            <div className="text-lg font-extrabold">{savedPlaces.length + savedReports.length}</div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Saved</div>
          </div>
          <div className="p-3 rounded-2xl bg-[var(--surface-muted)] text-center">
            <div className="text-lg font-extrabold">
              {unlockedCount}/{badges.length}
            </div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">Badges</div>
          </div>
        </div>
      </section>

      {/* Section tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label="Progress sections">
        {(
          [
            { id: 'track', label: `Track Reports${session ? ` (${myReports.length})` : ''}` },
            { id: 'audits', label: `History (${state.audits.length})` },
            { id: 'saved', label: `Saved (${savedPlaces.length + savedReports.length})` },
            { id: 'badges', label: `Badges (${unlockedCount})` },
            { id: 'settings', label: 'Accessibility' },
          ] as const
        ).map((tab) => {
          const active = section === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(tab.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Track Submitted Reports */}
      {section === 'track' && (
        <section className="space-y-4 animate-fade-in">
          {session && myReports.length > 0 && (
            <div className="app-card rounded-[1.75rem] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold">Your submitted reports</h2>
                <span className="text-xs font-bold text-[var(--text-subtle)]">
                  Tap any row to inspect timeline
                </span>
              </div>
              <div className="space-y-2">
                {myReports.map((rep) => {
                  const st = STATUS_META[rep.status]
                  return (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => {
                        setTrackerCode(rep.referenceCode)
                        onTrackCode(rep.referenceCode)
                      }}
                      className="w-full p-3.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] hover:border-[var(--accent)]/50 transition-colors flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                            {rep.referenceCode}
                          </span>
                          <span className="text-sm font-extrabold truncate">{rep.title}</span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                          {rep.location} · Updated {formatRelativeDate(rep.updatedAt)}
                        </p>
                      </div>
                      <span
                        className="text-[11px] font-extrabold px-2.5 py-1 rounded-full shrink-0"
                        style={{ backgroundColor: st.bg, color: st.color }}
                      >
                        {st.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="app-card rounded-[1.75rem] p-5 space-y-3">
            <div>
              <h2 className="text-base font-extrabold">Look up report by reference code</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Enter any tracking code (`ACC-XXXX`) to see its live status and admin response history.
              </p>
            </div>
            <ReportTrackerPanel
              key={trackerCode || 'default'}
              initialCode={trackerCode}
              session={session}
              bookmarkedIds={bookmarkedReportIds}
              onToggleBookmark={onToggleReportBookmark}
            />
          </div>
        </section>
      )}

      {/* Audit History */}
      {section === 'audits' && (
        <section className="space-y-3 animate-fade-in">
          {state.audits.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center space-y-3">
              <ClipboardCheck className="w-9 h-9 text-[var(--text-subtle)] mx-auto" />
              <div>
                <h2 className="text-base font-extrabold">No check-ins yet</h2>
                <p className="text-sm text-[var(--text-muted)] mt-1">
                  Complete your first local accessibility audit to save your results here.
                </p>
              </div>
              <button
                type="button"
                onClick={onStartAudit}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer"
              >
                Start First Check-In
              </button>
            </div>
          ) : (
            state.audits.map((audit) => {
              const tone = scoreTone(audit.score)
              return (
                <article key={audit.id} className="app-card rounded-3xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${categoryTint(audit.category)}`}
                      >
                        <CategoryIcon category={audit.category} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-extrabold truncate">{audit.placeName}</h2>
                        <p className="text-xs text-[var(--text-muted)]">
                          {audit.neighbourhood} · {audit.completedAt} · +{audit.pointsEarned} pts
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="text-xs font-extrabold px-2.5 py-1 rounded-full"
                        style={{ backgroundColor: tone.bg, color: tone.color }}
                      >
                        {audit.score}/100
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteAudit(audit.id)}
                        aria-label={`Delete audit for ${audit.placeName}`}
                        className="p-1.5 rounded-xl text-[var(--text-subtle)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {audit.note && (
                    <p className="text-xs text-[var(--text)] bg-[var(--surface-muted)] rounded-xl p-3 leading-relaxed">
                      {audit.note}
                    </p>
                  )}
                  {audit.barrierTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {audit.barrierTags.map((t) => (
                        <span
                          key={t}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bad-soft)] text-[var(--bad)]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              )
            })
          )}
        </section>
      )}

      {/* Saved Reports & Places */}
      {section === 'saved' && (
        <section className="space-y-5 animate-fade-in">
          {/* Saved / Bookmarked Accessibility Reports */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-base font-extrabold">
                Bookmarked Reports ({savedReports.length})
              </h2>
              <span className="text-xs font-medium text-[var(--text-subtle)]">
                {session ? 'Synced to SQLite' : 'Saved on this device'}
              </span>
            </div>

            {savedReports.length === 0 ? (
              <div className="app-card rounded-3xl p-6 text-center">
                <Bookmark className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-2" />
                <div className="text-sm font-extrabold">No bookmarked reports yet</div>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Tap <strong>Save</strong> on any accessibility report in Reports, Map, or Feedback to keep track of it here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {savedReports.map((rep) => {
                  const st = STATUS_META[rep.status]
                  return (
                    <article
                      key={rep.id}
                      className="app-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onTrackCode(rep.referenceCode)}
                        className="flex-1 min-w-[200px] text-left cursor-pointer space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded bg-[var(--surface-muted)] border border-[var(--border)]">
                            {rep.referenceCode}
                          </span>
                          <span
                            className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {st.label}
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold leading-snug">{rep.title}</h3>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {rep.location} · {rep.neighbourhood} · Updated{' '}
                          {formatRelativeDate(rep.updatedAt)}
                        </p>
                      </button>

                      {onToggleReportBookmark && (
                        <button
                          type="button"
                          onClick={() => onToggleReportBookmark(rep.id, rep.referenceCode)}
                          aria-label={`Remove bookmark for ${rep.referenceCode}`}
                          className="p-2 rounded-xl text-[var(--accent)] bg-[var(--accent-soft)] cursor-pointer shrink-0"
                        >
                          <Bookmark className="w-4 h-4" fill="currentColor" />
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </div>

          {/* Saved Places */}
          <div className="space-y-3">
            <h2 className="text-base font-extrabold px-1">
              Saved Places ({savedPlaces.length})
            </h2>
            {savedPlaces.length === 0 ? (
              <div className="app-card rounded-3xl p-6 text-center">
                <Bookmark className="w-8 h-8 text-[var(--text-subtle)] mx-auto mb-2" />
                <h3 className="text-sm font-extrabold">No saved places yet</h3>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Tap the bookmark icon on any spot in Explore to keep it handy offline.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {savedPlaces.map((place) => {
                  const tone = scoreTone(place.score)
                  return (
                    <div
                      key={place.id}
                      className="app-card rounded-3xl p-4 flex items-center gap-3"
                    >
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${categoryTint(place.category)}`}
                      >
                        <CategoryIcon category={place.category} />
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenPlace(place)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-extrabold truncate">{place.name}</h3>
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0"
                            style={{ backgroundColor: tone.bg, color: tone.color }}
                          >
                            {place.score}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                          {place.address} · {place.distanceKm.toFixed(1)} km
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSave(place.id)}
                        aria-label={`Remove ${place.name} from saved`}
                        className="p-2 rounded-xl text-[var(--accent)] bg-[var(--accent-soft)] cursor-pointer shrink-0"
                      >
                        <Bookmark className="w-4 h-4" fill="currentColor" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Badges */}
      {section === 'badges' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-fade-in">
          {badges.map((badge) => {
            const unlocked = badge.current >= badge.goal
            const pct = Math.min(100, Math.round((badge.current / badge.goal) * 100))
            return (
              <div
                key={badge.id}
                className={`app-card rounded-3xl p-4 flex items-start gap-3.5 ${
                  unlocked ? 'border-[var(--accent)]/40' : 'opacity-85'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    unlocked
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'bg-[var(--surface-muted)] text-[var(--text-subtle)]'
                  }`}
                >
                  <BadgeGlyph icon={badge.icon} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-extrabold">{badge.title}</h2>
                    {unlocked && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--good)] shrink-0" aria-label="Unlocked" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-snug">
                    {badge.description}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: unlocked ? 'var(--good)' : 'var(--accent)',
                        }}
                      />
                    </div>
                    <span className="text-[11px] font-bold text-[var(--text-subtle)] shrink-0">
                      {Math.min(badge.current, badge.goal)}/{badge.goal}
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </section>
      )}

      {/* Accessibility Preferences */}
      {section === 'settings' && (
        <section className="space-y-3 animate-fade-in">
          <div className="app-card rounded-3xl divide-y divide-[var(--border)] overflow-hidden">
            <SettingToggle
              icon={state.settings.theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              title="Dark Theme"
              description="Low-glare palette designed for dim environments."
              checked={state.settings.theme === 'dark'}
              onChange={(checked) => onUpdateSettings({ theme: checked ? 'dark' : 'light' })}
            />
            <SettingToggle
              icon={<Type className="w-4 h-4" />}
              title="Larger Text"
              description="Increases reading size across all screens and labels."
              checked={state.settings.largeText}
              onChange={(checked) => onUpdateSettings({ largeText: checked })}
            />
            <SettingToggle
              icon={<Contrast className="w-4 h-4" />}
              title="High Contrast"
              description="Strengthens borders, ink contrast, and interactive highlights."
              checked={state.settings.highContrast}
              onChange={(checked) => onUpdateSettings({ highContrast: checked })}
            />
            <SettingToggle
              icon={<AlignJustify className="w-4 h-4" />}
              title="Reading Spacing"
              description="Adds gentle letter and line spacing for easier scanning."
              checked={Boolean(state.settings.comfortableSpacing)}
              onChange={(checked) => onUpdateSettings({ comfortableSpacing: checked })}
            />
            <SettingToggle
              icon={<ZapOff className="w-4 h-4" />}
              title="Reduce Motion"
              description="Turns off slide and pop transitions throughout the app."
              checked={state.settings.reducedMotion}
              onChange={(checked) => onUpdateSettings({ reducedMotion: checked })}
            />
          </div>

          <div className="app-card rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold">Demo Data</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Restore initial neighbourhood places, updates, and settings.
              </p>
            </div>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData()
                    setConfirmReset(false)
                  }}
                  className="px-3 py-2 rounded-xl bg-[var(--bad)] text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Reset
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--bad)] hover:text-[var(--bad)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Data
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}

function SettingToggle({
  icon,
  title,
  description,
  checked,
  onChange,
}: {
  icon: React.ReactNode
  title: string
  description: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-extrabold">{title}</div>
          <p className="text-xs text-[var(--text-muted)] leading-snug">{description}</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
          checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  )
}
