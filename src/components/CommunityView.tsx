import {
  AlertTriangle,
  Bookmark,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Database,
  LayoutList,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  ThumbsUp,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type {
  AccessibilitySubmission,
  AuditRecord,
  AuthSession,
  CommunityUpdate,
  SubmissionSeverity,
  SubmissionStatus,
} from '../types'
import { scoreTone } from '../utils/scoring'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  fetchAuditsFromDb,
  fetchSubmissions,
  formatRelativeDate,
  upvoteSubmission,
} from '../utils/submissions'
import { PhotoGallery } from './PhotoGallery'
import { ReportComments } from './ReportComments'
import { ReportsMap } from './ReportsMap'

interface CommunityViewProps {
  updates: CommunityUpdate[]
  localAudits: AuditRecord[]
  neighbourhood: string
  session?: AuthSession | null
  currentUserId?: string | null
  bookmarkedIds?: string[]
  onToggleBookmark?: (submissionId: string, label?: string) => void
  initialLayout?: LayoutMode
  onOpenReport: () => void
  onOpenFeedback: () => void
  onOpenPlaceById: (placeId: string) => void
  onTrackCode?: (code?: string) => void
  onNotify: (msg: string) => void
}

type KindFilter = 'all' | 'complaint' | 'feedback' | 'audit'
type GroupBy = 'none' | 'status' | 'type' | 'neighbourhood'
type SortBy = 'newest' | 'oldest' | 'urgency' | 'supported'
type DateRange = 'all' | '24h' | '7d' | '30d'
type LayoutMode = 'list' | 'table' | 'map'

interface UnifiedReportItem {
  id: string
  kind: 'complaint' | 'feedback' | 'audit'
  refCode: string
  title: string
  location: string
  neighbourhood: string
  categoryLabel: string
  status: SubmissionStatus
  severity: SubmissionSeverity
  description: string
  author: string
  createdAtIso: string
  createdAtMs: number
  upvotes: number
  tags: string[]
  landmarkNote?: string | null
  latitude?: number | null
  longitude?: number | null
  adminNote?: string | null
  score?: number
  placeId?: string
  photoCount: number
  submissionRef?: AccessibilitySubmission
}

const SEVERITY_RANK: Record<SubmissionSeverity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
}

const STATUS_RANK: Record<SubmissionStatus, number> = {
  pending: 0,
  in_progress: 1,
  resolved: 2,
  rejected: 3,
}

export function CommunityView({
  updates,
  localAudits,
  neighbourhood,
  session = null,
  currentUserId,
  bookmarkedIds = [],
  onToggleBookmark,
  initialLayout = 'list',
  onOpenReport,
  onOpenFeedback,
  onOpenPlaceById,
  onTrackCode,
  onNotify,
}: CommunityViewProps) {
  const [submissions, setSubmissions] = useState<AccessibilitySubmission[]>([])
  const [dbAudits, setDbAudits] = useState<AuditRecord[]>([])
  const [dbOnline, setDbOnline] = useState(true)
  const [loading, setLoading] = useState(true)
  const [baseTimestamp] = useState(() => Date.now())

  // Controls
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [subtypeFilter, setSubtypeFilter] = useState<string>('all')
  const [areaFilter, setAreaFilter] = useState<string>('All Areas')
  const [statusFilter, setStatusFilter] = useState<SubmissionStatus | 'all'>('all')
  const [severities, setSeverities] = useState<SubmissionSeverity[]>([])
  const [dateRange, setDateRange] = useState<DateRange>('all')
  const [tagFilter, setTagFilter] = useState<string>('all')
  const [onlyWithPhotos, setOnlyWithPhotos] = useState(false)
  const [onlyWithGps, setOnlyWithGps] = useState(false)
  const [onlyWithReply, setOnlyWithReply] = useState(false)
  const [onlyMine, setOnlyMine] = useState(false)
  const [onlyBookmarked, setOnlyBookmarked] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [groupBy, setGroupBy] = useState<GroupBy>('status')
  const [sortBy, setSortBy] = useState<SortBy>('newest')
  const [layout, setLayout] = useState<LayoutMode>(initialLayout)
  const [query, setQuery] = useState('')
  const [expandedIds, setExpandedIds] = useState<string[]>([])
  const [upvotedIds, setUpvotedIds] = useState<string[]>([])

  const loadData = useCallback(async () => {
    setLoading(true)
    const [subRes, audRes] = await Promise.all([fetchSubmissions(), fetchAuditsFromDb()])
    if (subRes.ok) {
      setSubmissions(subRes.submissions)
      setDbOnline(true)
    } else {
      setDbOnline(false)
    }
    if (audRes) {
      setDbAudits(audRes)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([fetchSubmissions(), fetchAuditsFromDb()]).then(([subRes, audRes]) => {
      if (!active) return
      if (subRes.ok) {
        setSubmissions(subRes.submissions)
        setDbOnline(true)
      } else {
        setDbOnline(false)
      }
      if (audRes) setDbAudits(audRes)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  // Merge DB submissions + DB/local audits into a single normalized directory
  const unifiedItems = useMemo<UnifiedReportItem[]>(() => {
    const out: UnifiedReportItem[] = []

    if (dbOnline) {
      for (const s of submissions) {
        const typeLabel =
          s.issueSubtype && ISSUE_SUBTYPE_META[s.issueSubtype]
            ? ISSUE_SUBTYPE_META[s.issueSubtype].shortLabel
            : s.type === 'complaint'
              ? 'Complaint'
              : 'Feedback'
        const ms = new Date(s.createdAt).getTime()
        out.push({
          id: s.id,
          kind: s.type,
          refCode: s.referenceCode,
          title: s.title,
          location: s.location,
          neighbourhood: s.neighbourhood,
          categoryLabel: typeLabel,
          status: s.status,
          severity: s.severity,
          description: s.description,
          author: s.authorName,
          createdAtIso: s.createdAt,
          createdAtMs: Number.isFinite(ms) ? ms : 0,
          upvotes: s.upvotes,
          tags: s.obstructionTags ?? [],
          landmarkNote: s.landmarkNote,
          latitude: s.latitude,
          longitude: s.longitude,
          adminNote: s.adminNote,
          photoCount: s.photos?.length ?? (s.photoData ? 1 : 0),
          submissionRef: s,
        })
      }
    } else {
      // Graceful offline fallback from local community feed
      updates.forEach((u, idx) => {
        const fallbackMs = baseTimestamp - idx * 3600_000
        out.push({
          id: u.id,
          kind: u.type === 'barrier' ? 'complaint' : u.type === 'audit' ? 'audit' : 'feedback',
          refCode: `LOC-${100 + idx}`,
          title: u.title,
          location: u.location,
          neighbourhood: u.neighbourhood,
          categoryLabel:
            u.type === 'barrier' ? 'Barrier Alert' : u.type === 'audit' ? 'Check-In' : 'Verified Win',
          status: u.resolved ? 'resolved' : u.type === 'barrier' ? 'pending' : 'resolved',
          severity: u.severity ?? 'low',
          description: u.description,
          author: u.author,
          createdAtIso: new Date(fallbackMs).toISOString(),
          createdAtMs: fallbackMs,
          upvotes: u.confirmations,
          tags: [],
          placeId: u.placeId,
          score: u.score,
          photoCount: 0,
        })
      })
    }

    // Include check-in audits (deduped by id)
    const auditMap = new Map<string, AuditRecord>()
    for (const a of [...dbAudits, ...localAudits]) {
      if (!auditMap.has(a.id)) auditMap.set(a.id, a)
    }
    Array.from(auditMap.values()).forEach((a, idx) => {
      const iso = (a as AuditRecord & { createdAt?: string }).createdAt
      const ms = iso ? new Date(iso).getTime() : baseTimestamp - (idx + 1) * 7200_000
      out.push({
        id: `audit-${a.id}`,
        kind: 'audit',
        refCode: `CHK-${String(idx + 1).padStart(3, '0')}`,
        title: `${a.placeName} accessibility check-in`,
        location: a.placeName,
        neighbourhood: a.neighbourhood,
        categoryLabel: 'Check-In Audit',
        status: 'resolved',
        severity: a.score < 65 ? 'high' : a.score < 85 ? 'medium' : 'low',
        description:
          a.note ||
          (a.barrierTags.length > 0
            ? `Flagged barriers: ${a.barrierTags.join(', ')}.`
            : `Completed accessibility check-in scoring ${a.score}/100.`),
        author: (a as AuditRecord & { authorName?: string }).authorName || 'Neighbour',
        createdAtIso: iso ?? new Date(ms).toISOString(),
        createdAtMs: Number.isFinite(ms) ? ms : 0,
        upvotes: 0,
        tags: a.barrierTags,
        score: a.score,
        placeId: a.placeId,
        photoCount: 0,
      })
    })

    return out
  }, [dbOnline, submissions, dbAudits, localAudits, updates, baseTimestamp])

  // Dynamic tag options collected from all reports
  const availableTags = useMemo(() => {
    const set = new Set<string>()
    for (const item of unifiedItems) {
      for (const tag of item.tags) set.add(tag)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [unifiedItems])

  // Apply search, multi-facet filters, and sort
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const cutoffMs =
      dateRange === '24h'
        ? baseTimestamp - 86_400_000
        : dateRange === '7d'
          ? baseTimestamp - 7 * 86_400_000
          : dateRange === '30d'
            ? baseTimestamp - 30 * 86_400_000
            : 0

    const list = unifiedItems.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false
      if (subtypeFilter !== 'all' && item.categoryLabel !== subtypeFilter) return false
      if (areaFilter !== 'All Areas' && item.neighbourhood !== areaFilter) return false
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (severities.length > 0 && !severities.includes(item.severity)) return false
      if (cutoffMs > 0 && item.createdAtMs < cutoffMs) return false
      if (tagFilter !== 'all' && !item.tags.includes(tagFilter)) return false
      if (onlyWithPhotos && item.photoCount === 0) return false
      if (onlyWithGps && (typeof item.latitude !== 'number' || typeof item.longitude !== 'number')) {
        return false
      }
      if (onlyWithReply && !item.adminNote) return false
      if (onlyMine && (!currentUserId || item.submissionRef?.userId !== currentUserId)) return false
      if (onlyBookmarked && (!item.submissionRef || !bookmarkedIds.includes(item.submissionRef.id))) {
        return false
      }
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.refCode.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.author.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.landmarkNote?.toLowerCase().includes(q) ?? false) ||
        (item.adminNote?.toLowerCase().includes(q) ?? false) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      )
    })

    list.sort((a, b) => {
      if (sortBy === 'oldest') return a.createdAtMs - b.createdAtMs
      if (sortBy === 'urgency') {
        const diff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
        return diff !== 0 ? diff : b.createdAtMs - a.createdAtMs
      }
      if (sortBy === 'supported') {
        const diff = b.upvotes - a.upvotes
        return diff !== 0 ? diff : b.createdAtMs - a.createdAtMs
      }
      return b.createdAtMs - a.createdAtMs
    })

    return list
  }, [
    unifiedItems,
    kindFilter,
    subtypeFilter,
    areaFilter,
    statusFilter,
    severities,
    dateRange,
    tagFilter,
    onlyWithPhotos,
    onlyWithGps,
    onlyWithReply,
    onlyMine,
    onlyBookmarked,
    bookmarkedIds,
    currentUserId,
    baseTimestamp,
    query,
    sortBy,
  ])

  const advancedFilterCount = [
    subtypeFilter !== 'all',
    severities.length > 0,
    dateRange !== 'all',
    tagFilter !== 'all',
    onlyWithPhotos,
    onlyWithGps,
    onlyWithReply,
    onlyMine,
    onlyBookmarked,
  ].filter(Boolean).length

  const resetAllFilters = () => {
    setKindFilter('all')
    setSubtypeFilter('all')
    setAreaFilter('All Areas')
    setStatusFilter('all')
    setSeverities([])
    setDateRange('all')
    setTagFilter('all')
    setOnlyWithPhotos(false)
    setOnlyWithGps(false)
    setOnlyWithReply(false)
    setOnlyMine(false)
    setOnlyBookmarked(false)
    setQuery('')
  }

  const toggleSeverity = (sev: SubmissionSeverity) => {
    setSeverities((prev) =>
      prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev],
    )
  }

  const applyPreset = (preset: 'critical_open' | 'with_photos' | 'needs_review') => {
    resetAllFilters()
    if (preset === 'critical_open') {
      setStatusFilter('pending')
      setSeverities(['critical', 'high'])
      setShowAdvanced(true)
    } else if (preset === 'with_photos') {
      setOnlyWithPhotos(true)
      setShowAdvanced(true)
    } else {
      setStatusFilter('in_progress')
    }
  }

  // Grouping logic
  const groups = useMemo(() => {
    if (groupBy === 'none') {
      return [{ key: 'all', title: 'All Community Reports', items: filtered }]
    }

    const bucket = new Map<string, UnifiedReportItem[]>()
    for (const item of filtered) {
      const label =
        groupBy === 'status'
          ? STATUS_META[item.status].label
          : groupBy === 'type'
            ? item.categoryLabel
            : item.neighbourhood
      const list = bucket.get(label) ?? []
      list.push(item)
      bucket.set(label, list)
    }

    const entries = Array.from(bucket.entries()).map(([title, items]) => ({
      key: title,
      title,
      items,
    }))

    if (groupBy === 'status') {
      entries.sort(
        (a, b) => STATUS_RANK[a.items[0].status] - STATUS_RANK[b.items[0].status],
      )
    } else {
      entries.sort((a, b) => b.items.length - a.items.length)
    }
    return entries
  }, [filtered, groupBy])

  // Summary metrics
  const pendingCount = unifiedItems.filter((i) => i.status === 'pending').length
  const inProgressCount = unifiedItems.filter((i) => i.status === 'in_progress').length
  const resolvedCount = unifiedItems.filter((i) => i.status === 'resolved').length
  const rejectedCount = unifiedItems.filter((i) => i.status === 'rejected').length
  const auditCount = unifiedItems.filter((i) => i.kind === 'audit').length

  const hasActiveFilters =
    kindFilter !== 'all' ||
    areaFilter !== 'All Areas' ||
    statusFilter !== 'all' ||
    query.trim() !== '' ||
    advancedFilterCount > 0

  // Build removable pills for active filters
  const activePills: { key: string; label: string; onRemove: () => void }[] = []
  if (query.trim()) {
    activePills.push({
      key: 'q',
      label: `Search: "${query.trim()}"`,
      onRemove: () => setQuery(''),
    })
  }
  if (kindFilter !== 'all') {
    activePills.push({
      key: 'kind',
      label: `Type: ${kindFilter}`,
      onRemove: () => setKindFilter('all'),
    })
  }
  if (subtypeFilter !== 'all') {
    activePills.push({
      key: 'sub',
      label: `Category: ${subtypeFilter}`,
      onRemove: () => setSubtypeFilter('all'),
    })
  }
  if (statusFilter !== 'all') {
    activePills.push({
      key: 'status',
      label: `Status: ${STATUS_META[statusFilter].label}`,
      onRemove: () => setStatusFilter('all'),
    })
  }
  if (areaFilter !== 'All Areas') {
    activePills.push({
      key: 'area',
      label: `Area: ${areaFilter}`,
      onRemove: () => setAreaFilter('All Areas'),
    })
  }
  if (severities.length > 0) {
    activePills.push({
      key: 'sev',
      label: `Urgency: ${severities.map((s) => SEVERITY_META[s].label).join(', ')}`,
      onRemove: () => setSeverities([]),
    })
  }
  if (dateRange !== 'all') {
    activePills.push({
      key: 'date',
      label: `Date: Last ${dateRange}`,
      onRemove: () => setDateRange('all'),
    })
  }
  if (tagFilter !== 'all') {
    activePills.push({
      key: 'tag',
      label: `Tag: ${tagFilter}`,
      onRemove: () => setTagFilter('all'),
    })
  }
  if (onlyWithPhotos) {
    activePills.push({
      key: 'photos',
      label: 'Has Photos',
      onRemove: () => setOnlyWithPhotos(false),
    })
  }
  if (onlyWithGps) {
    activePills.push({
      key: 'gps',
      label: 'Has GPS Pin',
      onRemove: () => setOnlyWithGps(false),
    })
  }
  if (onlyWithReply) {
    activePills.push({
      key: 'reply',
      label: 'Has Admin Reply',
      onRemove: () => setOnlyWithReply(false),
    })
  }
  if (onlyMine) {
    activePills.push({
      key: 'mine',
      label: 'My Reports',
      onRemove: () => setOnlyMine(false),
    })
  }
  if (onlyBookmarked) {
    activePills.push({
      key: 'saved',
      label: 'Bookmarked',
      onRemove: () => setOnlyBookmarked(false),
    })
  }

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const handleUpvote = async (item: UnifiedReportItem) => {
    if (!item.submissionRef || upvotedIds.includes(item.id)) return
    const res = await upvoteSubmission(item.id)
    if (!res.ok) {
      onNotify(res.error)
      return
    }
    setUpvotedIds((prev) => [...prev, item.id])
    setSubmissions((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, upvotes: res.upvotes } : s)),
    )
  }

  return (
    <div className="space-y-5 pb-8 animate-fade-in">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] mb-1">
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            {dbOnline
              ? `Live SQLite Directory · ${unifiedItems.length} records`
              : `Offline Preview · ${neighbourhood}`}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
            Accessibility reports
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Every footpath report, blocked pathway alert, feedback item, and check-in organized in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onTrackCode && (
            <button
              type="button"
              onClick={() => onTrackCode('')}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)]/50 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-[var(--accent)]" />
              Track Code
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)]/50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenFeedback}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-extrabold cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Feedback
          </button>
          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold hover:bg-[var(--accent-hover)] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Report Issue
          </button>
        </div>
      </header>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <MetricPill label="Total" value={unifiedItems.length} color="var(--text)" />
        <MetricPill label="Pending" value={pendingCount} color="var(--warn)" />
        <MetricPill label="In Progress" value={inProgressCount} color="var(--info)" />
        <MetricPill label="Resolved" value={resolvedCount} color="var(--good)" />
        <MetricPill label="Rejected" value={rejectedCount} color="var(--bad)" />
      </div>

      {/* Organization Controls Toolbar */}
      <section aria-label="Filter and organize reports" className="app-card rounded-[1.75rem] p-4 sm:p-5 space-y-3.5">
        {/* Search + Filters drawer toggle + Layout toggle */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code (ACC-...), location, landmark, tag, or author..."
              aria-label="Search accessibility reports"
              className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--text-subtle)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl border text-xs font-extrabold transition-colors cursor-pointer shrink-0 ${
                showAdvanced || advancedFilterCount > 0
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                  : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text)]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              Filters
              {advancedFilterCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[10px]">
                  {advancedFilterCount}
                </span>
              )}
            </button>

            <div
              className="inline-flex p-1 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)]"
              role="group"
              aria-label="Switch list layout"
            >
              <button
                type="button"
                onClick={() => setLayout('list')}
                aria-pressed={layout === 'list'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  layout === 'list'
                    ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <LayoutList className="w-4 h-4" />
                List
              </button>
              <button
                type="button"
                onClick={() => setLayout('table')}
                aria-pressed={layout === 'table'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  layout === 'table'
                    ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <Table2 className="w-4 h-4" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setLayout('map')}
                aria-pressed={layout === 'map'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  layout === 'map'
                    ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                <MapIcon className="w-4 h-4" />
                Map
              </button>
            </div>
          </div>
        </div>

        {/* Kind Filter Chips + Quick Search Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${unifiedItems.length})` },
                {
                  id: 'complaint',
                  label: `Hazards (${unifiedItems.filter((i) => i.kind === 'complaint').length})`,
                },
                {
                  id: 'feedback',
                  label: `Feedback (${unifiedItems.filter((i) => i.kind === 'feedback').length})`,
                },
                { id: 'audit', label: `Check-Ins (${auditCount})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setKindFilter(chip.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                  kindFilter === chip.id
                    ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                    : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-bold text-[var(--text-subtle)]">Quick:</span>
            <button
              type="button"
              onClick={() => applyPreset('critical_open')}
              className="px-2.5 py-1 rounded-full bg-[var(--bad-soft)] text-[var(--bad)] font-bold hover:opacity-85 cursor-pointer"
            >
              Urgent Pending
            </button>
            <button
              type="button"
              onClick={() => applyPreset('with_photos')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--info-soft)] text-[var(--info)] font-bold hover:opacity-85 cursor-pointer"
            >
              <Camera className="w-3 h-3" />
              With Photos
            </button>
            <button
              type="button"
              onClick={() => applyPreset('needs_review')}
              className="px-2.5 py-1 rounded-full bg-[var(--info-soft)] text-[var(--info)] font-bold hover:opacity-85 cursor-pointer"
            >
              In Progress
            </button>
          </div>
        </div>

        {/* Core Dropdown Selectors */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
          <FilterSelect
            label="Group by"
            value={groupBy}
            onChange={(v) => setGroupBy(v as GroupBy)}
            options={[
              { value: 'status', label: 'Status' },
              { value: 'type', label: 'Issue Type' },
              { value: 'neighbourhood', label: 'Neighbourhood' },
              { value: 'none', label: 'Flat List (No groups)' },
            ]}
          />
          <FilterSelect
            label="Sort by"
            value={sortBy}
            onChange={(v) => setSortBy(v as SortBy)}
            options={[
              { value: 'newest', label: 'Newest First' },
              { value: 'oldest', label: 'Oldest First' },
              { value: 'urgency', label: 'Highest Urgency' },
              { value: 'supported', label: 'Most Supported' },
            ]}
          />
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as SubmissionStatus | 'all')}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'in_progress', label: 'In Progress' },
              { value: 'resolved', label: 'Resolved' },
              { value: 'rejected', label: 'Rejected' },
            ]}
          />
          <FilterSelect
            label="Area"
            value={areaFilter}
            onChange={setAreaFilter}
            options={NEIGHBOURHOODS.map((n) => ({ value: n, label: n }))}
          />
        </div>

        {/* Collapsible Advanced Filters Panel */}
        {showAdvanced && (
          <div className="p-4 rounded-2xl bg-[var(--surface-muted)]/75 border border-[var(--border)] space-y-3.5 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <FilterSelect
                label="Specific Issue Type"
                value={subtypeFilter}
                onChange={setSubtypeFilter}
                options={[
                  { value: 'all', label: 'All Issue Types' },
                  { value: 'Damaged Footpath', label: 'Damaged Footpath' },
                  { value: 'Blocked Pathway', label: 'Blocked Pathway' },
                  { value: 'Access Problem', label: 'Accessibility Problem' },
                  { value: 'Complaint', label: 'General Complaint' },
                  { value: 'Feedback', label: 'Feedback' },
                  { value: 'Check-In Audit', label: 'Check-In Audit' },
                ]}
              />
              <FilterSelect
                label="Date Range"
                value={dateRange}
                onChange={(v) => setDateRange(v as DateRange)}
                options={[
                  { value: 'all', label: 'Any time' },
                  { value: '24h', label: 'Last 24 hours' },
                  { value: '7d', label: 'Last 7 days' },
                  { value: '30d', label: 'Last 30 days' },
                ]}
              />
              <FilterSelect
                label="Hazard / Barrier Tag"
                value={tagFilter}
                onChange={setTagFilter}
                options={[
                  { value: 'all', label: 'Any tag' },
                  ...availableTags.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mr-1">
                  Urgency:
                </span>
                {(['critical', 'high', 'medium', 'low'] as SubmissionSeverity[]).map((sev) => {
                  const active = severities.includes(sev)
                  const meta = SEVERITY_META[sev]
                  return (
                    <button
                      key={sev}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleSeverity(sev)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'border-transparent'
                          : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]'
                      }`}
                      style={active ? { backgroundColor: meta.bg, color: meta.color } : undefined}
                    >
                      {meta.label}
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <ToggleChip
                  active={onlyWithPhotos}
                  label="Has Photos"
                  onClick={() => setOnlyWithPhotos((v) => !v)}
                />
                <ToggleChip
                  active={onlyWithGps}
                  label="Has GPS"
                  onClick={() => setOnlyWithGps((v) => !v)}
                />
                <ToggleChip
                  active={onlyWithReply}
                  label="Has Reply"
                  onClick={() => setOnlyWithReply((v) => !v)}
                />
                <ToggleChip
                  active={onlyBookmarked}
                  label={`Saved (${bookmarkedIds.length})`}
                  onClick={() => setOnlyBookmarked((v) => !v)}
                />
                {currentUserId && (
                  <ToggleChip
                    active={onlyMine}
                    label="My Reports"
                    onClick={() => setOnlyMine((v) => !v)}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Filter Pills & Match Count */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-[var(--text-muted)] mr-1">
                {filtered.length} of {unifiedItems.length} match:
              </span>
              {activePills.map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={pill.onRemove}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold hover:opacity-85 cursor-pointer"
                >
                  <span>{pill.label}</span>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              className="font-bold text-[var(--bad)] hover:underline cursor-pointer shrink-0"
            >
              Clear all
            </button>
          </div>
        )}
      </section>

      {/* Organized Results */}
      {loading ? (
        <div className="app-card rounded-3xl p-10 text-center text-sm font-semibold text-[var(--text-muted)]">
          Loading community accessibility reports...
        </div>
      ) : filtered.length === 0 ? (
        <div className="app-card rounded-3xl p-10 text-center space-y-2">
          <CheckCircle2 className="w-9 h-9 text-[var(--good)] mx-auto" />
          <h2 className="text-base font-extrabold">No reports match those filters</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Try resetting your filters or submit a new accessibility report.
          </p>
        </div>
      ) : layout === 'map' ? (
        <ReportsMap
          items={filtered}
          session={session}
          bookmarkedIds={bookmarkedIds}
          onToggleBookmark={onToggleBookmark}
          upvotedIds={upvotedIds}
          onNotify={onNotify}
          onUpvote={(item) => {
            const match = filtered.find((f) => f.id === item.id)
            if (match) void handleUpvote(match)
          }}
          onOpenPlace={(item) => {
            if (item.placeId) onOpenPlaceById(item.placeId)
          }}
        />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.key} className="space-y-3">
              {groupBy !== 'none' && (
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight flex items-center gap-2">
                    <span>{group.title}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]">
                      {group.items.length}
                    </span>
                  </h2>
                </div>
              )}

              {/* COMPACT TABLE VIEW */}
              {layout === 'table' ? (
                <div className="app-card rounded-[1.5rem] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-[var(--surface-muted)] border-b border-[var(--border)] text-[11px] uppercase tracking-wider text-[var(--text-subtle)]">
                        <tr>
                          <th className="py-3 px-4 font-bold">Ref</th>
                          <th className="py-3 px-4 font-bold">Report & Location</th>
                          <th className="py-3 px-4 font-bold hidden md:table-cell">Category</th>
                          <th className="py-3 px-4 font-bold hidden sm:table-cell">Area</th>
                          <th className="py-3 px-4 font-bold">Urgency</th>
                          <th className="py-3 px-4 font-bold">Status</th>
                          <th className="py-3 px-4 font-bold text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] text-xs sm:text-sm">
                        {group.items.map((item) => {
                          const st = STATUS_META[item.status]
                          const sev = SEVERITY_META[item.severity]
                          const expanded = expandedIds.includes(item.id)
                          return (
                            <TableRowBundle
                              key={item.id}
                              item={item}
                              query={query}
                              statusMeta={st}
                              sevMeta={sev}
                              expanded={expanded}
                              upvoted={upvotedIds.includes(item.id)}
                              onToggle={() => toggleExpanded(item.id)}
                              onUpvote={() => void handleUpvote(item)}
                              onOpenPlace={() => item.placeId && onOpenPlaceById(item.placeId)}
                            />
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* ORGANIZED LIST VIEW */
                <div className="space-y-2.5">
                  {group.items.map((item) => {
                    const st = STATUS_META[item.status]
                    const sev = SEVERITY_META[item.severity]
                    const expanded = expandedIds.includes(item.id)
                    const upvoted = upvotedIds.includes(item.id)
                    return (
                      <article
                        key={item.id}
                        className="app-card rounded-3xl p-4 sm:p-5 space-y-3 transition-all"
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                              item.kind === 'complaint'
                                ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                                : item.kind === 'audit'
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                  : 'bg-[var(--good-soft)] text-[var(--good)]'
                            }`}
                          >
                            {item.kind === 'complaint' ? (
                              <AlertTriangle className="w-5 h-5" />
                            ) : item.kind === 'audit' ? (
                              <ClipboardCheck className="w-5 h-5" />
                            ) : (
                              <ShieldCheck className="w-5 h-5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 mb-1">
                              <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded-md bg-[var(--surface-muted)] border border-[var(--border)]">
                                <HighlightText text={item.refCode} query={query} />
                              </span>
                              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                {item.categoryLabel}
                              </span>
                              <span
                                className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
                                style={{ backgroundColor: sev.bg, color: sev.color }}
                              >
                                {sev.label}
                              </span>
                              {item.photoCount > 0 && (
                                <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-[var(--info-soft)] text-[var(--info)]">
                                  {item.photoCount} photo{item.photoCount === 1 ? '' : 's'}
                                </span>
                              )}
                              {typeof item.score === 'number' && (
                                <span
                                  className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full"
                                  style={{
                                    backgroundColor: scoreTone(item.score).bg,
                                    color: scoreTone(item.score).color,
                                  }}
                                >
                                  Score {item.score}/100
                                </span>
                              )}
                            </div>

                            <h3 className="text-base font-extrabold leading-snug">
                              <HighlightText text={item.title} query={query} />
                            </h3>
                            <p className="text-xs text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <HighlightText text={item.location} query={query} /> · {item.neighbourhood}
                              </span>
                              <span>
                                • {item.author} · {formatRelativeDate(item.createdAtIso)}
                              </span>
                            </p>
                          </div>

                          <span
                            className="text-[11px] font-extrabold px-2.5 py-1 rounded-full shrink-0"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {st.label}
                          </span>
                        </div>

                        <p className={`text-sm text-[var(--text)] leading-relaxed ${expanded ? '' : 'line-clamp-2'}`}>
                          {item.description}
                        </p>

                        {expanded && (
                          <div className="space-y-3 pt-1 animate-fade-in">
                            {item.landmarkNote && (
                              <p className="text-xs font-medium text-[var(--text-muted)]">
                                Landmark: {item.landmarkNote}
                              </p>
                            )}
                            {item.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {item.tags.map((t) => (
                                  <span
                                    key={t}
                                    className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-muted)]"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            )}
                            {item.submissionRef && (
                              <PhotoGallery
                                photos={item.submissionRef.photos}
                                fallbackPhotoData={item.submissionRef.photoData}
                                title={item.title}
                              />
                            )}
                            {typeof item.latitude === 'number' && typeof item.longitude === 'number' && (
                              <a
                                href={`https://maps.google.com/?q=${item.latitude},${item.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                GPS: {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
                              </a>
                            )}
                            {item.adminNote && (
                              <div className="p-3.5 rounded-2xl bg-[var(--accent-soft)]/70 border border-[var(--accent)]/25">
                                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--accent)] mb-0.5">
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  Official Admin Response
                                </div>
                                <p className="text-xs sm:text-sm text-[var(--text)] leading-relaxed">
                                  {item.adminNote}
                                </p>
                              </div>
                            )}
                            {item.submissionRef && (
                              <ReportComments
                                submissionId={item.submissionRef.id}
                                session={session}
                                initialCount={item.submissionRef.commentCount ?? 0}
                                onNotify={onNotify}
                                onCountChange={(count) =>
                                  setSubmissions((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id ? { ...s, commentCount: count } : s,
                                    ),
                                  )
                                }
                              />
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                          <div className="flex items-center gap-2">
                            {item.submissionRef && (
                              <button
                                type="button"
                                onClick={() => void handleUpvote(item)}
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
                            )}
                            {item.submissionRef && onToggleBookmark && (
                              <button
                                type="button"
                                onClick={() => onToggleBookmark(item.submissionRef!.id, item.refCode)}
                                aria-label={
                                  bookmarkedIds.includes(item.submissionRef.id)
                                    ? `Remove bookmark for ${item.refCode}`
                                    : `Bookmark ${item.refCode}`
                                }
                                aria-pressed={bookmarkedIds.includes(item.submissionRef.id)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                                  bookmarkedIds.includes(item.submissionRef.id)
                                    ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                                    : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--accent)]'
                                }`}
                              >
                                <Bookmark
                                  className="w-3.5 h-3.5"
                                  fill={bookmarkedIds.includes(item.submissionRef.id) ? 'currentColor' : 'none'}
                                />
                                {bookmarkedIds.includes(item.submissionRef.id) ? 'Saved' : 'Save'}
                              </button>
                            )}
                            {item.submissionRef && (
                              <button
                                type="button"
                                onClick={() => toggleExpanded(item.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)]/60 transition-colors cursor-pointer"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                {item.submissionRef.commentCount ?? 0}
                              </button>
                            )}
                            {item.submissionRef && onTrackCode && (
                              <button
                                type="button"
                                onClick={() => onTrackCode(item.refCode)}
                                className="text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
                              >
                                Track status
                              </button>
                            )}
                            {item.placeId && (
                              <button
                                type="button"
                                onClick={() => onOpenPlaceById(item.placeId!)}
                                className="text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
                              >
                                View place
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleExpanded(item.id)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                          >
                            {expanded ? 'Hide details' : 'Show details'}
                            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function TableRowBundle({
  item,
  query,
  statusMeta,
  sevMeta,
  expanded,
  upvoted,
  onToggle,
  onUpvote,
  onOpenPlace,
}: {
  item: UnifiedReportItem
  query: string
  statusMeta: { label: string; color: string; bg: string }
  sevMeta: { label: string; color: string; bg: string }
  expanded: boolean
  upvoted: boolean
  onToggle: () => void
  onUpvote: () => void
  onOpenPlace: () => void
}) {
  return (
    <>
      <tr className="hover:bg-[var(--surface-muted)]/50 transition-colors">
        <td className="py-3 px-4 font-mono text-[11px] font-extrabold whitespace-nowrap">
          <HighlightText text={item.refCode} query={query} />
        </td>
        <td className="py-3 px-4 max-w-[260px]">
          <div className="font-bold truncate">
            <HighlightText text={item.title} query={query} />
          </div>
          <div className="text-[11px] text-[var(--text-muted)] truncate">
            <HighlightText text={item.location} query={query} />
          </div>
        </td>
        <td className="py-3 px-4 text-xs font-semibold text-[var(--text-muted)] hidden md:table-cell whitespace-nowrap">
          {item.categoryLabel}
        </td>
        <td className="py-3 px-4 text-xs font-semibold text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
          {item.neighbourhood}
        </td>
        <td className="py-3 px-4 whitespace-nowrap">
          <span
            className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
            style={{ backgroundColor: sevMeta.bg, color: sevMeta.color }}
          >
            {sevMeta.label}
          </span>
        </td>
        <td className="py-3 px-4 whitespace-nowrap">
          <span
            className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full"
            style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
          >
            {statusMeta.label}
          </span>
        </td>
        <td className="py-3 px-4 text-right whitespace-nowrap">
          <button
            type="button"
            onClick={onToggle}
            className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
          >
            {expanded ? 'Hide' : 'Open'}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="bg-[var(--surface-muted)]/35">
          <td colSpan={7} className="p-4 space-y-3">
            <p className="text-sm text-[var(--text)] leading-relaxed">{item.description}</p>
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((t) => (
                  <span
                    key={t}
                    className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
            {item.submissionRef && (
              <PhotoGallery
                photos={item.submissionRef.photos}
                fallbackPhotoData={item.submissionRef.photoData}
                title={item.title}
                compact
              />
            )}
            {item.adminNote && (
              <div className="p-3 rounded-xl bg-[var(--accent-soft)]/70 border border-[var(--accent)]/25 text-xs">
                <strong className="text-[var(--accent)]">Admin Response: </strong>
                {item.adminNote}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-[var(--text-subtle)] font-semibold">
                {item.author} · {formatRelativeDate(item.createdAtIso)}
              </span>
              {item.submissionRef && (
                <button
                  type="button"
                  onClick={onUpvote}
                  disabled={upvoted}
                  className="inline-flex items-center gap-1 font-bold text-[var(--accent)] disabled:opacity-60 cursor-pointer"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  Support ({item.upvotes})
                </button>
              )}
              {item.placeId && (
                <button
                  type="button"
                  onClick={onOpenPlace}
                  className="font-bold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  View place details
                </button>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

function MetricPill({
  label,
  value,
  color,
}: {
  label: string
  value: number
  color: string
}) {
  return (
    <div className="app-card rounded-2xl p-3 text-center">
      <div className="text-xl font-extrabold leading-none" style={{ color }}>
        {value}
      </div>
      <div className="text-[11px] font-bold text-[var(--text-muted)] mt-1">{label}</div>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (next: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <label className="block">
      <span className="block text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-1">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold focus:border-[var(--accent)] focus:outline-none"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function ToggleChip({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
        active
          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
          : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)]/50'
      }`}
    >
      {label}
    </button>
  )
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const q = query.trim()
  if (!q) return <>{text}</>
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(${escaped})`, 'ig')
  const parts = text.split(regex)
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={i}
            className="bg-[#fef08a] text-[#10241f] rounded px-0.5 font-extrabold"
          >
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  )
}
