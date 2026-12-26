import type {
  AccessibilitySubmission,
  AppNotification,
  AuditRecord,
  IssueSubtype,
  ReportComment,
  ReportCommentKind,
  SubmissionSeverity,
  SubmissionStatus,
  SubmissionType,
} from '../types'
import { API_BASE } from './auth'

const OFFLINE_ERROR =
  'Cannot reach the Accessly backend server. Run "npm run dev:full" (or "npm run server") to connect to SQLite.'

export const ISSUE_SUBTYPE_META: Record<
  IssueSubtype,
  {
    label: string
    shortLabel: string
    category: string
    summary: string
    tags: string[]
    color: string
    bg: string
  }
> = {
  damaged_footpath: {
    label: 'Damaged Footpath',
    shortLabel: 'Damaged Footpath',
    category: 'Damaged Footpath',
    summary: 'Cracks, uneven slabs, potholes, or loose tactile tiles',
    tags: [
      'Cracked concrete',
      'Uneven slab',
      'Tree root lift',
      'Deep pothole',
      'Missing tactile tiles',
      'Standing water',
      'Trip hazard',
    ],
    color: 'var(--warn)',
    bg: 'var(--warn-soft)',
  },
  blocked_pathway: {
    label: 'Blocked Pathway',
    shortLabel: 'Blocked Pathway',
    category: 'Blocked Pathway',
    summary: 'Parked vehicles, construction cones, bins, or overgrowth',
    tags: [
      'Parked vehicle',
      'Blocked curb cut',
      'Construction barrier',
      'Bins / debris',
      'Overgrown hedge',
      'Cafe signage',
      'Wheelchair impassable',
    ],
    color: 'var(--bad)',
    bg: 'var(--bad-soft)',
  },
  accessibility_problem: {
    label: 'Accessibility Problem',
    shortLabel: 'Access Problem',
    category: 'Entrance & Ramps',
    summary: 'Broken ramp, lift outage, heavy door, dim lighting, or restroom issue',
    tags: [
      'Steep / broken ramp',
      'Out-of-order lift',
      'Heavy manual door',
      'Dim lighting',
      'Missing handrail',
      'Blocked restroom',
      'No Braille / signage',
    ],
    color: 'var(--info)',
    bg: 'var(--info-soft)',
  },
}

export const SUBMISSION_CATEGORIES = [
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
] as const

export const SUBMISSION_STATUS_OPTIONS: SubmissionStatus[] = [
  'pending',
  'in_progress',
  'resolved',
  'rejected',
]

export const STATUS_META: Record<
  SubmissionStatus,
  { label: string; color: string; bg: string }
> = {
  pending: { label: 'Pending', color: 'var(--warn)', bg: 'var(--warn-soft)' },
  in_progress: { label: 'In Progress', color: 'var(--info)', bg: 'var(--info-soft)' },
  resolved: { label: 'Resolved', color: 'var(--good)', bg: 'var(--good-soft)' },
  rejected: { label: 'Rejected', color: 'var(--bad)', bg: 'var(--bad-soft)' },
}

export const SEVERITY_META: Record<
  SubmissionSeverity,
  { label: string; color: string; bg: string }
> = {
  low: { label: 'Low', color: 'var(--info)', bg: 'var(--info-soft)' },
  medium: { label: 'Medium', color: 'var(--warn)', bg: 'var(--warn-soft)' },
  high: { label: 'High', color: 'var(--bad)', bg: 'var(--bad-soft)' },
  critical: { label: 'Critical', color: '#ffffff', bg: 'var(--bad)' },
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ status: number; data: T | null; networkError: boolean }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers ?? {}),
      },
      ...options,
    })
    let data: T | null = null
    try {
      data = (await res.json()) as T
    } catch {
      data = null
    }
    return { status: res.status, data, networkError: false }
  } catch {
    return { status: 0, data: null, networkError: true }
  }
}

export async function fetchSubmissions(params: {
  type?: SubmissionType | 'all'
  neighbourhood?: string
  status?: SubmissionStatus | 'all'
  mine?: boolean
} = {}): Promise<
  { ok: true; submissions: AccessibilitySubmission[] } | { ok: false; error: string }
> {
  const qs = new URLSearchParams()
  if (params.type && params.type !== 'all') qs.set('type', params.type)
  if (params.neighbourhood && params.neighbourhood !== 'All Areas') {
    qs.set('neighbourhood', params.neighbourhood)
  }
  if (params.status && params.status !== 'all') qs.set('status', params.status)
  if (params.mine) qs.set('mine', '1')

  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const { status, data, networkError } = await request<{
    ok: boolean
    submissions?: AccessibilitySubmission[]
    error?: string
  }>(`/submissions${suffix}`, { method: 'GET' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !Array.isArray(data.submissions)) {
    return { ok: false, error: data?.error ?? 'Could not load feedback submissions.' }
  }
  return { ok: true, submissions: data.submissions }
}

export async function createSubmission(payload: {
  type: SubmissionType
  issueSubtype?: IssueSubtype | null
  category: string
  title: string
  location: string
  landmarkNote?: string
  neighbourhood: string
  severity: SubmissionSeverity
  description: string
  obstructionTags?: string[]
  latitude?: number | null
  longitude?: number | null
  photoData?: string | null
  photos?: { dataUrl: string; caption: string }[]
  anonymous?: boolean
  authorName?: string
  authorEmail?: string
}): Promise<
  { ok: true; submission: AccessibilitySubmission } | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    submission?: AccessibilitySubmission
    error?: string
  }>('/submissions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.submission) {
    return { ok: false, error: data?.error ?? 'Could not submit your entry.' }
  }
  return { ok: true, submission: data.submission }
}

export async function trackSubmissionByCode(
  code: string,
): Promise<
  { ok: true; submission: AccessibilitySubmission } | { ok: false; error: string }
> {
  const cleaned = code.trim().toUpperCase()
  if (!cleaned) {
    return { ok: false, error: 'Enter a tracking code like ACC-1041.' }
  }
  const { status, data, networkError } = await request<{
    ok: boolean
    submission?: AccessibilitySubmission
    error?: string
  }>(`/submissions/track/${encodeURIComponent(cleaned)}`, { method: 'GET' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.submission) {
    return { ok: false, error: data?.error ?? `No report found for "${cleaned}".` }
  }
  saveRecentTrackingCode(data.submission.referenceCode)
  return { ok: true, submission: data.submission }
}

const RECENT_CODES_KEY = 'accessly_recent_track_codes_v1'

export function loadRecentTrackingCodes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_CODES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((c) => typeof c === 'string') : []
  } catch {
    return []
  }
}

export function saveRecentTrackingCode(code: string): void {
  try {
    const clean = code.trim().toUpperCase()
    if (!clean) return
    const next = [clean, ...loadRecentTrackingCodes().filter((c) => c !== clean)].slice(0, 6)
    localStorage.setItem(RECENT_CODES_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage errors
  }
}

export async function upvoteSubmission(
  id: string,
): Promise<{ ok: true; upvotes: number } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    upvotes?: number
    error?: string
  }>(`/submissions/${encodeURIComponent(id)}/upvote`, { method: 'POST' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || typeof data.upvotes !== 'number') {
    return { ok: false, error: data?.error ?? 'Could not support submission.' }
  }
  return { ok: true, upvotes: data.upvotes }
}

export async function fetchAdminSubmissions(): Promise<
  { ok: true; submissions: AccessibilitySubmission[] } | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    submissions?: AccessibilitySubmission[]
    error?: string
  }>('/admin/submissions', { method: 'GET' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !Array.isArray(data.submissions)) {
    return { ok: false, error: data?.error ?? 'Could not load admin submissions.' }
  }
  return { ok: true, submissions: data.submissions }
}

export async function adminUpdateSubmissionStatus(
  id: string,
  payload: { status: SubmissionStatus; adminNote: string },
): Promise<
  { ok: true; submission: AccessibilitySubmission } | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    submission?: AccessibilitySubmission
    error?: string
  }>(`/admin/submissions/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.submission) {
    return { ok: false, error: data?.error ?? 'Could not update submission status.' }
  }
  return { ok: true, submission: data.submission }
}

export async function adminPostResponse(
  submissionId: string,
  payload: {
    body: string
    visibility: 'public' | 'internal'
    status?: SubmissionStatus
  },
): Promise<
  { ok: true; submission: AccessibilitySubmission } | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    submission?: AccessibilitySubmission
    error?: string
  }>(`/admin/submissions/${encodeURIComponent(submissionId)}/responses`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.submission) {
    return { ok: false, error: data?.error ?? 'Could not post response.' }
  }
  return { ok: true, submission: data.submission }
}

export async function adminDeleteResponse(
  responseId: string,
): Promise<
  { ok: true; submission: AccessibilitySubmission } | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    submission?: AccessibilitySubmission
    error?: string
  }>(`/admin/responses/${encodeURIComponent(responseId)}`, {
    method: 'DELETE',
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.submission) {
    return { ok: false, error: data?.error ?? 'Could not delete response.' }
  }
  return { ok: true, submission: data.submission }
}

export async function adminBulkUpdateStatus(
  ids: string[],
  status: SubmissionStatus,
  adminNote = '',
): Promise<{ ok: true; updatedCount: number } | { ok: false; error: string }> {
  const { status: httpStatus, data, networkError } = await request<{
    ok: boolean
    updatedCount?: number
    error?: string
  }>('/admin/submissions/bulk-status', {
    method: 'POST',
    body: JSON.stringify({ ids, status, adminNote }),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (httpStatus >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Bulk update failed.' }
  }
  return { ok: true, updatedCount: data.updatedCount ?? ids.length }
}

export async function adminBulkDeleteSubmissions(
  ids: string[],
): Promise<{ ok: true; deletedCount: number } | { ok: false; error: string }> {
  const { status: httpStatus, data, networkError } = await request<{
    ok: boolean
    deletedCount?: number
    error?: string
  }>('/admin/submissions/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (httpStatus >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Bulk delete failed.' }
  }
  return { ok: true, deletedCount: data.deletedCount ?? ids.length }
}

export function exportSubmissionsCsv(items: AccessibilitySubmission[]): void {
  const escape = (val: unknown) => {
    const str = String(val ?? '')
    return `"${str.replaceAll('"', '""')}"`
  }
  const headers = [
    'Reference Code',
    'Type',
    'Issue Subtype',
    'Category',
    'Status',
    'Urgency',
    'Title',
    'Location',
    'Neighbourhood',
    'Reporter Name',
    'Reporter Email',
    'Support Votes',
    'Photos',
    'Admin Response',
    'Created At',
    'Updated At',
  ]
  const rows = items.map((s) => [
    s.referenceCode,
    s.type,
    s.issueSubtype ?? '',
    s.category,
    STATUS_META[s.status].label,
    SEVERITY_META[s.severity].label,
    s.title,
    s.location,
    s.neighbourhood,
    s.authorName,
    s.authorEmail ?? '',
    s.upvotes,
    s.photos?.length ?? (s.photoData ? 1 : 0),
    s.adminNote ?? '',
    s.createdAt,
    s.updatedAt,
  ])
  const csv = [headers, ...rows].map((r) => r.map(escape).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `accessly-reports-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export async function adminDeleteSubmission(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    error?: string
  }>(`/admin/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Could not delete submission.' }
  }
  return { ok: true }
}

export function formatRelativeDate(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  if (diff < 60_000) return 'Just now'
  const mins = Math.floor(diff / 60_000)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString()
}

export async function fetchAuditsFromDb(): Promise<AuditRecord[] | null> {
  const { status, data, networkError } = await request<{
    ok: boolean
    audits?: AuditRecord[]
  }>('/audits', { method: 'GET' })
  if (networkError || status !== 200 || !data?.ok || !Array.isArray(data.audits)) {
    return null
  }
  return data.audits
}

export async function saveAuditToDb(audit: AuditRecord): Promise<boolean> {
  const { status, data, networkError } = await request<{ ok: boolean }>('/audits', {
    method: 'POST',
    body: JSON.stringify(audit),
  })
  return !networkError && status === 201 && Boolean(data?.ok)
}

export async function deleteAuditFromDb(auditId: string): Promise<boolean> {
  const { status, data, networkError } = await request<{ ok: boolean }>(
    `/audits/${encodeURIComponent(auditId)}`,
    { method: 'DELETE' },
  )
  return !networkError && status === 200 && Boolean(data?.ok)
}

export async function fetchNotifications(
  trackedCodes: string[] = [],
): Promise<{ notifications: AppNotification[]; unreadCount: number } | null> {
  const qs = trackedCodes.length > 0 ? `?codes=${encodeURIComponent(trackedCodes.join(','))}` : ''
  const { status, data, networkError } = await request<{
    ok: boolean
    notifications?: AppNotification[]
    unreadCount?: number
  }>(`/notifications${qs}`, { method: 'GET' })
  if (networkError || status !== 200 || !data?.ok || !Array.isArray(data.notifications)) {
    return null
  }
  return {
    notifications: data.notifications,
    unreadCount: data.unreadCount ?? data.notifications.filter((n) => !n.isRead).length,
  }
}

export async function markNotificationRead(id: string): Promise<boolean> {
  const { status, data, networkError } = await request<{ ok: boolean }>(
    `/notifications/${encodeURIComponent(id)}/read`,
    { method: 'POST' },
  )
  return !networkError && status === 200 && Boolean(data?.ok)
}

export async function markAllNotificationsRead(codes: string[] = []): Promise<boolean> {
  const { status, data, networkError } = await request<{ ok: boolean }>(
    '/notifications/read-all',
    { method: 'POST', body: JSON.stringify({ codes }) },
  )
  return !networkError && status === 200 && Boolean(data?.ok)
}

export async function dismissNotification(id: string): Promise<boolean> {
  const { status, data, networkError } = await request<{ ok: boolean }>(
    `/notifications/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
  return !networkError && status === 200 && Boolean(data?.ok)
}

export const COMMENT_KIND_META: Record<
  ReportCommentKind,
  { label: string; color: string; bg: string }
> = {
  comment: { label: 'Comment', color: 'var(--text-muted)', bg: 'var(--surface-muted)' },
  helpful_tip: { label: 'Helpful Tip', color: 'var(--accent)', bg: 'var(--accent-soft)' },
  confirm_issue: { label: 'Still Present', color: 'var(--warn)', bg: 'var(--warn-soft)' },
  fixed_update: { label: 'Looks Fixed', color: 'var(--good)', bg: 'var(--good-soft)' },
}

export async function fetchReportComments(
  submissionId: string,
): Promise<{ ok: true; comments: ReportComment[] } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    comments?: ReportComment[]
    error?: string
  }>(`/submissions/${encodeURIComponent(submissionId)}/comments`, { method: 'GET' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !Array.isArray(data.comments)) {
    return { ok: false, error: data?.error ?? 'Could not load comments.' }
  }
  return { ok: true, comments: data.comments }
}

export async function postReportComment(
  submissionId: string,
  payload: { body: string; kind: ReportCommentKind; authorName?: string },
): Promise<
  | { ok: true; comment: ReportComment; commentCount: number }
  | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    comment?: ReportComment
    commentCount?: number
    error?: string
  }>(`/submissions/${encodeURIComponent(submissionId)}/comments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.comment) {
    return { ok: false, error: data?.error ?? 'Could not post comment.' }
  }
  return {
    ok: true,
    comment: data.comment,
    commentCount: data.commentCount ?? 1,
  }
}

export async function markCommentHelpful(
  commentId: string,
): Promise<{ ok: true; helpfulVotes: number } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    helpfulVotes?: number
    error?: string
  }>(`/report-comments/${encodeURIComponent(commentId)}/helpful`, { method: 'POST' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || typeof data.helpfulVotes !== 'number') {
    return { ok: false, error: data?.error ?? 'Could not mark comment helpful.' }
  }
  return { ok: true, helpfulVotes: data.helpfulVotes }
}

export async function deleteReportComment(
  commentId: string,
): Promise<{ ok: true; commentCount: number } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    commentCount?: number
    error?: string
  }>(`/report-comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Could not delete comment.' }
  }
  return { ok: true, commentCount: data.commentCount ?? 0 }
}

export async function updateMySubmission(
  id: string,
  payload: {
    title: string
    location: string
    landmarkNote: string
    neighbourhood: string
    severity: SubmissionSeverity
    description: string
  },
): Promise<
  { ok: true; submission: AccessibilitySubmission } | { ok: false; error: string }
> {
  const { status, data, networkError } = await request<{
    ok: boolean
    submission?: AccessibilitySubmission
    error?: string
  }>(`/submissions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.submission) {
    return { ok: false, error: data?.error ?? 'Could not update report.' }
  }
  return { ok: true, submission: data.submission }
}

export async function deleteMySubmission(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    error?: string
  }>(`/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Could not delete report.' }
  }
  return { ok: true }
}
