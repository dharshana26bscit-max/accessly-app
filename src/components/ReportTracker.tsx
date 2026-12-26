import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type {
  AccessibilitySubmission,
  AuthSession,
  SubmissionStatus,
} from '../types'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  formatRelativeDate,
  loadRecentTrackingCodes,
  trackSubmissionByCode,
} from '../utils/submissions'
import { PhotoGallery } from './PhotoGallery'
import { ReportComments } from './ReportComments'

interface ReportTrackerPanelProps {
  initialCode?: string
  session?: AuthSession | null
  bookmarkedIds?: string[]
  onToggleBookmark?: (submissionId: string, label?: string) => void
  sampleCodes?: string[]
  onTracked?: (sub: AccessibilitySubmission) => void
  onNotify?: (msg: string) => void
}

const SAMPLE_FALLBACK = ['ACC-1041', 'ACC-1042', 'ACC-1043', 'ACC-1044']

export function ReportTrackerPanel({
  initialCode = '',
  session = null,
  bookmarkedIds = [],
  onToggleBookmark,
  sampleCodes = SAMPLE_FALLBACK,
  onTracked,
  onNotify,
}: ReportTrackerPanelProps) {
  const [codeInput, setCodeInput] = useState(initialCode)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submission, setSubmission] = useState<AccessibilitySubmission | null>(null)
  const [recentCodes, setRecentCodes] = useState<string[]>(() => loadRecentTrackingCodes())

  const lookup = useCallback(
    async (rawCode: string) => {
      const clean = rawCode.trim().toUpperCase()
      if (!clean) {
        setError('Please enter a tracking code such as ACC-1041.')
        return
      }
      setLoading(true)
      setError(null)
      const res = await trackSubmissionByCode(clean)
      setLoading(false)
      if (!res.ok) {
        setSubmission(null)
        setError(res.error)
        return
      }
      setCodeInput(res.submission.referenceCode)
      setSubmission(res.submission)
      setRecentCodes(loadRecentTrackingCodes())
      onTracked?.(res.submission)
    },
    [onTracked],
  )

  useEffect(() => {
    if (!initialCode.trim()) return
    let active = true
    void trackSubmissionByCode(initialCode).then((res) => {
      if (!active) return
      if (res.ok) {
        setSubmission(res.submission)
        setRecentCodes(loadRecentTrackingCodes())
        onTracked?.(res.submission)
      } else {
        setError(res.error)
      }
    })
    return () => {
      active = false
    }
  }, [initialCode, onTracked])

  const quickCodes = Array.from(new Set([...recentCodes, ...sampleCodes])).slice(0, 6)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void lookup(codeInput)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="Enter reference code (e.g., ACC-1041)"
            aria-label="Report reference tracking code"
            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] font-mono text-sm font-bold tracking-wider uppercase focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer shrink-0"
        >
          {loading ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Search className="w-4 h-4" />
          )}
          Track Status
        </button>
      </form>

      {/* Quick recent / sample codes */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="font-bold text-[var(--text-subtle)] mr-1">
          {recentCodes.length > 0 ? 'Recent:' : 'Try:'}
        </span>
        {quickCodes.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => void lookup(c)}
            className={`px-2.5 py-1 rounded-full font-mono font-bold border transition-colors cursor-pointer ${
              submission?.referenceCode === c
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)]/50'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs sm:text-sm font-semibold"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Tracked Report Card & Visual Status Timeline */}
      {submission && (
        <div className="rounded-3xl bg-[var(--surface-muted)]/60 border border-[var(--border)] p-4 sm:p-5 space-y-4 animate-pop-in">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className="font-mono text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                  {submission.referenceCode}
                </span>
                <span
                  className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: STATUS_META[submission.status].bg,
                    color: STATUS_META[submission.status].color,
                  }}
                >
                  {STATUS_META[submission.status].label}
                </span>
                <span
                  className="text-[10.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: SEVERITY_META[submission.severity].bg,
                    color: SEVERITY_META[submission.severity].color,
                  }}
                >
                  {SEVERITY_META[submission.severity].label}
                </span>
                {submission.issueSubtype && ISSUE_SUBTYPE_META[submission.issueSubtype] && (
                  <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]">
                    {ISSUE_SUBTYPE_META[submission.issueSubtype].shortLabel}
                  </span>
                )}
              </div>
              <h3 className="text-base sm:text-lg font-extrabold leading-snug">
                {submission.title}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {submission.location} · {submission.neighbourhood}
                </span>
                <span>• Updated {formatRelativeDate(submission.updatedAt)}</span>
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleBookmark && (
                <button
                  type="button"
                  onClick={() => onToggleBookmark(submission.id, submission.referenceCode)}
                  aria-label={
                    bookmarkedIds.includes(submission.id)
                      ? `Remove bookmark for ${submission.referenceCode}`
                      : `Bookmark ${submission.referenceCode}`
                  }
                  aria-pressed={bookmarkedIds.includes(submission.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    bookmarkedIds.includes(submission.id)
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)]'
                  }`}
                >
                  <Bookmark
                    className="w-3.5 h-3.5"
                    fill={bookmarkedIds.includes(submission.id) ? 'currentColor' : 'none'}
                  />
                  {bookmarkedIds.includes(submission.id) ? 'Saved' : 'Save'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void lookup(submission.referenceCode)}
                disabled={loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* 3-Step Visual Status Stepper */}
          <StatusStepper status={submission.status} />

          {/* Official Admin Responses Thread (public responses only) */}
          {submission.responses && submission.responses.length > 0 ? (
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent)]">
                <ShieldCheck className="w-3.5 h-3.5" />
                Official Admin Responses ({submission.responses.length})
              </div>
              {submission.responses.map((resp) => (
                <div
                  key={resp.id}
                  className="p-3.5 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-extrabold text-[var(--accent)]">{resp.authorName}</span>
                    <span className="text-[var(--text-subtle)] font-medium">
                      {formatRelativeDate(resp.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">
                    {resp.body}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            submission.adminNote && (
              <div className="p-3.5 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--accent)]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Latest Official Response
                </div>
                <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">
                  {submission.adminNote}
                </p>
              </div>
            )
          )}

          {/* Description & Photos */}
          <div className="space-y-2.5">
            <p className="text-sm text-[var(--text)] leading-relaxed">{submission.description}</p>
            <PhotoGallery
              photos={submission.photos}
              fallbackPhotoData={submission.photoData}
              title={submission.title}
              compact
            />
          </div>

          {/* Chronological Status Timeline */}
          <div className="pt-3 border-t border-[var(--border)] space-y-3">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-subtle)]">
              Status History Timeline
            </h4>
            <ol className="relative space-y-3 pl-6 border-l-2 border-[var(--border)] ml-2">
              {(submission.history && submission.history.length > 0
                ? submission.history
                : [
                    {
                      id: 0,
                      status: 'pending' as SubmissionStatus,
                      note: 'Report received and saved to Accessly database.',
                      actorName: submission.authorName,
                      createdAt: submission.createdAt,
                    },
                  ]
              ).map((ev, idx, arr) => {
                const isLatest = idx === arr.length - 1
                const stMeta = STATUS_META[ev.status] ?? STATUS_META.pending
                return (
                  <li key={`${ev.id}-${idx}`} className="relative">
                    <span
                      className={`absolute -left-[31px] top-0.5 w-3.5 h-3.5 rounded-full border-2 border-[var(--surface)] ${
                        isLatest ? 'ring-4 ring-[var(--accent)]/20' : ''
                      }`}
                      style={{ backgroundColor: stMeta.color }}
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold" style={{ color: stMeta.color }}>
                        {stMeta.label}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-subtle)]">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--text)] mt-0.5 leading-snug">
                      {ev.note}
                    </p>
                    <p className="text-[11px] font-semibold text-[var(--text-subtle)] mt-0.5">
                      by {ev.actorName}
                    </p>
                  </li>
                )
              })}
            </ol>
          </div>

          {/* Community Comments & Helpful Feedback */}
          <ReportComments
            submissionId={submission.id}
            session={session}
            initialCount={submission.commentCount ?? 0}
            onNotify={onNotify}
          />
        </div>
      )}
    </div>
  )
}

function StatusStepper({ status }: { status: SubmissionStatus }) {
  const isRejected = status === 'rejected'
  const stepIndex =
    status === 'pending' ? 0 : status === 'in_progress' ? 1 : status === 'resolved' || isRejected ? 2 : 0

  const steps = [
    { label: 'Pending', sub: 'Logged in DB', icon: Clock },
    { label: 'In Progress', sub: 'Team working', icon: Search },
    isRejected
      ? { label: 'Rejected', sub: 'Not actioned', icon: XCircle }
      : { label: 'Resolved', sub: 'Completed', icon: CheckCircle2 },
  ]

  return (
    <div className="p-3.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)]">
      <div className="grid grid-cols-3 gap-2 relative">
        {steps.map((step, idx) => {
          const done = idx < stepIndex
          const current = idx === stepIndex
          const Icon = step.icon
          const activeColor = isRejected && current ? 'var(--bad)' : 'var(--accent)'
          return (
            <div key={step.label} className="flex flex-col items-center text-center gap-1.5">
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center border-2 transition-colors ${
                  done || current ? 'text-white border-transparent' : 'bg-[var(--surface-muted)] text-[var(--text-subtle)] border-[var(--border)]'
                }`}
                style={
                  done
                    ? { backgroundColor: 'var(--good)' }
                    : current
                      ? { backgroundColor: activeColor }
                      : undefined
                }
              >
                {done ? <Check className="w-4 h-4" strokeWidth={3} /> : <Icon className="w-4 h-4" />}
              </div>
              <div>
                <div
                  className={`text-xs font-extrabold leading-none ${
                    done || current ? 'text-[var(--text)]' : 'text-[var(--text-subtle)]'
                  }`}
                >
                  {step.label}
                </div>
                <div className="text-[10px] font-medium text-[var(--text-subtle)] mt-0.5">
                  {step.sub}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

interface ReportTrackerModalProps {
  open: boolean
  initialCode?: string
  session?: AuthSession | null
  bookmarkedIds?: string[]
  onToggleBookmark?: (submissionId: string, label?: string) => void
  onClose: () => void
  onNotify?: (msg: string) => void
}

export function ReportTrackerModal({
  open,
  initialCode = '',
  session = null,
  bookmarkedIds = [],
  onToggleBookmark,
  onClose,
  onNotify,
}: ReportTrackerModalProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tracker-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl rounded-t-[2rem] sm:rounded-[2rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] p-5 sm:p-6 animate-slide-up max-h-[90vh] overflow-y-auto space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="tracker-modal-title" className="text-lg font-extrabold leading-tight">
              Track report status
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Live progress, timestamps, and official admin updates from SQLite.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report tracker"
            className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ReportTrackerPanel
          initialCode={initialCode}
          session={session}
          bookmarkedIds={bookmarkedIds}
          onToggleBookmark={onToggleBookmark}
          onNotify={onNotify}
        />
      </div>
    </div>
  )
}
