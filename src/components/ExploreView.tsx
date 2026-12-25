import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  List,
  Map as MapIcon,
  MapPin,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { FEATURE_META, NEIGHBOURHOODS } from '../data/seed'
import type { FeatureKey, Place } from '../types'
import { scoreTone } from '../utils/scoring'
import { categoryTint } from '../utils/categoryTint'
import { CategoryIcon, FeatureIcon } from './Icons'
import { NeighbourhoodMap } from './NeighbourhoodMap'
import { ScoreRing } from './ScoreRing'

interface ExploreViewProps {
  neighbourhood: string
  onSelectNeighbourhood: (n: string) => void
  places: Place[]
  savedIds: string[]
  activeBarriers: number
  initialFeature?: FeatureKey | 'all'
  onToggleSave: (placeId: string) => void
  onOpenPlace: (place: Place) => void
  onQuickAudit: () => void
  onOpenReport: () => void
}

const FILTER_FEATURES: FeatureKey[] = [
  'stepFree',
  'wideDoor',
  'restroom',
  'sensory',
  'brailleAudio',
  'transit',
  'seating',
]

export function ExploreView({
  neighbourhood,
  onSelectNeighbourhood,
  places,
  savedIds,
  activeBarriers,
  initialFeature = 'all',
  onToggleSave,
  onOpenPlace,
  onQuickAudit,
  onOpenReport,
}: ExploreViewProps) {
  const [query, setQuery] = useState('')
  const [activeFeature, setActiveFeature] = useState<FeatureKey | 'all'>(initialFeature)
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list')

  const areaPlaces = useMemo(() => {
    if (neighbourhood === 'All Areas') return places
    return places.filter((p) => p.neighbourhood === neighbourhood)
  }, [places, neighbourhood])

  const filteredPlaces = useMemo(() => {
    return areaPlaces
      .filter((p) => {
        if (activeFeature !== 'all' && !p.features.includes(activeFeature)) return false
        if (!query.trim()) return true
        const q = query.toLowerCase()
        return (
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          p.highlights.some((h) => h.toLowerCase().includes(q))
        )
      })
      .sort((a, b) => b.score - a.score)
  }, [areaPlaces, activeFeature, query])

  const areaAvgScore = useMemo(() => {
    if (areaPlaces.length === 0) return 0
    return Math.round(areaPlaces.reduce((s, p) => s + p.score, 0) / areaPlaces.length)
  }, [areaPlaces])

  const stepFreeCount = useMemo(
    () => areaPlaces.filter((p) => p.features.includes('stepFree')).length,
    [areaPlaces],
  )

  return (
    <div className="space-y-5 safe-pt pb-6 animate-fade-in">
      {/* Top Header */}
      <header className="flex items-start justify-between gap-3 pt-1">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] mb-1 md:hidden">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Accessly
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
            Explore your neighbourhood
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Verified local access notes shared by neighbours.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenReport}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs font-bold hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Report Barrier</span>
          <span className="sm:hidden">Report</span>
        </button>
      </header>

      {/* Neighbourhood switcher */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5" role="group" aria-label="Filter by neighbourhood">
        {NEIGHBOURHOODS.map((n) => {
          const active = neighbourhood === n
          return (
            <button
              key={n}
              type="button"
              onClick={() => onSelectNeighbourhood(n)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
                active
                  ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              {n}
            </button>
          )
        })}
      </div>

      {/* Hero Summary Card */}
      <section
        aria-label="Neighbourhood accessibility snapshot"
        className="rounded-[1.75rem] p-5 sm:p-6 text-white relative overflow-hidden"
        style={{
          background:
            'linear-gradient(135deg, #0b5650 0%, #0f6e66 55%, #168c80 100%)',
        }}
      >
        <div
          className="absolute -right-10 -top-12 w-48 h-48 rounded-full bg-white/10 blur-2xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -left-8 -bottom-12 w-40 h-40 rounded-full bg-[#7de2d1]/20 blur-2xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">
              {neighbourhood === 'All Areas' ? 'Citywide Snapshot' : `${neighbourhood} Snapshot`}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold mt-1 leading-snug">
              {areaAvgScore >= 85
                ? 'Strong step-free access nearby'
                : areaAvgScore >= 70
                  ? 'Good progress, a few spots to verify'
                  : 'Your check-ins can help map gaps'}
            </h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-3 text-xs font-semibold text-white/90">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#7de2d1]" />
                {stepFreeCount}/{areaPlaces.length} step-free
              </span>
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#fde68a]" />
                {activeBarriers} active alerts
              </span>
            </div>
          </div>

          <ScoreRing score={areaAvgScore} size={82} strokeWidth={7} showLabel inverted />
        </div>

        <div className="relative flex flex-wrap items-center gap-2.5 mt-5">
          <button
            type="button"
            onClick={onQuickAudit}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white text-[#0b5650] text-xs sm:text-sm font-extrabold hover:bg-[#e7f5f3] transition-colors shadow-sm cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4" />
            Start Quick Check-In
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'list' ? 'map' : 'list')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white text-xs sm:text-sm font-bold backdrop-blur-sm transition-colors cursor-pointer"
          >
            {viewMode === 'list' ? <MapIcon className="w-4 h-4" /> : <List className="w-4 h-4" />}
            {viewMode === 'list' ? 'Open Map' : 'Show List'}
          </button>
        </div>
      </section>

      {/* Search + View toggle */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search cafes, libraries, transit, ramps..."
            aria-label="Search accessible places"
            className="w-full pl-10 pr-9 py-3 rounded-2xl bg-[var(--surface)] border border-[var(--border)] text-sm font-medium placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none"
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

        <div
          className="inline-flex p-1 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shrink-0"
          role="group"
          aria-label="Switch between list and map view"
        >
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-pressed={viewMode === 'list'}
            aria-label="List view"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-subtle)] hover:text-[var(--text)]'
            }`}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('map')}
            aria-pressed={viewMode === 'map'}
            aria-label="Map view"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              viewMode === 'map'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-subtle)] hover:text-[var(--text)]'
            }`}
          >
            <MapIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Feature Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5" role="group" aria-label="Filter by accessibility feature">
        <button
          type="button"
          onClick={() => setActiveFeature('all')}
          className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors border cursor-pointer ${
            activeFeature === 'all'
              ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
              : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--accent)]/50'
          }`}
        >
          All Features
        </button>
        {FILTER_FEATURES.map((key) => {
          const active = activeFeature === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveFeature(active ? 'all' : key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors border cursor-pointer ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:border-[var(--accent)]/50'
              }`}
            >
              <FeatureIcon feature={key} className="w-3.5 h-3.5" />
              {FEATURE_META[key].shortLabel}
            </button>
          )
        })}
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between pt-0.5">
        <h2 className="text-sm font-extrabold">
          {filteredPlaces.length} {filteredPlaces.length === 1 ? 'place' : 'places'} found
        </h2>
        {(activeFeature !== 'all' || query) && (
          <button
            type="button"
            onClick={() => {
              setActiveFeature('all')
              setQuery('')
            }}
            className="text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Map or List */}
      {viewMode === 'map' ? (
        <NeighbourhoodMap
          places={filteredPlaces}
          savedIds={savedIds}
          onOpenPlace={onOpenPlace}
          onToggleSave={onToggleSave}
        />
      ) : filteredPlaces.length === 0 ? (
        <div className="app-card rounded-3xl p-8 text-center">
          <Search className="w-9 h-9 text-[var(--text-subtle)] mx-auto mb-2.5" />
          <h3 className="text-base font-extrabold">No matching places</h3>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Try another keyword or log a new spot in the Check-In tab.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredPlaces.map((place) => {
            const saved = savedIds.includes(place.id)
            const tone = scoreTone(place.score)
            return (
              <article
                key={place.id}
                className="app-card rounded-3xl p-4 hover:border-[var(--accent)]/50 transition-all flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${categoryTint(place.category)}`}
                  >
                    <CategoryIcon category={place.category} />
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenPlace(place)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold leading-snug tracking-tight">
                        {place.name}
                      </h3>
                      <span
                        className="text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0"
                        style={{ backgroundColor: tone.bg, color: tone.color }}
                      >
                        {place.score}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                      {place.category} · {place.address} · {place.distanceKm.toFixed(1)} km
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleSave(place.id)}
                    aria-label={saved ? `Remove ${place.name} from saved` : `Save ${place.name}`}
                    className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                      saved
                        ? 'text-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'text-[var(--text-subtle)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <Bookmark className="w-4 h-4" fill={saved ? 'currentColor' : 'none'} />
                  </button>
                </div>

                {/* Feature pills */}
                <div className="flex flex-wrap gap-1.5">
                  {place.features.slice(0, 4).map((f) => (
                    <span
                      key={f}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--surface-muted)] text-[var(--text-muted)]"
                    >
                      <FeatureIcon feature={f} className="w-3 h-3 text-[var(--accent)]" />
                      {FEATURE_META[f].shortLabel}
                    </span>
                  ))}
                  {place.features.length > 4 && (
                    <span className="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-[var(--surface-muted)] text-[var(--text-subtle)]">
                      +{place.features.length - 4} more
                    </span>
                  )}
                </div>

                {place.caution && (
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--warn)] bg-[var(--warn-soft)] px-3 py-2 rounded-xl">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{place.caution}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border)] mt-auto">
                  <span className="text-[11px] font-semibold text-[var(--text-subtle)]">
                    {place.verifications} checks · Updated {place.lastVerified}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenPlace(place)}
                    className="inline-flex items-center gap-1 text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    View details
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
