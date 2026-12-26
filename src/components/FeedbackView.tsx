import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type {
  AccessibilitySubmission,
  AuthSession,
  SubmissionSeverity,
  SubmissionStatus,
  SubmissionType,
} from '../types'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  SUBMISSION_CATEGORIES,
  createSubmission,
  fetchSubmissions,
  formatRelativeDate,
  upvoteSubmission,
} from '../utils/submissions'
import { PhotoGallery } from './PhotoGallery'
import { type DraftPhoto, PhotoUploader } from './PhotoUploader'
import { ReportComments } from './ReportComments'

interface FeedbackViewProps {
  session: AuthSession | null
  defaultNeighbourhood: string
  initialType?: SubmissionType
  bookmarkedIds?: string[]
  onToggleBookmark?: (submissionId: string, label?: string) => void
  onNotify: (msg: string) => void
  onTrackCode?: (code?: string) => void
}

type BoardTab = 'all' | 'complaint' | 'feedback' | 'mine'

export function FeedbackView({
  session,
  defaultNeighbourhood,
  initialType = 'feedback',
  bookmarkedIds = [],
  onToggleBookmark,
  onNotify,
  onTrackCode,
}: FeedbackViewProps) {
  const validDefaultArea =
    defaultNeighbourhood === 'All Areas' ? 'Maplewood' : defaultNeighbourhood

  // Form state
  const [type, setType] = useState<SubmissionType>(initialType)
  const [category, setCategory] = useState<string>(SUBMISSION_CATEGORIES[0])
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [neighbourhood, setNeighbourhood] = useState(validDefaultArea)
  const [severity, setSeverity] = useState<SubmissionSeverity>(
    initialType === 'complaint' ? 'high' : 'low',
  )
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<DraftPhoto[]>([])
  const [anonymous, setAnonymous] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [lastSubmitted, setLastSubmitted] = useState<AccessibilitySubmission | null>(null)

  // Board state
  const [items, setItems] = useState<AccessibilitySubmission[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [boardTab, setBoardTab] = useState<BoardTab>('all')
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | 'all'>('all')
  const [areaFilter, setAreaFilter] = useState<string>('All Areas')
  const [query, setQuery] = useState('')
  const [upvotedIds, setUpvotedIds] = useState<string[]>([])
  const [openCommentsIds, setOpenCommentsIds] = useState<string[]>([])

  const refreshBoard = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const res = await fetchSubmissions()
    if (!res.ok) {
      setLoadError(res.error)
      setLoading(false)
      return
    }
    setItems(res.submissions)
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    void fetchSubmissions().then((res) => {
      if (!active) return
      if (!res.ok) {
        setLoadError(res.error)
        setLoading(false)
        return
      }
      setItems(res.submissions)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  const handleTypeChange = (next: SubmissionType) => {
    setType(next)
    setSeverity(next === 'complaint' ? 'high' : 'low')
    setFormError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    setLastSubmitted(null)

    if (title.trim().length < 4) {
      setFormError('Please enter a brief title (at least 4 characters).')
      return
    }
    if (location.trim().length < 3) {
      setFormError('Include the street name, crossing, or venue location.')
      return
    }
    if (description.trim().length < 10) {
      setFormError('Please describe the feedback or complaint (at least 10 characters).')
      return
    }

    setSubmitting(true)
    try {
      const res = await createSubmission({
        type,
        category,
        title: title.trim(),
        location: location.trim(),
        neighbourhood,
        severity,
        description: description.trim(),
        photos: photos.map((p) => ({ dataUrl: p.dataUrl, caption: p.caption.trim() })),
        anonymous: session ? anonymous : false,
        authorName: session ? undefined : guestName.trim() || undefined,
        authorEmail: session ? undefined : guestEmail.trim() || undefined,
      })

      if (!res.ok) {
        setFormError(res.error)
        return
      }

      setLastSubmitted(res.submission)
      setItems((prev) => [res.submission, ...prev])
      setTitle('')
      setLocation('')
      setDescription('')
      setPhotos([])
      setAnonymous(false)
      setGuestName('')
      setGuestEmail('')
      onNotify(
        `${res.submission.type === 'complaint' ? 'Complaint' : 'Feedback'} saved (${res.submission.referenceCode})`,
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleUpvote = async (id: string) => {
    if (upvotedIds.includes(id)) return
    const res = await upvoteSubmission(id)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setUpvotedIds((prev) => [...prev, id])
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, upvotes: res.upvotes } : item)),
    )
  }

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (boardTab === 'complaint' && item.type !== 'complaint') return false
      if (boardTab === 'feedback' && item.type !== 'feedback') return false
      if (boardTab === 'mine' && (!session || item.userId !== session.userId)) return false
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (areaFilter !== 'All Areas' && item.neighbourhood !== areaFilter) return false
      if (!query.trim()) return true
      const q = query.toLowerCase()
      return (
        item.title.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.referenceCode.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      )
    })
  }, [items, boardTab, session, statusFilter, areaFilter, query])

  const openComplaintsCount = items.filter(
    (i) => i.type === 'complaint' && (i.status === 'pending' || i.status === 'in_progress'),
  ).length
  const feedbackCount = items.filter((i) => i.type === 'feedback').length
  const resolvedCount = items.filter((i) => i.status === 'resolved').length

  return (
    <div className="space-y-6 pb-8 animate-fade-in">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] mb-1">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Community Voice · SQLite Backed
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
            Feedback & complaints
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Share accessibility suggestions, praise great spaces, or file barriers for administrator review.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {onTrackCode && (
            <button
              type="button"
              onClick={() => onTrackCode('')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-extrabold cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              Track Status
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshBoard()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)]/50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SummaryTile label="Total Entries" value={items.length} color="var(--text)" />
        <SummaryTile label="Open Complaints" value={openComplaintsCount} color="var(--bad)" />
        <SummaryTile label="Feedback Ideas" value={feedbackCount} color="var(--accent)" />
        <SummaryTile label="Resolved" value={resolvedCount} color="var(--good)" />
      </div>

      {/* Split Layout: Form + Live Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* SUBMISSION FORM */}
        <section
          aria-label="Submit accessibility feedback or complaint"
          className="lg:col-span-5 app-card rounded-[1.75rem] p-5 sm:p-6 space-y-4 lg:sticky lg:top-24"
        >
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">Submit an entry</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Every submission receives a tracking code saved in the database.
            </p>
          </div>

          {/* Type Selector */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleTypeChange('feedback')}
              aria-pressed={type === 'feedback'}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                type === 'feedback'
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                  : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <MessageSquarePlus
                className={`w-4 h-4 mb-1.5 ${
                  type === 'feedback' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                }`}
              />
              <div className="text-xs font-extrabold">Feedback</div>
              <div className="text-[11px] text-[var(--text-muted)]">Ideas or praise</div>
            </button>

            <button
              type="button"
              onClick={() => handleTypeChange('complaint')}
              aria-pressed={type === 'complaint'}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                type === 'complaint'
                  ? 'bg-[var(--bad-soft)] border-[var(--bad)]/60 ring-1 ring-[var(--bad)]/30'
                  : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 mb-1.5 ${
                  type === 'complaint' ? 'text-[var(--bad)]' : 'text-[var(--text-muted)]'
                }`}
              />
              <div className="text-xs font-extrabold">Complaint</div>
              <div className="text-[11px] text-[var(--text-muted)]">Barrier or issue</div>
            </button>
          </div>

          {/* Confirmation Banner */}
          {lastSubmitted && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-[var(--good-soft)] text-[var(--good)] text-xs space-y-1 animate-pop-in"
            >
              <div className="flex items-center gap-1.5 font-extrabold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Submitted successfully!
              </div>
              <p className="text-[var(--text)] font-medium">
                Reference code:{' '}
                <strong className="font-mono px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                  {lastSubmitted.referenceCode}
                </strong>
                . You can track status and admin replies on the board.
              </p>
              {onTrackCode && (
                <button
                  type="button"
                  onClick={() => onTrackCode(lastSubmitted.referenceCode)}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[var(--accent)] hover:underline pt-0.5 cursor-pointer"
                >
                  Open Status Timeline →
                </button>
              )}
            </div>
          )}

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs font-semibold"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            <div>
              <label htmlFor="sub-title" className="block text-xs font-bold mb-1">
                {type === 'complaint' ? 'Complaint summary' : 'Feedback title'}
              </label>
              <input
                id="sub-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  type === 'complaint'
                    ? 'e.g., Broken door opener at south entrance'
                    : 'e.g., Add tactile markers near park benches'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="sub-category" className="block text-xs font-bold mb-1">
                  Category
                </label>
                <select
                  id="sub-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                >
                  {SUBMISSION_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sub-area" className="block text-xs font-bold mb-1">
                  Neighbourhood
                </label>
                <select
                  id="sub-area"
                  value={neighbourhood}
                  onChange={(e) => setNeighbourhood(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                >
                  {NEIGHBOURHOODS.filter((n) => n !== 'All Areas').map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sub-location" className="block text-xs font-bold mb-1">
                Exact location or venue
              </label>
              <input
                id="sub-location"
                type="text"
                maxLength={120}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Riverside Station West Lift"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-xs font-bold mb-1.5">
                {type === 'complaint' ? 'Urgency / severity' : 'Priority'}
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {(['low', 'medium', 'high', 'critical'] as SubmissionSeverity[]).map((lvl) => {
                  const active = severity === lvl
                  const meta = SEVERITY_META[lvl]
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSeverity(lvl)}
                      aria-pressed={active}
                      className={`py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        active
                          ? 'border-transparent shadow-xs'
                          : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)]'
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
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="sub-desc" className="text-xs font-bold">
                  Details
                </label>
                <span className="text-[11px] text-[var(--text-subtle)]">
                  {description.length}/1500
                </span>
              </div>
              <textarea
                id="sub-desc"
                rows={4}
                maxLength={1500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  type === 'complaint'
                    ? 'Explain what is blocked or unsafe, time of day, and any helpful detour...'
                    : 'Share your suggestion or what made this space welcoming...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
              />
            </div>

            <PhotoUploader
              photos={photos}
              onChange={setPhotos}
              label="Photos & descriptions (optional)"
              hint="Attach up to 4 photos showing the issue, with a caption for each."
            />

            {session ? (
              <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(e) => setAnonymous(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--accent)]"
                />
                Hide my name on the public board (admins can still follow up)
              </label>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your name (optional)"
                  aria-label="Your name (optional)"
                  className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="Email for follow-up (optional)"
                  aria-label="Email for follow-up (optional)"
                  className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className={`w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl text-sm font-extrabold text-white transition-opacity disabled:opacity-60 cursor-pointer ${
                type === 'complaint' ? 'bg-[var(--bad)]' : 'bg-[var(--accent)]'
              }`}
            >
              <Send className="w-4 h-4" />
              {submitting
                ? 'Saving to database...'
                : type === 'complaint'
                  ? 'Submit Complaint'
                  : 'Submit Feedback'}
            </button>
          </form>
        </section>

        {/* TRACKING BOARD */}
        <section aria-label="Neighbourhood feedback and complaints board" className="lg:col-span-7 space-y-4">
          {/* Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${items.length})` },
                { id: 'complaint', label: `Complaints (${items.filter((i) => i.type === 'complaint').length})` },
                { id: 'feedback', label: `Feedback (${feedbackCount})` },
                ...(session
                  ? [
                      {
                        id: 'mine' as const,
                        label: `My Entries (${items.filter((i) => i.userId === session.userId).length})`,
                      },
                    ]
                  : []),
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setBoardTab(t.id)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  boardTab === t.id
                    ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Search & Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-6 relative">
              <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, location, or ACC-..."
                aria-label="Search submissions"
                className="w-full pl-9 pr-3 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs sm:text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SubmissionStatus | 'all')}
              aria-label="Filter by status"
              className="sm:col-span-3 px-3 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Rejected</option>
            </select>
            <select
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              aria-label="Filter by neighbourhood"
              className="sm:col-span-3 px-3 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold focus:border-[var(--accent)] focus:outline-none"
            >
              {NEIGHBOURHOODS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          {loadError && (
            <div className="p-4 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)] text-sm font-semibold">
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-[var(--text-muted)]">
              Loading submissions from SQLite...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center space-y-1.5">
              <MessageSquarePlus className="w-8 h-8 text-[var(--text-subtle)] mx-auto" />
              <h3 className="text-base font-extrabold">No entries match those filters</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Try clearing a filter or submit the first entry using the form.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const statusMeta = STATUS_META[item.status]
                const sevMeta = SEVERITY_META[item.severity]
                const upvoted = upvotedIds.includes(item.id)
                return (
                  <article key={item.id} className="app-card rounded-3xl p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded-md bg-[var(--surface-muted)] text-[var(--text)] border border-[var(--border)]">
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
                        className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full shrink-0"
                        style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-extrabold leading-snug">{item.title}</h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          {item.location} · {item.neighbourhood}
                        </span>
                        <span>• {item.category}</span>
                      </p>
                    </div>

                    <p className="text-sm text-[var(--text)] leading-relaxed">{item.description}</p>

                    {item.landmarkNote && (
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        Landmark: {item.landmarkNote}
                      </p>
                    )}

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
                    />

                    {typeof item.latitude === 'number' && typeof item.longitude === 'number' && (
                      <a
                        href={`https://maps.google.com/?q=${item.latitude},${item.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent)] hover:underline"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        GPS Pin: {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
                      </a>
                    )}

                    {item.adminNote && (
                      <div className="p-3.5 rounded-2xl bg-[var(--accent-soft)]/70 border border-[var(--accent)]/25 space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--accent)]">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Official Admin Response
                        </div>
                        <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">
                          {item.adminNote}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                      <span className="text-[11px] font-semibold text-[var(--text-subtle)]">
                        {item.authorName} · {formatRelativeDate(item.createdAt)}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {onToggleBookmark && (
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(item.id, item.referenceCode)}
                            aria-pressed={bookmarkedIds.includes(item.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                              bookmarkedIds.includes(item.id)
                                ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                                : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--accent)]'
                            }`}
                          >
                            <Bookmark
                              className="w-3.5 h-3.5"
                              fill={bookmarkedIds.includes(item.id) ? 'currentColor' : 'none'}
                            />
                            {bookmarkedIds.includes(item.id) ? 'Saved' : 'Save'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setOpenCommentsIds((prev) =>
                              prev.includes(item.id)
                                ? prev.filter((id) => id !== item.id)
                                : [...prev, item.id],
                            )
                          }
                          aria-expanded={openCommentsIds.includes(item.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            openCommentsIds.includes(item.id)
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                              : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Comments ({item.commentCount ?? 0})
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpvote(item.id)}
                          disabled={upvoted}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                            upvoted
                              ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] cursor-default'
                              : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          {upvoted ? 'Supported' : 'Support'} ({item.upvotes})
                        </button>
                      </div>
                    </div>

                    {openCommentsIds.includes(item.id) && (
                      <ReportComments
                        submissionId={item.id}
                        session={session}
                        initialCount={item.commentCount ?? 0}
                        onNotify={onNotify}
                        onCountChange={(count) =>
                          setItems((prev) =>
                            prev.map((row) =>
                              row.id === item.id ? { ...row, commentCount: count } : row,
                            ),
                          )
                        }
                      />
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

function SummaryTile({
  label,
  value,
  color,
}: {
  label: string
  value: number
  color: string
}) {
  return (
    <div className="app-card rounded-2xl p-3.5 sm:p-4">
      <div className="text-2xl font-extrabold leading-none" style={{ color }}>
        {value}
      </div>
      <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">{label}</div>
    </div>
  )
}
