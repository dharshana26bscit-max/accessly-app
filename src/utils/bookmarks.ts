import type { AccessibilitySubmission } from '../types'
import { API_BASE } from './auth'

const GUEST_BOOKMARKS_KEY = 'accessly_guest_report_bookmarks_v1'

export function loadGuestBookmarkIds(): string[] {
  try {
    const raw = localStorage.getItem(GUEST_BOOKMARKS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function saveGuestBookmarkIds(ids: string[]): void {
  try {
    localStorage.setItem(GUEST_BOOKMARKS_KEY, JSON.stringify(Array.from(new Set(ids))))
  } catch {
    // Ignore quota errors
  }
}

export async function fetchUserBookmarks(): Promise<{
  submissionIds: string[]
  submissions: AccessibilitySubmission[]
} | null> {
  try {
    const res = await fetch(`${API_BASE}/bookmarks`, { credentials: 'include' })
    if (!res.ok) return null
    const data = (await res.json()) as {
      ok: boolean
      submissionIds?: string[]
      submissions?: AccessibilitySubmission[]
    }
    if (!data?.ok) return null
    return {
      submissionIds: Array.isArray(data.submissionIds) ? data.submissionIds : [],
      submissions: Array.isArray(data.submissions) ? data.submissions : [],
    }
  } catch {
    return null
  }
}

export async function toggleBookmarkOnServer(
  submissionId: string,
): Promise<{ bookmarked: boolean; submissionIds: string[] } | null> {
  try {
    const res = await fetch(`${API_BASE}/bookmarks/toggle`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ submissionId }),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {
      ok: boolean
      bookmarked?: boolean
      submissionIds?: string[]
    }
    if (!data?.ok || !Array.isArray(data.submissionIds)) return null
    return {
      bookmarked: Boolean(data.bookmarked),
      submissionIds: data.submissionIds,
    }
  } catch {
    return null
  }
}
