export type TabId = 'home' | 'explore' | 'audit' | 'community' | 'progress'

export type FeatureKey =
  | 'stepFree'
  | 'wideDoor'
  | 'restroom'
  | 'seating'
  | 'sensory'
  | 'brailleAudio'
  | 'transit'
  | 'lighting'

export type PlaceCategory =
  | 'Cafe'
  | 'Library'
  | 'Park'
  | 'Transit'
  | 'Grocery'
  | 'Clinic'
  | 'Community'

export type AuditRating = 'yes' | 'partial' | 'no' | 'na'

export type Severity = 'low' | 'medium' | 'high'

export interface PlaceReview {
  id: string
  author: string
  date: string
  score: number
  note: string
  tags: string[]
}

export interface Place {
  id: string
  name: string
  category: PlaceCategory
  neighbourhood: string
  address: string
  distanceKm: number
  score: number // 0-100
  verifications: number
  lastVerified: string
  features: FeatureKey[]
  featureDetails: Partial<Record<FeatureKey, string>>
  highlights: string[]
  caution?: string
  mapX: number // 0-100 percentage coordinate inside SVG map
  mapY: number // 0-100 percentage coordinate inside SVG map
  reviews: PlaceReview[]
}

export interface AuditCriteriaItem {
  key: FeatureKey
  label: string
  prompt: string
  weight: number
}

export interface AuditRecord {
  id: string
  placeId: string
  placeName: string
  neighbourhood: string
  category: PlaceCategory
  completedAt: string
  score: number
  ratings: Partial<Record<FeatureKey, AuditRating>>
  note: string
  barrierTags: string[]
  pointsEarned: number
}

export interface CommunityUpdate {
  id: string
  type: 'barrier' | 'verified' | 'audit'
  title: string
  location: string
  neighbourhood: string
  description: string
  author: string
  createdAt: string
  confirmations: number
  confirmedByMe?: boolean
  severity?: Severity
  resolved?: boolean
  placeId?: string
  score?: number
}

export interface AccessibilitySettings {
  theme: 'light' | 'dark'
  largeText: boolean
  highContrast: boolean
  reducedMotion: boolean
  comfortableSpacing?: boolean
}

export interface AppState {
  neighbourhood: string
  places: Place[]
  savedPlaceIds: string[]
  audits: AuditRecord[]
  updates: CommunityUpdate[]
  verifiedPlaceIds: string[]
  settings: AccessibilitySettings
}

export interface BadgeDef {
  id: string
  title: string
  description: string
  goal: number
  current: number
  icon: 'award' | 'footprints' | 'shield' | 'sparkles' | 'bookmark' | 'heart'
}
