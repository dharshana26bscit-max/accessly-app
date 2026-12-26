import type {
  AccessibilitySettings,
  CommunityUpdate,
  FeatureKey,
  Place,
  PlaceCategory,
} from '../types'
import { apiRequest } from './auth'

export async function fetchPlacesFromDb(): Promise<{
  places: Place[]
  savedPlaceIds: string[]
  verifiedPlaceIds: string[]
} | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    places?: Place[]
    savedPlaceIds?: string[]
    verifiedPlaceIds?: string[]
  }>('/places', { method: 'GET' })
  if (networkError || status >= 400 || !data?.ok || !Array.isArray(data.places)) {
    return null
  }
  return {
    places: data.places,
    savedPlaceIds: Array.isArray(data.savedPlaceIds) ? data.savedPlaceIds : [],
    verifiedPlaceIds: Array.isArray(data.verifiedPlaceIds) ? data.verifiedPlaceIds : [],
  }
}

export async function createPlaceInDb(payload: {
  id: string
  name: string
  address: string
  category: PlaceCategory
  neighbourhood: string
  score: number
  features: FeatureKey[]
  highlights: string[]
  mapX: number
  mapY: number
  initialReview: {
    author: string
    score: number
    note: string
    tags: string[]
  }
}): Promise<Place | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    place?: Place
  }>('/places', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (networkError || status >= 400 || !data?.ok || !data.place) return null
  return data.place
}

export async function verifyPlaceInDb(placeId: string): Promise<{
  place: Place
  verifiedPlaceIds: string[]
} | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    place?: Place
    verifiedPlaceIds?: string[]
  }>(`/places/${encodeURIComponent(placeId)}/verify`, {
    method: 'POST',
  })
  if (networkError || status >= 400 || !data?.ok || !data.place) return null
  return {
    place: data.place,
    verifiedPlaceIds: Array.isArray(data.verifiedPlaceIds) ? data.verifiedPlaceIds : [],
  }
}

export async function addPlaceReviewInDb(
  placeId: string,
  payload: {
    author: string
    score: number
    note: string
    tags: string[]
    yesFeatures: FeatureKey[]
  },
): Promise<Place | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    place?: Place
  }>(`/places/${encodeURIComponent(placeId)}/reviews`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (networkError || status >= 400 || !data?.ok || !data.place) return null
  return data.place
}

export async function toggleSavedPlaceInDb(placeId: string): Promise<{
  saved: boolean
  savedPlaceIds: string[]
} | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    saved?: boolean
    savedPlaceIds?: string[]
  }>('/places/saved/toggle', {
    method: 'POST',
    body: JSON.stringify({ placeId }),
  })
  if (networkError || status >= 400 || !data?.ok || !Array.isArray(data.savedPlaceIds)) {
    return null
  }
  return {
    saved: Boolean(data.saved),
    savedPlaceIds: data.savedPlaceIds,
  }
}

export async function fetchUpdatesFromDb(): Promise<CommunityUpdate[] | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    updates?: CommunityUpdate[]
  }>('/updates', { method: 'GET' })
  if (networkError || status >= 400 || !data?.ok || !Array.isArray(data.updates)) {
    return null
  }
  return data.updates
}

export async function createUpdateInDb(payload: {
  id: string
  type: CommunityUpdate['type']
  title: string
  location: string
  neighbourhood: string
  description: string
  author: string
  severity?: string
  resolved?: boolean
  placeId?: string
  score?: number
}): Promise<CommunityUpdate | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    update?: CommunityUpdate
  }>('/updates', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (networkError || status >= 400 || !data?.ok || !data.update) return null
  return data.update
}

export async function updateCommunityUpdateInDb(
  id: string,
  payload: { resolved?: boolean; confirm?: boolean },
): Promise<CommunityUpdate | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    update?: CommunityUpdate
  }>(`/updates/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  if (networkError || status >= 400 || !data?.ok || !data.update) return null
  return data.update
}

export async function fetchPreferencesFromDb(): Promise<{
  neighbourhood: string
  settings: AccessibilitySettings
} | null> {
  const { status, data, networkError } = await apiRequest<{
    ok: boolean
    neighbourhood?: string
    settings?: AccessibilitySettings
  }>('/preferences', { method: 'GET' })
  if (networkError || status >= 400 || !data?.ok || !data.settings) return null
  return {
    neighbourhood: data.neighbourhood ?? 'Maplewood',
    settings: data.settings,
  }
}

export async function savePreferencesToDb(
  neighbourhood: string,
  settings: AccessibilitySettings,
): Promise<boolean> {
  const { status, data, networkError } = await apiRequest<{ ok: boolean }>('/preferences', {
    method: 'PUT',
    body: JSON.stringify({ neighbourhood, settings }),
  })
  return !networkError && status < 400 && Boolean(data?.ok)
}
