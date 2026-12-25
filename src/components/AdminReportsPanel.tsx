import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Globe,
  Lock,
  MapPin,
  MessageSquareText,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type {
  AccessibilitySubmission,
  AuditRecord,
  SubmissionSeverity,
  SubmissionStatus,
} from '../types'
import { scoreTone } from '../utils/scoring'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  SUBMISSION_STATUS_OPTIONS,
  adminBulkDeleteSubmissions,
  adminBulkUpdateStatus,
  adminDeleteResponse,
  adminDeleteSubmission,
  adminPostResponse,
  adminUpdateSubmissionStatus,
  deleteAuditFromDb,
  exportSubmissionsCsv,
  formatRelativeDate,
} from '../utils/submissions'
import { PhotoGallery } from './PhotoGallery'

interface AdminReportsPanelProps {
  submissions: AccessibilitySubmission[]
  audits: AuditRecord[]
  onReload: () => Promise<void>
  onNotify: (msg: string) => void
}

type AdminQueueTab = 'submissions' | 'audits'
type SortOption = 'newest' | 'oldest' | 'urgency' | 'supported'

const REPLY_TEMPLATES = [
  'Assigned to field maintenance team for inspection.',
  'Work order scheduled — thank you for reporting this.',
  'Verified on site and resolved. Access is clear.',
  'Could you share a closer photo or exact cross-street?',
  'Rejected: duplicate report or outside service area.',
]

const SEV_RANK: Record<SubmissionSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

export function AdminReportsPanel({
  submissions,
  audits,
  onReload,
  onNotify,
}: AdminReportsPanelProps) {
  const [queueTab, setQueueTab] = useState<AdminQueueTab>('submissions')

  // Filters
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'complaint' | 'feedback'>('all')
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | 'all'>('all')
  const [areaFilter, setAreaFilter] = useState<string>('All Areas')
  const [severityFilter, setSeverityFilter] = useState<SubmissionSeverity | 'all'>('all')
  const [sortBy, setSortBy] = useState<SortOption>('newest')

  // Draft edits & expansion
  const [draftStatuses, setDraftStatuses] = useState<Record<string, SubmissionStatus>>({})
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({})
  const [draftVisibility, setDraftVisibility] = useState<Record<string, 'public' | 'internal'>>({})
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<string[]>([])
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkStatus, setBulkStatus] = useState<SubmissionStatus>('in_progress')
  const [bulkNote, setBulkNote] = useState('')
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)

  const counts = useMemo(
    () => ({
      all: submissions.length,
      pending: submissions.filter((s) => s.status === 'pending').length,
      in_progress: submissions.filter((s) => s.status === 'in_progress').length,
      resolved: submissions.filter((s) => s.status === 'resolved').length,
      rejected: submissions.filter((s) => s.status === 'rejected').length,
    }),
    [submissions],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = submissions.filter((s) => {
      if (typeFilter !== 'all' && s.type !== typeFilter) return false
      if (statusFilter !== 'all' && s.status !== statusFilter) return false
      if (areaFilter !== 'All Areas' && s.neighbourhood !== areaFilter) return false
      if (severityFilter !== 'all' && s.severity !== severityFilter) return false
      if (!q) return true
      return (
        s.referenceCode.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.authorName.toLowerCase().includes(q) ||
        (s.authorEmail?.toLowerCase().includes(q) ?? false) ||
        s.category.toLowerCase().includes(q) ||
        (s.obstructionTags?.some((t) => t.toLowerCase().includes(q)) ?? false)
      )
    })

    list.sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      }
      if (sortBy === 'urgency') {
        const diff = SEV_RANK[b.severity] - SEV_RANK[a.severity]
        return diff !== 0 ? diff : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      }
      if (sortBy === 'supported') {
        return b.upvotes - a.upvotes
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })

    return list
  }, [submissions, typeFilter, statusFilter, areaFilter, severityFilter, query, sortBy])

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((item) => selectedIds.includes(item.id))

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filtered.some((f) => f.id === id)))
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...filtered.map((f) => f.id)])))
    }
  }

  const toggleHistory = (id: string) => {
    setExpandedHistoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const handleBulkApply = async () => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const res = await adminBulkUpdateStatus(selectedIds, bulkStatus, bulkNote.trim())
      if (res.ok) {
        onNotify(
          `Updated ${res.updatedCount} report(s) to ${STATUS_META[bulkStatus].label}`,
        )
        setSelectedIds([])
        setBulkNote('')
        await onReload()
      } else {
        onNotify(res.error)
      }
    } finally {
      setBulkBusy(false)
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    setBulkBusy(true)
    try {
      const res = await adminBulkDeleteSubmissions(selectedIds)
      if (res.ok) {
        onNotify(`Deleted ${res.deletedCount} report(s)`)
        setSelectedIds([])
        setConfirmBulkDelete(false)
        await onReload()
      } else {
        onNotify(res.error)
      }
    } finally {
      setBulkBusy(false)
    }
  }

  const handleSingleSave = async (item: AccessibilitySubmission) => {
    const statusVal = draftStatuses[item.id] ?? item.status
    const noteVal = (draftNotes[item.id] ?? '').trim()
    const visibility = draftVisibility[item.id] ?? 'public'
    setBusyId(item.id)
    try {
      if (noteVal.length >= 3) {
        const res = await adminPostResponse(item.id, {
          body: noteVal,
          visibility,
          status: statusVal,
        })
        if (res.ok) {
          setDraftNotes((prev) => ({ ...prev, [item.id]: '' }))
          onNotify(
            `${visibility === 'internal' ? 'Internal note saved' : 'Response posted'} (${item.referenceCode} → ${STATUS_META[statusVal].label})`,
          )
          await onReload()
        } else {
          onNotify(res.error)
        }
      } else {
        const res = await adminUpdateSubmissionStatus(item.id, {
          status: statusVal,
          adminNote: item.adminNote ?? '',
        })
        if (res.ok) {
          onNotify(`Updated ${item.referenceCode} to ${STATUS_META[statusVal].label}`)
          await onReload()
        } else {
          onNotify(res.error)
        }
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteResponse = async (submissionId: string, responseId: string) => {
    setBusyId(submissionId)
    try {
      const res = await adminDeleteResponse(responseId)
      if (res.ok) {
        onNotify('Response removed')
        await onReload()
      } else {
        onNotify(res.error)
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleSingleDelete = async (item: AccessibilitySubmission) => {
    setBusyId(item.id)
    try {
      const res = await adminDeleteSubmission(item.id)
      if (res.ok) {
        setConfirmDeleteId(null)
        setSelectedIds((prev) => prev.filter((id) => id !== item.id))
        onNotify(`Removed ${item.referenceCode}`)
        await onReload()
      } else {
        onNotify(res.error)
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleDeleteAudit = async (auditId: string, name: string) => {
    setBusyId(auditId)
    try {
      const ok = await deleteAuditFromDb(auditId)
      if (ok) {
        onNotify(`Deleted check-in audit for ${name}`)
        await onReload()
      } else {
        onNotify('Failed to delete check-in audit.')
      }
    } finally {
      setBusyId(null)
    }
  }

  const hasFilters =
    query.trim() !== '' ||
    typeFilter !== 'all' ||
    statusFilter !== 'all' ||
    areaFilter !== 'All Areas' ||
    severityFilter !== 'all'

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Sub-tab switcher: Reports & Feedback vs Check-In Audits */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Admin report queues"
          className="inline-flex p-1 rounded-2xl bg-[var(--surface)] border border-[var(--border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={queueTab === 'submissions'}
            onClick={() => setQueueTab('submissions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              queueTab === 'submissions'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <MessageSquareText className="w-4 h-4" />
            Reports & Feedback ({submissions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={queueTab === 'audits'}
            onClick={() => setQueueTab('audits')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
              queueTab === 'audits'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            Check-In Audits ({audits.length})
          </button>
        </div>

        {queueTab === 'submissions' && (
          <button
            type="button"
            onClick={() => exportSubmissionsCsv(filtered)}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV ({filtered.length})
          </button>
        )}
      </div>

      {/* CHECK-IN AUDITS QUEUE */}
      {queueTab === 'audits' && (
        <div className="space-y-3">
          {audits.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-[var(--text-muted)]">
              No saved check-in audits in SQLite yet.
            </div>
          ) : (
            audits.map((aud) => {
              const tone = scoreTone(aud.score)
              const busy = busyId === aud.id
              return (
                <article
                  key={aud.id}
                  className="app-card rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-xs font-extrabold px-2.5 py-0.5 rounded-full"
                        style={{ backgroundColor: tone.bg, color: tone.color }}
                      >
                        Score {aud.score}/100
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        {aud.category}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-subtle)]">
                        {aud.completedAt}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold truncate">{aud.placeName}</h3>
                    <p className="text-xs text-[var(--text-muted)]">{aud.neighbourhood}</p>
                    {aud.note && (
                      <p className="text-sm text-[var(--text)] pt-1 leading-relaxed">{aud.note}</p>
                    )}
                    {aud.barrierTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {aud.barrierTags.map((t) => (
                          <span
                            key={t}
                            className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[var(--bad-soft)] text-[var(--bad)]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteAudit(aud.id, aud.placeName)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] transition-colors cursor-pointer shrink-0 self-start sm:self-center disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                </article>
              )
            })
          )}
        </div>
      )}

      {/* SUBMISSIONS MANAGEMENT QUEUE */}
      {queueTab === 'submissions' && (
        <>
          {/* Clickable Status Pipeline Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {(
              [
                { id: 'all', label: 'All Entries', count: counts.all, color: 'var(--text)', bg: 'var(--surface-muted)' },
                { id: 'pending', label: 'Pending', count: counts.pending, color: 'var(--warn)', bg: 'var(--warn-soft)' },
                { id: 'in_progress', label: 'In Progress', count: counts.in_progress, color: 'var(--info)', bg: 'var(--info-soft)' },
                { id: 'resolved', label: 'Resolved', count: counts.resolved, color: 'var(--good)', bg: 'var(--good-soft)' },
                { id: 'rejected', label: 'Rejected', count: counts.rejected, color: 'var(--bad)', bg: 'var(--bad-soft)' },
              ] as const
            ).map((card) => {
              const active = statusFilter === card.id
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setStatusFilter(card.id)}
                  aria-pressed={active}
                  className={`app-card rounded-2xl p-3.5 text-left transition-all cursor-pointer ${
                    active ? 'ring-2 ring-[var(--accent)] border-transparent' : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="text-2xl font-extrabold leading-none" style={{ color: card.color }}>
                    {card.count}
                  </div>
                  <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">
                    {card.label}
                  </div>
                </button>
              )
            })}
          </div>

          {/* Search & Multi-Filter Toolbar */}
          <div className="app-card rounded-[1.5rem] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search ACC-code, title, location, reporter email, tag..."
                  aria-label="Search reports in admin panel"
                  className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-subtle)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={toggleSelectAllVisible}
                disabled={filtered.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] cursor-pointer shrink-0 disabled:opacity-50"
              >
                {allVisibleSelected ? (
                  <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                ) : (
                  <Square className="w-4 h-4 text-[var(--text-subtle)]" />
                )}
                {allVisibleSelected ? 'Deselect All' : `Select All (${filtered.length})`}
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              <select
                aria-label="Filter by type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | 'complaint' | 'feedback')}
                className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold"
              >
                <option value="all">All Types</option>
                <option value="complaint">Complaints & Hazards</option>
                <option value="feedback">Feedback Only</option>
              </select>

              <select
                aria-label="Filter by neighbourhood"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold"
              >
                {NEIGHBOURHOODS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by urgency"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as SubmissionSeverity | 'all')}
                className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold"
              >
                <option value="all">All Urgencies</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>

              <select
                aria-label="Sort reports"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="urgency">Highest Urgency</option>
                <option value="supported">Most Supported</option>
              </select>
            </div>

            {hasFilters && (
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)] text-xs">
                <span className="font-semibold text-[var(--text-muted)]">
                  Showing {filtered.length} of {submissions.length} records
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setTypeFilter('all')
                    setStatusFilter('all')
                    setAreaFilter('All Areas')
                    setSeverityFilter('all')
                  }}
                  className="font-bold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              </div>
            )}
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.length > 0 && (
            <div className="rounded-2xl p-4 bg-[var(--accent-soft)] border border-[var(--accent)]/40 space-y-3 animate-slide-up">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-[var(--accent)]">
                  {selectedIds.length} report{selectedIds.length === 1 ? '' : 's'} selected
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds([])
                    setConfirmBulkDelete(false)
                  }}
                  className="text-xs font-bold text-[var(--text-muted)] hover:underline cursor-pointer"
                >
                  Clear selection
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                <select
                  aria-label="Bulk status update"
                  value={bulkStatus}
                  onChange={(e) => setBulkStatus(e.target.value as SubmissionStatus)}
                  className="md:col-span-3 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold"
                >
                  {SUBMISSION_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      Set: {STATUS_META[opt].label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder="Optional shared admin note for selected reports..."
                  className="md:col-span-5 px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-medium"
                />
                <div className="md:col-span-4 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkApply()}
                    className="flex-1 py-2 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    Apply Status
                  </button>
                  {confirmBulkDelete ? (
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkDelete()}
                      className="py-2 px-3 rounded-xl bg-[var(--bad)] text-white text-xs font-extrabold cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmBulkDelete(true)}
                      className="py-2 px-3 rounded-xl border border-[var(--bad)]/40 text-[var(--bad)] text-xs font-extrabold hover:bg-[var(--bad-soft)] cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Management Cards */}
          {filtered.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-[var(--text-muted)]">
              No reports or feedback match those filters.
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((item) => {
                const statusVal = draftStatuses[item.id] ?? item.status
                const noteVal = draftNotes[item.id] ?? ''
                const visibilityVal = draftVisibility[item.id] ?? 'public'
                const sevMeta = SEVERITY_META[item.severity]
                const stMeta = STATUS_META[item.status]
                const selected = selectedIds.includes(item.id)
                const busy = busyId === item.id
                const histOpen = expandedHistoryIds.includes(item.id)
                const responses = item.responses ?? []

                return (
                  <article
                    key={item.id}
                    className={`app-card rounded-3xl p-4 sm:p-5 space-y-3.5 transition-all ${
                      selected ? 'ring-2 ring-[var(--accent)]/50 border-transparent' : ''
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleSelectOne(item.id)}
                        aria-label={`Select ${item.referenceCode}`}
                        aria-pressed={selected}
                        className="mt-0.5 text-[var(--text-subtle)] hover:text-[var(--accent)] cursor-pointer shrink-0"
                      >
                        {selected ? (
                          <CheckSquare className="w-5 h-5 text-[var(--accent)]" />
                        ) : (
                          <Square className="w-5 h-5" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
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
                            className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full shrink-0"
                            style={{ backgroundColor: stMeta.bg, color: stMeta.color }}
                          >
                            {stMeta.label}
                          </span>
                        </div>

                        <h3 className="text-base font-extrabold leading-snug">{item.title}</h3>
                        <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            {item.location} · {item.neighbourhood}
                          </span>
                          <span>• {item.category}</span>
                          <span>
                            • {item.authorName}
                            {item.authorEmail ? ` (${item.authorEmail})` : ''}
                          </span>
                          <span>• {formatRelativeDate(item.createdAt)}</span>
                          <span>• {item.upvotes} support</span>
                        </p>
                      </div>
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
                      compact
                    />

                    {typeof item.latitude === 'number' && typeof item.longitude === 'number' && (
                      <a
                        href={`https://maps.google.com/?q=${item.latitude},${item.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        GPS Pin: {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
                      </a>
                    )}

                    {/* Status Controls + Quick Reply Templates */}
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
                                  setDraftStatuses((prev) => ({ ...prev, [item.id]: opt }))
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

                      {/* Existing Response Thread (Public Replies + Internal Admin Notes) */}
                      {responses.length > 0 && (
                        <div className="space-y-2 pb-1">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                            Responses & Notes ({responses.length})
                          </div>
                          {responses.map((resp) => {
                            const isInternal = resp.visibility === 'internal'
                            return (
                              <div
                                key={resp.id}
                                className={`p-3 rounded-xl border text-xs space-y-1 ${
                                  isInternal
                                    ? 'bg-[var(--warn-soft)]/55 border-[var(--warn)]/35'
                                    : 'bg-[var(--surface)] border-[var(--accent)]/30'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                        isInternal
                                          ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                                          : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                      }`}
                                    >
                                      {isInternal ? (
                                        <Lock className="w-2.5 h-2.5" />
                                      ) : (
                                        <ShieldCheck className="w-2.5 h-2.5" />
                                      )}
                                      {isInternal ? 'Internal Note' : 'Public Reply'}
                                    </span>
                                    <span className="font-bold text-[var(--text)]">
                                      {resp.authorName}
                                    </span>
                                    <span className="text-[10.5px] text-[var(--text-subtle)]">
                                      {formatRelativeDate(resp.createdAt)}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteResponse(item.id, resp.id)}
                                    aria-label="Delete response"
                                    className="p-1 rounded-lg text-[var(--text-subtle)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <p className="text-[var(--text)] leading-relaxed">{resp.body}</p>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`adm-note-${item.id}`}
                            className="text-[11px] font-bold text-[var(--text-muted)]"
                          >
                            Add a response or internal note
                          </label>
                          <div
                            role="group"
                            aria-label="Response visibility"
                            className="inline-flex p-0.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[10.5px] font-bold"
                          >
                            <button
                              type="button"
                              aria-pressed={visibilityVal === 'public'}
                              onClick={() =>
                                setDraftVisibility((prev) => ({ ...prev, [item.id]: 'public' }))
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                                visibilityVal === 'public'
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'text-[var(--text-subtle)]'
                              }`}
                            >
                              <Globe className="w-3 h-3" />
                              Public
                            </button>
                            <button
                              type="button"
                              aria-pressed={visibilityVal === 'internal'}
                              onClick={() =>
                                setDraftVisibility((prev) => ({ ...prev, [item.id]: 'internal' }))
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                                visibilityVal === 'internal'
                                  ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                                  : 'text-[var(--text-subtle)]'
                              }`}
                            >
                              <Lock className="w-3 h-3" />
                              Internal
                            </button>
                          </div>
                        </div>
                        <textarea
                          id={`adm-note-${item.id}`}
                          rows={2}
                          maxLength={1000}
                          value={noteVal}
                          onChange={(e) =>
                            setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder={
                            visibilityVal === 'internal'
                              ? 'Add a private note visible only to administrators...'
                              : 'Write a follow-up update visible to the reporter & community...'
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-medium resize-none focus:border-[var(--accent)] focus:outline-none"
                        />
                        {/* One-click canned replies */}
                        <div className="flex flex-wrap gap-1.5">
                          {REPLY_TEMPLATES.map((tpl) => (
                            <button
                              key={tpl}
                              type="button"
                              onClick={() =>
                                setDraftNotes((prev) => ({ ...prev, [item.id]: tpl }))
                              }
                              className="text-[10.5px] font-semibold px-2 py-1 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                            >
                              + {tpl.slice(0, 32)}…
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          {confirmDeleteId === item.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSingleDelete(item)}
                                className="px-2.5 py-1.5 rounded-xl bg-[var(--bad)] text-white text-xs font-bold cursor-pointer"
                              >
                                Confirm Delete
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer disabled:opacity-60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleHistory(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            History ({item.history?.length ?? 0})
                            {histOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSingleSave(item)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {busy
                            ? 'Saving...'
                            : noteVal.trim().length >= 3
                              ? visibilityVal === 'internal'
                                ? 'Save Status & Internal Note'
                                : 'Post Reply & Update'
                              : 'Update Status'}
                        </button>
                      </div>

                      {/* Expandable History Timeline */}
                      {histOpen && (
                        <div className="pt-3 border-t border-[var(--border)]">
                          {(item.history ?? []).length === 0 ? (
                            <p className="text-xs text-[var(--text-subtle)]">
                              No status updates logged yet.
                            </p>
                          ) : (
                            <ol className="space-y-2 pl-4 border-l-2 border-[var(--border)] ml-1">
                              {(item.history ?? []).map((ev, idx) => {
                                const meta = STATUS_META[ev.status] ?? STATUS_META.pending
                                return (
                                  <li key={`${ev.id}-${idx}`} className="relative text-xs">
                                    <span
                                      className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full border border-[var(--surface)]"
                                      style={{ backgroundColor: meta.color }}
                                      aria-hidden="true"
                                    />
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-extrabold" style={{ color: meta.color }}>
                                        {meta.label}
                                      </span>
                                      <span className="text-[10.5px] text-[var(--text-subtle)]">
                                        {new Date(ev.createdAt).toLocaleString()}
                                      </span>
                                    </div>
                                    <p className="text-[var(--text)] mt-0.5">{ev.note}</p>
                                    <p className="text-[10.5px] text-[var(--text-subtle)]">
                                      by {ev.actorName}
                                    </p>
                                  </li>
                                )
                              })}
                            </ol>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
