export type TabId = 'home' | 'admin' | 'explore' | 'audit' | 'feedback' | 'community' | 'discuss' | 'progress' | 'profile'

export type DiscussionTopic =
  | 'Ramps & Entrances'
  | 'Sidewalks & Paths'
  | 'Public Transit'
  | 'Sensory & Quiet'
  | 'Visual & Braille'
  | 'Restrooms & Seating'
  | 'Community Events'
  | 'Policy & Ideas'

export interface DiscussionReply {
  id: string
  discussionId: string
  userId: string | null
  authorName: string
  authorRole: MemberRole
  body: string
  isOfficial: boolean
  upvotes: number
  createdAt: string
}

export interface DiscussionThread {
  id: string
  userId: string | null
  authorName: string
  authorRole: MemberRole
  title: string
  body: string
  topic: DiscussionTopic
  neighbourhood: string
  tags: string[]
  upvotes: number
  pinned: boolean
  replyCount: number
  replies?: DiscussionReply[]
  createdAt: string
  updatedAt: string
}

export type SubmissionType = 'feedback' | 'complaint'
export type IssueSubtype =
  | 'damaged_footpath'
  | 'blocked_pathway'
  | 'accessibility_problem'
export type SubmissionStatus = 'pending' | 'in_progress' | 'resolved' | 'rejected'
export type SubmissionSeverity = 'low' | 'medium' | 'high' | 'critical'

export interface SubmissionPhoto {
  id: string
  dataUrl: string
  caption: string
}

export interface SubmissionStatusEvent {
  id: number
  status: SubmissionStatus
  note: string
  actorName: string
  createdAt: string
}

export interface SubmissionResponse {
  id: string
  submissionId: string
  authorName: string
  body: string
  visibility: 'public' | 'internal'
  statusAtTime: SubmissionStatus
  createdAt: string
}

export type ReportCommentKind =
  | 'comment'
  | 'helpful_tip'
  | 'confirm_issue'
  | 'fixed_update'

export interface ReportComment {
  id: string
  submissionId: string
  userId: string | null
  authorName: string
  authorRole: MemberRole
  kind: ReportCommentKind
  body: string
  helpfulVotes: number
  createdAt: string
}

export interface AppNotification {
  id: string
  submissionId: string | null
  referenceCode: string
  title: string
  message: string
  type: 'status_change' | 'admin_response' | 'comment'
  status: SubmissionStatus | null
  isRead: boolean
  createdAt: string
}

export interface AccessibilitySubmission {
  id: string
  referenceCode: string
  userId: string | null
  authorName: string
  authorEmail?: string | null
  type: SubmissionType
  issueSubtype?: IssueSubtype | null
  category: string
  title: string
  location: string
  landmarkNote?: string | null
  neighbourhood: string
  severity: SubmissionSeverity
  description: string
  obstructionTags?: string[]
  latitude?: number | null
  longitude?: number | null
  photoData?: string | null
  photos?: SubmissionPhoto[]
  responses?: SubmissionResponse[]
  commentCount?: number
  history?: SubmissionStatusEvent[]
  status: SubmissionStatus
  adminNote: string | null
  upvotes: number
  createdAt: string
  updatedAt: string
}

export type MemberRole =
  | 'Resident'
  | 'Accessibility Advocate'
  | 'Caregiver'
  | 'Local Venue'
  | 'Administrator'

export interface AuthUser {
  id: string
  name: string
  email: string
  neighbourhood: string
  role: MemberRole
  passwordHash: string
  saltHex: string
  iterations: number
  sourceVerified: boolean
  verifiedAt?: string
  createdAt: string
  authSource: string // origin bound at registration time
}

export interface AuthSession {
  nonce: string
  userId: string
  email: string
  name: string
  role: MemberRole
  neighbourhood: string
  sourceOrigin: string
  sourceVerified: boolean
  issuedAt: number
  expiresAt: number
  rememberMe: boolean
  backend?: 'sqlite' | 'offline'
}

export interface AuthAuditEvent {
  id: number
  user_id?: string | null
  email?: string
  event: string
  origin: string
  created_at: string
}

export interface AdminUserRecord {
  id: string
  name: string
  email: string
  neighbourhood: string
  role: MemberRole
  sourceVerified: boolean
  verifiedAt?: string | null
  authSource: string
  failedAttempts: number
  lockedUntil: number | null
  activeSessions: number
  createdAt: string
}

export interface AdminOverviewStats {
  totalUsers: number
  verifiedUsers: number
  lockedUsers: number
  activeSessions: number
  auditEventsCount: number
  pendingCodes: number
  submissionsCount?: number
  photosCount?: number
  checkInAuditsCount?: number
  dbFile: string
  byRole: { role: string; count: number }[]
  byNeighbourhood: { neighbourhood: string; count: number }[]
}

export interface BackendHealth {
  ok: boolean
  database: string
  dbFile: string
  usersCount: number
  sessionsCount: number
  serverTime: string
}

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
  submittedByMe?: boolean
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

export interface UserProfile {
  userId: string
  name: string
  email: string
  role: MemberRole
  neighbourhood: string
  bio: string
  phone: string
  accessibilityNeeds: string[]
  sourceVerified: boolean
  verificationMethod: string
  createdAt: string
  lastLoginAt: string | null
}

export interface UserProfileStats {
  submittedCount: number
  pendingCount: number
  inProgressCount: number
  resolvedCount: number
  bookmarksCount: number
  commentsCount: number
  discussionsCount: number
}
