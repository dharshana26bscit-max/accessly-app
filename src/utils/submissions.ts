import type {
  AccessibilitySubmission,
  SubmissionSeverity,
  SubmissionStatus,
  SubmissionType,
} from '../types'

const OFFLINE_ERROR =
  'Cannot reach the Accessly backend server. Run "npm run dev:full" (or "npm run server") to connect to SQLite.'

export const SUBMISSION_CATEGORIES = [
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

export const STATUS_META: Record<
  SubmissionStatus,
  { label: string; color: string; bg: string }
> = {
  open: { label: 'Open', color: 'var(--warn)', bg: 'var(--warn-soft)' },
  in_review: { label: 'In Review', color: 'var(--info)', bg: 'var(--info-soft)' },
  resolved: { label: 'Resolved', color: 'var(--good)', bg: 'var(--good-soft)' },
  dismissed: { label: 'Closed', color: 'var(--text-subtle)', bg: 'var(--surface-muted)' },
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
    const res = await fetch(`/api${path}`, {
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
  category: string
  title: string
  location: string
  neighbourhood: string
  severity: SubmissionSeverity
  description: string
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
