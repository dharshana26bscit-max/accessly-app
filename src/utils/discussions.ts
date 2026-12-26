import type { DiscussionThread, DiscussionTopic } from '../types'
import { API_BASE } from './auth'

const OFFLINE_ERROR =
  'Cannot reach the Accessly backend server. Run "npm run dev:full" (or "npm run server") to connect to SQLite.'

export const DISCUSSION_TOPICS: DiscussionTopic[] = [
  'Ramps & Entrances',
  'Sidewalks & Paths',
  'Public Transit',
  'Sensory & Quiet',
  'Visual & Braille',
  'Restrooms & Seating',
  'Community Events',
  'Policy & Ideas',
]

export const TOPIC_STYLE: Record<DiscussionTopic, { color: string; bg: string }> = {
  'Ramps & Entrances': { color: 'var(--accent)', bg: 'var(--accent-soft)' },
  'Sidewalks & Paths': { color: 'var(--warn)', bg: 'var(--warn-soft)' },
  'Public Transit': { color: 'var(--info)', bg: 'var(--info-soft)' },
  'Sensory & Quiet': { color: '#6d28d9', bg: '#f0e9ff' },
  'Visual & Braille': { color: 'var(--info)', bg: 'var(--info-soft)' },
  'Restrooms & Seating': { color: 'var(--good)', bg: 'var(--good-soft)' },
  'Community Events': { color: '#be123c', bg: '#fee7eb' },
  'Policy & Ideas': { color: 'var(--accent)', bg: 'var(--accent-soft)' },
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

export async function fetchDiscussions(params: {
  topic?: DiscussionTopic | 'all'
  neighbourhood?: string
  sort?: 'active' | 'top' | 'newest'
  q?: string
} = {}): Promise<
  { ok: true; discussions: DiscussionThread[] } | { ok: false; error: string }
> {
  const qs = new URLSearchParams()
  if (params.topic && params.topic !== 'all') qs.set('topic', params.topic)
  if (params.neighbourhood && params.neighbourhood !== 'All Areas') {
    qs.set('neighbourhood', params.neighbourhood)
  }
  if (params.sort) qs.set('sort', params.sort)
  if (params.q?.trim()) qs.set('q', params.q.trim())

  const suffix = qs.toString() ? `?${qs.toString()}` : ''
  const { status, data, networkError } = await request<{
    ok: boolean
    discussions?: DiscussionThread[]
    error?: string
  }>(`/discussions${suffix}`, { method: 'GET' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !Array.isArray(data.discussions)) {
    return { ok: false, error: data?.error ?? 'Could not load discussions.' }
  }
  return { ok: true, discussions: data.discussions }
}

export async function fetchDiscussionDetail(
  id: string,
): Promise<{ ok: true; discussion: DiscussionThread } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    discussion?: DiscussionThread
    error?: string
  }>(`/discussions/${encodeURIComponent(id)}`, { method: 'GET' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.discussion) {
    return { ok: false, error: data?.error ?? 'Could not load discussion thread.' }
  }
  return { ok: true, discussion: data.discussion }
}

export async function createDiscussion(payload: {
  title: string
  body: string
  topic: DiscussionTopic
  neighbourhood: string
  tags?: string[]
  authorName?: string
}): Promise<{ ok: true; discussion: DiscussionThread } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    discussion?: DiscussionThread
    error?: string
  }>('/discussions', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.discussion) {
    return { ok: false, error: data?.error ?? 'Could not start discussion.' }
  }
  return { ok: true, discussion: data.discussion }
}

export async function upvoteDiscussion(
  id: string,
): Promise<{ ok: true; upvotes: number } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    upvotes?: number
    error?: string
  }>(`/discussions/${encodeURIComponent(id)}/upvote`, { method: 'POST' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || typeof data.upvotes !== 'number') {
    return { ok: false, error: data?.error ?? 'Could not support discussion.' }
  }
  return { ok: true, upvotes: data.upvotes }
}

export async function addDiscussionReply(
  discussionId: string,
  payload: { body: string; authorName?: string },
): Promise<{ ok: true; discussion: DiscussionThread } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    discussion?: DiscussionThread
    error?: string
  }>(`/discussions/${encodeURIComponent(discussionId)}/replies`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.discussion) {
    return { ok: false, error: data?.error ?? 'Could not post reply.' }
  }
  return { ok: true, discussion: data.discussion }
}

export async function upvoteDiscussionReply(
  replyId: string,
): Promise<{ ok: true; upvotes: number } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    upvotes?: number
    error?: string
  }>(`/discussion-replies/${encodeURIComponent(replyId)}/upvote`, { method: 'POST' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || typeof data.upvotes !== 'number') {
    return { ok: false, error: data?.error ?? 'Could not support reply.' }
  }
  return { ok: true, upvotes: data.upvotes }
}

export async function adminTogglePinDiscussion(
  id: string,
): Promise<{ ok: true; discussion: DiscussionThread } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    discussion?: DiscussionThread
    error?: string
  }>(`/admin/discussions/${encodeURIComponent(id)}/pin`, { method: 'POST' })

  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok || !data.discussion) {
    return { ok: false, error: data?.error ?? 'Could not update pin state.' }
  }
  return { ok: true, discussion: data.discussion }
}

export async function deleteDiscussion(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{ ok: boolean; error?: string }>(
    `/discussions/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  )
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Could not delete discussion.' }
  }
  return { ok: true }
}

export async function deleteDiscussionReply(
  replyId: string,
): Promise<{ ok: true; discussion: DiscussionThread | null } | { ok: false; error: string }> {
  const { status, data, networkError } = await request<{
    ok: boolean
    discussion?: DiscussionThread | null
    error?: string
  }>(`/discussion-replies/${encodeURIComponent(replyId)}`, { method: 'DELETE' })
  if (networkError) return { ok: false, error: OFFLINE_ERROR }
  if (status >= 400 || !data?.ok) {
    return { ok: false, error: data?.error ?? 'Could not delete reply.' }
  }
  return { ok: true, discussion: data.discussion ?? null }
}
