import {
  Accessibility,
  AlertTriangle,
  AlignJustify,
  ArrowRight,
  Award,
  Ban,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Construction,
  Contrast,
  MapPin,
  MessagesSquare,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Type,
  ZapOff,
} from 'lucide-react'
import { useMemo } from 'react'
import { FEATURE_META, NEIGHBOURHOODS } from '../data/seed'
import type {
  AccessibilitySettings,
  AppState,
  AuthSession,
  FeatureKey,
  IssueSubtype,
  Place,
} from '../types'
import { categoryTint } from '../utils/categoryTint'
import { computePoints, getContributorLevel, scoreTone } from '../utils/scoring'
import { CategoryIcon, FeatureIcon } from './Icons'
import { ScoreRing } from './ScoreRing'

interface HomeViewProps {
  state: AppState
  session: AuthSession | null
  onSelectNeighbourhood: (n: string) => void
  onUpdateSettings: (patch: Partial<AccessibilitySettings>) => void
  onOpenExploreWithFeature: (feature: FeatureKey | 'all') => void
  onOpenPlace: (place: Place) => void
  onToggleSave: (placeId: string) => void
  onStartAudit: () => void
  onOpenCommunity: (layout?: 'list' | 'map') => void
  onOpenDiscussions: () => void
  onOpenFeedback: (type?: 'feedback' | 'complaint') => void
  onOpenProgress: () => void
  onOpenReport: (subtype?: IssueSubtype) => void
}

const COVERAGE_FEATURES: FeatureKey[] = [
  'stepFree',
  'wideDoor',
  'restroom',
  'sensory',
  'brailleAudio',
  'transit',
]

const WEEKLY_BASE = [
  { day: 'Mon', count: 5 },
  { day: 'Tue', count: 8 },
  { day: 'Wed', count: 6 },
  { day: 'Thu', count: 11 },
  { day: 'Fri', count: 9 },
  { day: 'Sat', count: 14 },
  { day: 'Sun', count: 7 },
]

export function HomeView({
  state,
  session,
  onSelectNeighbourhood,
  onUpdateSettings,
  onOpenExploreWithFeature,
  onOpenPlace,
  onToggleSave,
  onStartAudit,
  onOpenCommunity,
  onOpenDiscussions,
  onOpenFeedback,
  onOpenProgress,
  onOpenReport,
}: HomeViewProps) {
  const areaPlaces = useMemo(() => {
    if (state.neighbourhood === 'All Areas') return state.places
    return state.places.filter((p) => p.neighbourhood === state.neighbourhood)
  }, [state.places, state.neighbourhood])

  const avgScore = useMemo(() => {
    if (areaPlaces.length === 0) return 0
    return Math.round(areaPlaces.reduce((s, p) => s + p.score, 0) / areaPlaces.length)
  }, [areaPlaces])

  const stepFreeCount = useMemo(
    () => areaPlaces.filter((p) => p.features.includes('stepFree')).length,
    [areaPlaces],
  )

  const openAlerts = useMemo(
    () => state.updates.filter((u) => u.type === 'barrier' && !u.resolved),
    [state.updates],
  )

  const topPlaces = useMemo(
    () => [...areaPlaces].sort((a, b) => b.score - a.score).slice(0, 3),
    [areaPlaces],
  )

  const recentUpdates = useMemo(() => state.updates.slice(0, 3), [state.updates])

  const coverage = useMemo(() => {
    return COVERAGE_FEATURES.map((key) => {
      const count = areaPlaces.filter((p) => p.features.includes(key)).length
      const pct = areaPlaces.length > 0 ? Math.round((count / areaPlaces.length) * 100) : 0
      return { key, count, total: areaPlaces.length, pct }
    })
  }, [areaPlaces])

  const myTodayAudits = useMemo(
    () => state.audits.filter((a) => a.completedAt === 'Just now').length,
    [state.audits],
  )

  const weeklyActivity = useMemo(() => {
    return WEEKLY_BASE.map((d, idx) =>
      idx === WEEKLY_BASE.length - 1 ? { ...d, count: d.count + myTodayAudits } : d,
    )
  }, [myTodayAudits])

  const maxWeekly = Math.max(...weeklyActivity.map((d) => d.count), 1)
  const weeklyTotal = weeklyActivity.reduce((s, d) => s + d.count, 0)

  const points = computePoints(state)
  const level = getContributorLevel(points)

  return (
    <div className="space-y-6 sm:space-y-7 pb-6 animate-fade-in">
      {/* HERO SECTION */}
      <section
        aria-label="Welcome to Accessly"
        className="relative overflow-hidden rounded-[2rem] p-6 sm:p-8 lg:p-10 text-white shadow-[var(--shadow-card)]"
        style={{
          background:
            'linear-gradient(132deg, #093f3b 0%, #0f6e66 48%, #1a9387 100%)',
        }}
      >
        {/* Decorative ambient geometry */}
        <div
          className="absolute -right-20 -top-24 w-80 h-80 rounded-full border border-white/15 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute -right-6 -top-10 w-56 h-56 rounded-full bg-[#7de2d1]/15 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute left-1/3 -bottom-24 w-64 h-64 rounded-full bg-[#062f2c]/45 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-center">
          {/* Hero Copy */}
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/14 backdrop-blur-sm border border-white/15 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-[#7de2d1]" aria-hidden="true" />
              <span>
                {session
                  ? `Member Dashboard · ${session.role}`
                  : 'Local Community Accessibility Hub'}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[2.7rem] font-extrabold tracking-tight leading-[1.12]">
              {session
                ? `Welcome back, ${session.name.split(' ')[0]}.`
                : 'Make every block easier to navigate together.'}
            </h1>

            <p className="text-sm sm:text-base text-white/85 max-w-xl leading-relaxed">
              Discover verified step-free routes, sensory-friendly spaces, and live barrier alerts shared by your neighbours in{' '}
              <strong className="text-white">
                {state.neighbourhood === 'All Areas' ? 'every area' : state.neighbourhood}
              </strong>
              .
            </p>

            {/* Neighbourhood pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5" role="group" aria-label="Select neighbourhood">
              {NEIGHBOURHOODS.map((n) => {
                const active = state.neighbourhood === n
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onSelectNeighbourhood(n)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-[#093f3b] shadow-sm'
                        : 'bg-white/12 text-white/90 hover:bg-white/22'
                    }`}
                  >
                    <MapPin className="w-3 h-3" aria-hidden="true" />
                    {n}
                  </button>
                )
              })}
            </div>

            {/* Hero Actions */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={onStartAudit}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-[#0b5650] text-sm font-extrabold hover:bg-[#e7f5f3] transition-colors shadow-sm cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" />
                Start Quick Check-In
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenExploreWithFeature('all')}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/14 hover:bg-white/24 border border-white/20 text-white text-sm font-bold backdrop-blur-sm transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                Explore Places
              </button>
            </div>
          </div>

          {/* Hero Live Snapshot Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl p-5 sm:p-6 bg-white/12 backdrop-blur-md border border-white/20 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                    Live Area Score
                  </div>
                  <div className="text-base font-extrabold mt-0.5">
                    {state.neighbourhood === 'All Areas' ? 'Citywide Index' : state.neighbourhood}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#7de2d1]/20 text-[#b7f7ea] text-[11px] font-bold">
                  <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  +4.2% mo
                </span>
              </div>

              <div className="flex items-center gap-5">
                <ScoreRing score={avgScore} size={96} strokeWidth={8} showLabel inverted />
                <div className="space-y-2 text-xs font-semibold text-white/90">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#7de2d1] shrink-0" />
                    <span>
                      {stepFreeCount} of {areaPlaces.length} places step-free
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#7de2d1] shrink-0" />
                    <span>
                      {areaPlaces.reduce((s, p) => s + p.verifications, 0)} verified check-ins
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#fde68a] shrink-0" />
                    <span>{openAlerts.length} active alerts nearby</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DASHBOARD KPI GRID */}
      <section aria-label="Accessibility dashboard metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Avg Access Score"
          value={`${avgScore}/100`}
          hint={scoreTone(avgScore).label}
          accent="var(--good)"
          accentBg="var(--good-soft)"
          icon={<ShieldCheck className="w-4 h-4" />}
          onClick={() => onOpenExploreWithFeature('all')}
        />
        <KpiCard
          label="Step-Free Spots"
          value={`${stepFreeCount}/${areaPlaces.length}`}
          hint={`${areaPlaces.length ? Math.round((stepFreeCount / areaPlaces.length) * 100) : 0}% coverage`}
          accent="var(--accent)"
          accentBg="var(--accent-soft)"
          icon={<Accessibility className="w-4 h-4" />}
          onClick={() => onOpenExploreWithFeature('stepFree')}
        />
        <KpiCard
          label="Active Alerts"
          value={String(openAlerts.length)}
          hint={openAlerts.length === 1 ? 'Needs review' : 'Open barriers'}
          accent="var(--bad)"
          accentBg="var(--bad-soft)"
          icon={<AlertTriangle className="w-4 h-4" />}
          onClick={() => onOpenCommunity('map')}
        />
        <KpiCard
          label="Your Impact"
          value={`${points} pts`}
          hint={`Lv.${level.level} ${level.title.split(' ')[0]}`}
          accent="var(--info)"
          accentBg="var(--info-soft)"
          icon={<Award className="w-4 h-4" />}
          onClick={onOpenProgress}
        />
      </section>

      {/* ANALYTICS DASHBOARD: COVERAGE + WEEKLY ACTIVITY */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Feature Coverage Breakdown */}
        <div className="lg:col-span-7 app-card rounded-[1.75rem] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Accessibility coverage
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Tap any category to explore matching places nearby.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenExploreWithFeature('all')}
              className="text-xs font-bold text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
            >
              View all
            </button>
          </div>

          <div className="space-y-3">
            {coverage.map((item) => {
              const meta = FEATURE_META[item.key]
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onOpenExploreWithFeature(item.key)}
                  className="w-full text-left group cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold group-hover:text-[var(--accent)] transition-colors">
                      <span className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                        <FeatureIcon feature={item.key} className="w-3.5 h-3.5" />
                      </span>
                      {meta.label}
                    </span>
                    <span className="text-xs font-extrabold text-[var(--text-muted)]">
                      {item.pct}%
                      <span className="font-medium text-[var(--text-subtle)] ml-1">
                        ({item.count}/{item.total})
                      </span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.max(item.pct, item.pct > 0 ? 6 : 0)}%`,
                        backgroundColor:
                          item.pct >= 75
                            ? 'var(--good)'
                            : item.pct >= 45
                              ? 'var(--accent)'
                              : 'var(--warn)',
                      }}
                    />
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Weekly Check-Ins Chart */}
        <div className="lg:col-span-5 app-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Weekly check-ins
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Community updates over the last 7 days
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-extrabold shrink-0">
              {weeklyTotal} total
            </span>
          </div>

          <div
            className="grid grid-cols-7 gap-2 items-end h-44 pt-4 px-1"
            role="img"
            aria-label={`Weekly community check-ins chart totaling ${weeklyTotal} updates`}
          >
            {weeklyActivity.map((entry, idx) => {
              const heightPct = Math.round((entry.count / maxWeekly) * 100)
              const isToday = idx === weeklyActivity.length - 1
              return (
                <div key={entry.day} className="flex flex-col items-center gap-2 h-full justify-end">
                  <span className="text-[11px] font-bold text-[var(--text-subtle)]">
                    {entry.count}
                  </span>
                  <div className="w-full max-w-[34px] h-full max-h-[120px] rounded-xl bg-[var(--surface-muted)] flex items-end overflow-hidden">
                    <div
                      className="w-full rounded-xl transition-all duration-500"
                      style={{
                        height: `${Math.max(12, heightPct)}%`,
                        backgroundColor: isToday ? 'var(--accent)' : 'var(--accent)',
                        opacity: isToday ? 1 : 0.42,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[11px] font-bold ${
                      isToday ? 'text-[var(--accent)]' : 'text-[var(--text-subtle)]'
                    }`}
                  >
                    {entry.day}
                  </span>
                </div>
              )
            })}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[var(--border)]">
            <span className="text-xs font-semibold text-[var(--text-muted)]">
              {myTodayAudits > 0
                ? `Includes ${myTodayAudits} check-in you added today`
                : 'Add a check-in to grow today’s bar'}
            </span>
            <button
              type="button"
              onClick={onStartAudit}
              className="text-xs font-extrabold text-[var(--accent)] hover:underline whitespace-nowrap cursor-pointer"
            >
              + Check in
            </button>
          </div>
        </div>
      </section>

      {/* QUICK HAZARD REPORT LAUNCHER */}
      <section aria-label="Report pathway or accessibility hazard" className="app-card rounded-[1.75rem] p-5 sm:p-6 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
              Spot a hazard on your route?
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Submit a tracked report with optional GPS pin and photo evidence.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenCommunity('map')}
              className="text-xs font-extrabold text-[var(--accent)] hover:underline cursor-pointer"
            >
              Open issue map
            </button>
            <button
              type="button"
              onClick={() => onOpenCommunity('list')}
              className="text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              View list
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => onOpenReport('damaged_footpath')}
            className="p-4 rounded-2xl bg-[var(--warn-soft)]/70 border border-[var(--warn)]/20 hover:border-[var(--warn)]/50 text-left transition-all flex items-center gap-3 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0">
              <Construction className="w-5 h-5" />
            </span>
            <div>
              <div className="text-sm font-extrabold">Damaged Footpath</div>
              <div className="text-[11px] text-[var(--text-muted)]">Cracks, slabs, potholes</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenReport('blocked_pathway')}
            className="p-4 rounded-2xl bg-[var(--bad-soft)]/70 border border-[var(--bad)]/20 hover:border-[var(--bad)]/50 text-left transition-all flex items-center gap-3 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center shrink-0">
              <Ban className="w-5 h-5" />
            </span>
            <div>
              <div className="text-sm font-extrabold">Blocked Pathway</div>
              <div className="text-[11px] text-[var(--text-muted)]">Cars, debris, works</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenReport('accessibility_problem')}
            className="p-4 rounded-2xl bg-[var(--info-soft)]/70 border border-[var(--info)]/20 hover:border-[var(--info)]/50 text-left transition-all flex items-center gap-3 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--info-soft)] text-[var(--info)] flex items-center justify-center shrink-0">
              <Accessibility className="w-5 h-5" />
            </span>
            <div>
              <div className="text-sm font-extrabold">Access Problem</div>
              <div className="text-[11px] text-[var(--text-muted)]">Ramps, lifts, doors</div>
            </div>
          </button>
        </div>
      </section>

      {/* BUILT-IN ACCESSIBILITY FEATURES */}
      <section aria-label="Built-in accessibility features" className="app-card rounded-[1.75rem] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Accessibility className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                Accessibility features
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Personalize reading comfort instantly — changes apply across every screen.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <A11yTile
            icon={state.settings.theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            title="Dark Mode"
            description="Low-glare screen"
            active={state.settings.theme === 'dark'}
            onClick={() =>
              onUpdateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })
            }
          />
          <A11yTile
            icon={<Type className="w-4 h-4" />}
            title="Larger Text"
            description="112% text scale"
            active={state.settings.largeText}
            onClick={() => onUpdateSettings({ largeText: !state.settings.largeText })}
          />
          <A11yTile
            icon={<Contrast className="w-4 h-4" />}
            title="High Contrast"
            description="Crisper ink & lines"
            active={state.settings.highContrast}
            onClick={() => onUpdateSettings({ highContrast: !state.settings.highContrast })}
          />
          <A11yTile
            icon={<AlignJustify className="w-4 h-4" />}
            title="Reading Spacing"
            description="Airier line height"
            active={Boolean(state.settings.comfortableSpacing)}
            onClick={() =>
              onUpdateSettings({ comfortableSpacing: !state.settings.comfortableSpacing })
            }
          />
          <A11yTile
            icon={<ZapOff className="w-4 h-4" />}
            title="Reduce Motion"
            description="Calm transitions"
            active={state.settings.reducedMotion}
            onClick={() => onUpdateSettings({ reducedMotion: !state.settings.reducedMotion })}
          />
        </div>
      </section>

      {/* BOTTOM SPLIT: FEATURED PLACES + COMMUNITY PULSE */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Top Accessible Spots */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
              Top accessible spots
            </h2>
            <button
              type="button"
              onClick={() => onOpenExploreWithFeature('all')}
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
            >
              See all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5">
            {topPlaces.map((place) => {
              const saved = state.savedPlaceIds.includes(place.id)
              const tone = scoreTone(place.score)
              return (
                <article
                  key={place.id}
                  className="app-card rounded-2xl p-4 flex items-center gap-3 hover:border-[var(--accent)]/45 transition-colors"
                >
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
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm sm:text-base font-extrabold truncate">{place.name}</h3>
                      <span
                        className="text-[11px] font-extrabold px-2 py-0.5 rounded-full shrink-0"
                        style={{ backgroundColor: tone.bg, color: tone.color }}
                      >
                        {place.score}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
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
                </article>
              )
            })}
          </div>
        </div>

        {/* Recent Community Activity */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
              Recent activity
            </h2>
        <button
          type="button"
          onClick={() => onOpenCommunity('list')}
          className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
        >
          Open feed
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
          </div>

          <div className="app-card rounded-[1.5rem] divide-y divide-[var(--border)] overflow-hidden">
            {recentUpdates.map((item) => {
              const isBarrier = item.type === 'barrier' && !item.resolved
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenCommunity('list')}
                  className="w-full p-4 flex items-start gap-3 text-left hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer"
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      isBarrier
                        ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                        : item.type === 'verified' || item.resolved
                          ? 'bg-[var(--good-soft)] text-[var(--good)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    }`}
                  >
                    {isBarrier ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : item.type === 'verified' || item.resolved ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <ClipboardCheck className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold leading-snug line-clamp-1">{item.title}</div>
                    <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                      {item.location} · {item.createdAt}
                    </div>
                  </div>
                </button>
              )
            })}

            <div className="p-3.5 bg-[var(--surface-muted)]/60 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onOpenFeedback('feedback')}
                className="w-full py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-extrabold text-[var(--accent)] hover:border-[var(--accent)]/45 transition-colors cursor-pointer"
              >
                Share Feedback
              </button>
              <button
                type="button"
                onClick={() => onOpenFeedback('complaint')}
                className="w-full py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-extrabold text-[var(--bad)] hover:border-[var(--bad)]/40 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                File Complaint
              </button>
            </div>
            <button type="button" onClick={() => onOpenReport('damaged_footpath')} className="sr-only">
              Quick report barrier
            </button>
          </div>
        </div>
      </section>

      {/* COMMUNITY DISCUSSIONS CALLOUT */}
      <section aria-label="Community discussions" className="app-card rounded-[1.75rem] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--accent)]/30">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <MessagesSquare className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
              Community Discussion
            </div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight leading-snug mt-0.5">
              Share accessibility suggestions & local tips
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              Join neighbours discussing crosswalk upgrades, quiet hours, ramp ideas, and more.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenDiscussions}
          className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs sm:text-sm font-extrabold hover:bg-[var(--accent-hover)] transition-colors shrink-0 cursor-pointer"
        >
          Join Discussions
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  )
}

function KpiCard({
  label,
  value,
  hint,
  icon,
  accent,
  accentBg,
  onClick,
}: {
  label: string
  value: string
  hint: string
  icon: React.ReactNode
  accent: string
  accentBg: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="app-card rounded-3xl p-4 sm:p-5 text-left hover:border-[var(--accent)]/50 transition-all cursor-pointer group"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <span
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: accentBg, color: accent }}
        >
          {icon}
        </span>
        <ArrowRight className="w-3.5 h-3.5 text-[var(--text-subtle)] opacity-0 group-hover:opacity-100 transition-opacity" />
      </div>
      <div className="text-xl sm:text-2xl font-extrabold tracking-tight leading-none">{value}</div>
      <div className="text-xs font-bold text-[var(--text-muted)] mt-1.5">{label}</div>
      <div className="text-[11px] font-semibold mt-0.5 truncate" style={{ color: accent }}>
        {hint}
      </div>
    </button>
  )
}

function A11yTile({
  icon,
  title,
  description,
  active,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  description: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      onClick={onClick}
      className={`p-3.5 rounded-2xl border text-left transition-all flex flex-col gap-2.5 cursor-pointer ${
        active
          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/55 ring-1 ring-[var(--accent)]/30'
          : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span
          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
            active
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'bg-[var(--surface)] text-[var(--text-muted)]'
          }`}
        >
          {icon}
        </span>
        <span
          className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
            active
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'bg-[var(--surface)] text-[var(--text-subtle)]'
          }`}
        >
          {active ? 'On' : 'Off'}
        </span>
      </div>
      <div>
        <div className="text-xs sm:text-sm font-extrabold leading-tight">{title}</div>
        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{description}</div>
      </div>
    </button>
  )
}
