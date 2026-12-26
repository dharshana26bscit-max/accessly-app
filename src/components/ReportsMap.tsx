import {
  Accessibility,
  Ban,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Construction,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type {
  AccessibilitySubmission,
  AuthSession,
  SubmissionSeverity,
  SubmissionStatus,
} from '../types'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  STATUS_META,
  formatRelativeDate,
} from '../utils/submissions'
import { PhotoGallery } from './PhotoGallery'
import { ReportComments } from './ReportComments'

export interface MapReportItem {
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
  upvotes: number
  tags: string[]
  landmarkNote?: string | null
  latitude?: number | null
  longitude?: number | null
  adminNote?: string | null
  placeId?: string
  photoCount: number
  submissionRef?: AccessibilitySubmission
}

interface ReportsMapProps {
  items: MapReportItem[]
  session?: AuthSession | null
  bookmarkedIds?: string[]
  onToggleBookmark?: (submissionId: string, label?: string) => void
  upvotedIds: string[]
  onUpvote: (item: MapReportItem) => void
  onOpenPlace?: (item: MapReportItem) => void
  onNotify?: (msg: string) => void
}

const SEVERITY_PIN_COLOR: Record<SubmissionSeverity, string> = {
  critical: '#b91c1c',
  high: '#dc2626',
  medium: '#d97706',
  low: '#0f6e66',
}

const STATUS_PIN_COLOR: Record<SubmissionStatus, string> = {
  pending: '#d97706',
  in_progress: '#1d4ed8',
  resolved: '#15803d',
  rejected: '#dc2626',
}

const AREA_BOUNDS: Record<
  string,
  { cx: number; cy: number; rx: number; ry: number }
> = {
  Maplewood: { cx: 47, cy: 31, rx: 18, ry: 14 },
  Riverside: { cx: 48, cy: 73, rx: 22, ry: 13 },
  Oakridge: { cx: 21, cy: 52, rx: 13, ry: 15 },
}

const KNOWN_LANDMARKS: { match: string; x: number; y: number }[] = [
  { match: 'library', x: 28, y: 26 },
  { match: 'greenway', x: 74, y: 21 },
  { match: 'meadow', x: 71, y: 24 },
  { match: 'sunbeam', x: 56, y: 39 },
  { match: 'elm', x: 53, y: 44 },
  { match: 'cedar', x: 38, y: 28 },
  { match: 'riverside station', x: 36, y: 72 },
  { match: 'canal', x: 38, y: 75 },
  { match: 'harvest', x: 64, y: 73 },
  { match: 'harbor', x: 61, y: 76 },
  { match: 'oakridge arts', x: 82, y: 54 },
  { match: 'pine square', x: 80, y: 57 },
  { match: 'birch', x: 19, y: 57 },
  { match: 'clinic', x: 18, y: 58 },
]

function hashString(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h)
}

function resolvePinCoordinates(item: MapReportItem): { x: number; y: number; exact: boolean } {
  const hay = `${item.location} ${item.title}`.toLowerCase()
  for (const lm of KNOWN_LANDMARKS) {
    if (hay.includes(lm.match)) {
      const jitter = hashString(item.id)
      const dx = ((jitter % 11) - 5) * 0.45
      const dy = (((jitter >> 4) % 11) - 5) * 0.45
      return {
        x: Math.max(8, Math.min(92, lm.x + dx)),
        y: Math.max(10, Math.min(88, lm.y + dy)),
        exact: true,
      }
    }
  }

  const area = AREA_BOUNDS[item.neighbourhood] ?? AREA_BOUNDS.Maplewood
  const h = hashString(`${item.id}:${item.location}`)
  const angle = ((h % 360) * Math.PI) / 180
  const dist = 0.25 + ((h >> 8) % 65) / 100
  return {
    x: Math.max(8, Math.min(92, area.cx + Math.cos(angle) * area.rx * dist)),
    y: Math.max(10, Math.min(88, area.cy + Math.sin(angle) * area.ry * dist)),
    exact: false,
  }
}

function PinGlyph({ item }: { item: MapReportItem }) {
  const subtype = item.submissionRef?.issueSubtype
  if (item.kind === 'audit') return <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
  if (item.kind === 'feedback') return <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
  if (subtype === 'damaged_footpath') return <Construction className="w-4 h-4" aria-hidden="true" />
  if (subtype === 'blocked_pathway') return <Ban className="w-4 h-4" aria-hidden="true" />
  return <Accessibility className="w-4 h-4" aria-hidden="true" />
}

export function ReportsMap({
  items,
  session = null,
  bookmarkedIds = [],
  onToggleBookmark,
  upvotedIds,
  onUpvote,
  onOpenPlace,
  onNotify,
}: ReportsMapProps) {
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id ?? null)
  const [colorMode, setColorMode] = useState<'severity' | 'status'>('severity')
  const [zoom, setZoom] = useState<number>(1)

  const placedPins = useMemo(() => {
    // Place pins and nudge any overlapping pairs slightly apart
    const coords = items.map((item) => ({
      item,
      ...resolvePinCoordinates(item),
    }))
    for (let i = 0; i < coords.length; i++) {
      for (let j = i + 1; j < coords.length; j++) {
        const dx = coords[j].x - coords[i].x
        const dy = coords[j].y - coords[i].y
        const dist = Math.hypot(dx, dy)
        if (dist < 5.5) {
          const angle = j * 1.15
          coords[j].x = Math.max(8, Math.min(92, coords[j].x + Math.cos(angle) * 5.2))
          coords[j].y = Math.max(10, Math.min(88, coords[j].y + Math.sin(angle) * 5.2))
        }
      }
    }
    return coords
  }, [items])

  const selectedIndex = useMemo(() => {
    if (placedPins.length === 0) return -1
    const idx = placedPins.findIndex((p) => p.item.id === selectedId)
    return idx >= 0 ? idx : 0
  }, [placedPins, selectedId])

  const activePin = selectedIndex >= 0 ? placedPins[selectedIndex] : null
  const activeItem = activePin?.item ?? null

  const stepPin = (dir: -1 | 1) => {
    if (placedPins.length === 0) return
    const nextIdx = (selectedIndex + dir + placedPins.length) % placedPins.length
    setSelectedId(placedPins[nextIdx].item.id)
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Map Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="inline-flex p-1 rounded-2xl bg-[var(--surface)] border border-[var(--border)]"
          role="group"
          aria-label="Map pin color mode"
        >
          <button
            type="button"
            onClick={() => setColorMode('severity')}
            aria-pressed={colorMode === 'severity'}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              colorMode === 'severity'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            Color by Urgency
          </button>
          <button
            type="button"
            onClick={() => setColorMode('status')}
            aria-pressed={colorMode === 'status'}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              colorMode === 'status'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            Color by Status
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-[var(--text-muted)]">
          {colorMode === 'severity' ? (
            <>
              <LegendDot color="#b91c1c" label="Critical" />
              <LegendDot color="#dc2626" label="High" />
              <LegendDot color="#d97706" label="Medium" />
              <LegendDot color="#0f6e66" label="Low" />
            </>
          ) : (
            <>
              <LegendDot color="#d97706" label="Pending" />
              <LegendDot color="#1d4ed8" label="In Progress" />
              <LegendDot color="#15803d" label="Resolved" />
              <LegendDot color="#dc2626" label="Rejected" />
            </>
          )}
        </div>
      </div>

      {/* Interactive Map Canvas */}
      <div className="app-card rounded-[1.75rem] overflow-hidden">
        <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] lg:aspect-[21/10] bg-[var(--map-bg)] overflow-hidden select-none">
          <div
            className="absolute inset-0 origin-center transition-transform duration-300"
            style={{ transform: `scale(${zoom})` }}
          >
            {/* Vector Neighbourhood Basemap */}
            <svg
              viewBox="0 0 1000 560"
              preserveAspectRatio="xMidYMid slice"
              className="absolute inset-0 w-full h-full"
              aria-hidden="true"
            >
              {/* Neighbourhood Zone Tints */}
              <ellipse cx="470" cy="175" rx="260" ry="130" fill="var(--accent)" opacity="0.045" />
              <ellipse cx="480" cy="420" rx="310" ry="110" fill="var(--info)" opacity="0.045" />
              <ellipse cx="200" cy="300" rx="145" ry="135" fill="var(--warn)" opacity="0.045" />

              {/* Parkland */}
              <path
                d="M 635 30 C 735 12, 885 45, 920 135 C 940 190, 860 225, 765 205 C 660 185, 600 112, 635 30 Z"
                fill="var(--map-park)"
                opacity="0.9"
              />
              <rect x="65" y="295" width="150" height="92" rx="26" fill="var(--map-park)" opacity="0.55" />

              {/* River / Creek */}
              <path
                d="M -20 455 C 185 430, 315 505, 520 448 C 695 398, 825 470, 1020 418 L 1020 480 C 825 530, 695 462, 520 510 C 315 568, 185 492, -20 520 Z"
                fill="var(--map-water)"
                opacity="0.88"
              />

              {/* Blocks */}
              <g fill="var(--surface)" opacity="0.45">
                <rect x="65" y="55" width="145" height="82" rx="14" />
                <rect x="255" y="62" width="180" height="75" rx="14" />
                <rect x="470" y="68" width="120" height="88" rx="14" />
                <rect x="110" y="182" width="165" height="82" rx="14" />
                <rect x="330" y="185" width="190" height="92" rx="14" />
                <rect x="570" y="220" width="165" height="84" rx="14" />
                <rect x="780" y="238" width="160" height="96" rx="14" />
                <rect x="320" y="328" width="215" height="76" rx="14" />
                <rect x="595" y="346" width="175" height="62" rx="14" />
              </g>

              {/* Street Network */}
              <g stroke="var(--map-road)" strokeLinecap="round" fill="none">
                <path d="M 0 162 L 1000 162" strokeWidth="20" />
                <path d="M 0 296 L 1000 288" strokeWidth="18" />
                <path d="M 0 422 L 1000 398" strokeWidth="16" />
                <path d="M 295 0 L 285 560" strokeWidth="19" />
                <path d="M 550 0 L 560 560" strokeWidth="17" />
                <path d="M 760 0 L 750 560" strokeWidth="13" />
                <path d="M 105 0 L 95 560" strokeWidth="11" opacity="0.85" />
              </g>

              {/* Neighbourhood & Street Labels */}
              <g
                fill="var(--text-subtle)"
                fontFamily="Plus Jakarta Sans, sans-serif"
                fontWeight="800"
              >
                <text x="315" y="42" fontSize="14" letterSpacing="2" opacity="0.55">
                  MAPLEWOOD
                </text>
                <text x="72" y="218" fontSize="14" letterSpacing="2" opacity="0.55">
                  OAKRIDGE
                </text>
                <text x="415" y="535" fontSize="14" letterSpacing="2" opacity="0.55">
                  RIVERSIDE
                </text>
                <text x="330" y="153" fontSize="11" opacity="0.72">
                  CEDAR AVENUE
                </text>
                <text x="585" y="280" fontSize="11" opacity="0.72">
                  ELM STREET
                </text>
                <text x="155" y="413" fontSize="11" opacity="0.72">
                  HARBOR WAY
                </text>
                <text x="712" y="114" fontSize="12" fill="var(--good)" opacity="0.85">
                  Greenway Park
                </text>
              </g>
            </svg>

            {/* Interactive Report Pins */}
            {placedPins.map(({ item, x, y }) => {
              const active = activeItem?.id === item.id
              const pinColor =
                colorMode === 'severity'
                  ? SEVERITY_PIN_COLOR[item.severity]
                  : STATUS_PIN_COLOR[item.status]
              const urgentPulse =
                item.status === 'pending' &&
                (item.severity === 'critical' || item.severity === 'high')

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  aria-label={`${item.refCode}: ${item.title}, ${item.location}`}
                  aria-pressed={active}
                  style={{ left: `${x}%`, top: `${y}%`, backgroundColor: pinColor }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full text-white border-2 border-white shadow-md transition-transform cursor-pointer ${
                    active
                      ? 'w-11 h-11 z-30 scale-110 ring-4 ring-[var(--accent)]/40'
                      : 'w-9 h-9 z-10 hover:scale-110 hover:z-20'
                  }`}
                >
                  {urgentPulse && !active && (
                    <span
                      className="absolute inset-0 rounded-full animate-ping opacity-35"
                      style={{ backgroundColor: pinColor }}
                      aria-hidden="true"
                    />
                  )}
                  <PinGlyph item={item} />
                </button>
              )
            })}
          </div>

          {/* Floating Map Zoom Controls */}
          <div className="absolute top-3 right-3 z-30 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
              aria-label="Zoom in map"
              className="w-8 h-8 rounded-xl bg-[var(--surface)]/92 border border-[var(--border)] shadow-sm flex items-center justify-center text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
              aria-label="Zoom out map"
              className="w-8 h-8 rounded-xl bg-[var(--surface)]/92 border border-[var(--border)] shadow-sm flex items-center justify-center text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                onClick={() => setZoom(1)}
                aria-label="Reset map zoom"
                className="w-8 h-8 rounded-xl bg-[var(--surface)]/92 border border-[var(--border)] shadow-sm flex items-center justify-center text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Count badge */}
          <div className="absolute top-3 left-3 z-30 px-3 py-1.5 rounded-full bg-[var(--surface)]/92 backdrop-blur-md border border-[var(--border)] text-[11px] font-extrabold shadow-sm">
            {items.length} report{items.length === 1 ? '' : 's'} pinned
          </div>

          {items.length === 0 && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-[var(--bg)]/65 backdrop-blur-xs">
              <MapPin className="w-8 h-8 text-[var(--text-subtle)] mb-2" />
              <p className="text-sm font-extrabold">No reports to display on the map</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Adjust or clear your active search filters to show pins.
              </p>
            </div>
          )}
        </div>

        {/* Selected Report Preview Panel */}
        {activeItem && (
          <div className="p-4 sm:p-5 bg-[var(--surface)] border-t border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10.5px] font-extrabold px-2 py-0.5 rounded-md bg-[var(--surface-muted)] border border-[var(--border)]">
                    {activeItem.refCode}
                  </span>
                  <span
                    className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: SEVERITY_META[activeItem.severity].bg,
                      color: SEVERITY_META[activeItem.severity].color,
                    }}
                  >
                    {SEVERITY_META[activeItem.severity].label}
                  </span>
                  <span
                    className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor: STATUS_META[activeItem.status].bg,
                      color: STATUS_META[activeItem.status].color,
                    }}
                  >
                    {STATUS_META[activeItem.status].label}
                  </span>
                  {activeItem.submissionRef?.issueSubtype &&
                    ISSUE_SUBTYPE_META[activeItem.submissionRef.issueSubtype] && (
                      <span
                        className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor:
                            ISSUE_SUBTYPE_META[activeItem.submissionRef.issueSubtype].bg,
                          color:
                            ISSUE_SUBTYPE_META[activeItem.submissionRef.issueSubtype].color,
                        }}
                      >
                        {ISSUE_SUBTYPE_META[activeItem.submissionRef.issueSubtype].shortLabel}
                      </span>
                    )}
                </div>

                <h3 className="text-base font-extrabold leading-snug">{activeItem.title}</h3>
                <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    {activeItem.location} · {activeItem.neighbourhood}
                  </span>
                  <span>
                    • {activeItem.author} · {formatRelativeDate(activeItem.createdAtIso)}
                  </span>
                </p>
              </div>

              {/* Prev / Next pin navigation */}
              {placedPins.length > 1 && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepPin(-1)}
                    aria-label="Previous report pin"
                    className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--accent)] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-bold text-[var(--text-subtle)] px-1.5">
                    {selectedIndex + 1}/{placedPins.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => stepPin(1)}
                    aria-label="Next report pin"
                    className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--accent)] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <p className="text-sm text-[var(--text)] leading-relaxed">{activeItem.description}</p>

            {activeItem.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-muted)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {activeItem.submissionRef && (
              <PhotoGallery
                photos={activeItem.submissionRef.photos}
                fallbackPhotoData={activeItem.submissionRef.photoData}
                title={activeItem.title}
                compact
              />
            )}

            {activeItem.adminNote && (
              <div className="p-3 rounded-2xl bg-[var(--accent-soft)]/70 border border-[var(--accent)]/25 text-xs">
                <div className="inline-flex items-center gap-1 font-extrabold text-[var(--accent)] mb-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin Response
                </div>
                <p className="text-[var(--text)]">{activeItem.adminNote}</p>
              </div>
            )}

            {activeItem.submissionRef && (
              <ReportComments
                key={activeItem.submissionRef.id}
                submissionId={activeItem.submissionRef.id}
                session={session}
                initialCount={activeItem.submissionRef.commentCount ?? 0}
                compact
                onNotify={onNotify}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
              <div className="flex flex-wrap items-center gap-2">
                {activeItem.submissionRef && onToggleBookmark && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleBookmark(activeItem.submissionRef!.id, activeItem.refCode)
                    }
                    aria-pressed={bookmarkedIds.includes(activeItem.submissionRef.id)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      bookmarkedIds.includes(activeItem.submissionRef.id)
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                        : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--accent)]'
                    }`}
                  >
                    <Bookmark
                      className="w-3.5 h-3.5"
                      fill={
                        bookmarkedIds.includes(activeItem.submissionRef.id)
                          ? 'currentColor'
                          : 'none'
                      }
                    />
                    {bookmarkedIds.includes(activeItem.submissionRef.id) ? 'Saved' : 'Save'}
                  </button>
                )}
                {activeItem.submissionRef && (
                  <button
                    type="button"
                    disabled={upvotedIds.includes(activeItem.id)}
                    onClick={() => onUpvote(activeItem)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      upvotedIds.includes(activeItem.id)
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] cursor-default'
                        : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    {upvotedIds.includes(activeItem.id) ? 'Supported' : 'Support'} (
                    {activeItem.upvotes})
                  </button>
                )}
                {typeof activeItem.latitude === 'number' &&
                  typeof activeItem.longitude === 'number' && (
                    <a
                      href={`https://maps.google.com/?q=${activeItem.latitude},${activeItem.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open GPS Pin
                    </a>
                  )}
              </div>

              {onOpenPlace && activeItem.submissionRef == null && (
                <button
                  type="button"
                  onClick={() => onOpenPlace(activeItem)}
                  className="text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Open place details
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
      {label}
    </span>
  )
}
