import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  MapPin,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  AUDIT_CRITERIA,
  BARRIER_TAGS,
  NEIGHBOURHOODS,
  PLACE_CATEGORIES,
} from '../data/seed'
import type {
  AuditRating,
  AuditRecord,
  FeatureKey,
  Place,
  PlaceCategory,
} from '../types'
import { calculateAuditScore, scoreTone } from '../utils/scoring'
import { categoryTint } from '../utils/categoryTint'
import { CategoryIcon } from './Icons'
import { ScoreRing } from './ScoreRing'

interface AuditViewProps {
  places: Place[]
  initialPlaceId: string | null
  defaultNeighbourhood: string
  onClearInitialPlace: () => void
  onSubmitAudit: (payload: {
    placeId?: string
    newPlace?: {
      name: string
      address: string
      category: PlaceCategory
      neighbourhood: string
    }
    ratings: Partial<Record<FeatureKey, AuditRating>>
    note: string
    barrierTags: string[]
    score: number
  }) => AuditRecord
  onViewProgress: () => void
}

const RATING_OPTIONS: { value: AuditRating; label: string; activeClass: string }[] = [
  {
    value: 'yes',
    label: 'Yes',
    activeClass: 'bg-[var(--good)] text-white border-[var(--good)]',
  },
  {
    value: 'partial',
    label: 'Partial',
    activeClass: 'bg-[var(--warn)] text-white border-[var(--warn)]',
  },
  {
    value: 'no',
    label: 'No',
    activeClass: 'bg-[var(--bad)] text-white border-[var(--bad)]',
  },
  {
    value: 'na',
    label: 'N/A',
    activeClass: 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]',
  },
]

export function AuditView({
  places,
  initialPlaceId,
  defaultNeighbourhood,
  onClearInitialPlace,
  onSubmitAudit,
  onViewProgress,
}: AuditViewProps) {
  const validDefaultArea =
    defaultNeighbourhood === 'All Areas' ? 'Maplewood' : defaultNeighbourhood

  const [step, setStep] = useState<1 | 2 | 3>(initialPlaceId ? 2 : 1)
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(initialPlaceId ?? places[0]?.id ?? '')
  const [isCustomPlace, setIsCustomPlace] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customAddress, setCustomAddress] = useState('')
  const [customCategory, setCustomCategory] = useState<PlaceCategory>('Cafe')
  const [customArea, setCustomArea] = useState(validDefaultArea)

  const [ratings, setRatings] = useState<Partial<Record<FeatureKey, AuditRating>>>({
    stepFree: 'yes',
    wideDoor: 'yes',
    lighting: 'yes',
  })
  const [selectedBarriers, setSelectedBarriers] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [result, setResult] = useState<AuditRecord | null>(null)

  const activePlace = places.find((p) => p.id === selectedPlaceId) ?? null
  const liveScore = useMemo(() => calculateAuditScore(ratings), [ratings])
  const answeredCount = Object.values(ratings).filter(Boolean).length

  const toggleBarrier = (tag: string) => {
    setSelectedBarriers((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    )
  }

  const handleNextFromStep1 = () => {
    if (isCustomPlace) {
      if (!customName.trim() || !customAddress.trim()) {
        setFormError('Please enter both a spot name and street address.')
        return
      }
    } else if (!selectedPlaceId) {
      setFormError('Choose a place to check in.')
      return
    }
    setFormError(null)
    setStep(2)
  }

  const handleCompleteAudit = () => {
    if (answeredCount < 3) {
      setFormError('Please rate at least 3 accessibility items to compute a fair score.')
      return
    }
    setFormError(null)
    const record = onSubmitAudit({
      placeId: isCustomPlace ? undefined : selectedPlaceId,
      newPlace: isCustomPlace
        ? {
            name: customName.trim(),
            address: customAddress.trim(),
            category: customCategory,
            neighbourhood: customArea,
          }
        : undefined,
      ratings,
      note: note.trim(),
      barrierTags: selectedBarriers,
      score: liveScore,
    })
    setResult(record)
    setStep(3)
    onClearInitialPlace()
  }

  const handleReset = () => {
    setResult(null)
    setStep(1)
    setIsCustomPlace(false)
    setCustomName('')
    setCustomAddress('')
    setRatings({ stepFree: 'yes', wideDoor: 'yes', lighting: 'yes' })
    setSelectedBarriers([])
    setNote('')
    setFormError(null)
  }

  const stepLabels = ['Select Spot', 'Checklist', 'Results']

  return (
    <div className="space-y-5 safe-pt pb-6 animate-fade-in">
      {/* Header */}
      <header className="pt-1">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent)] mb-1">
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          Neighbourhood Check-In
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
          Rate local accessibility
        </h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Takes about 90 seconds. Your feedback immediately updates community scores.
        </p>
      </header>

      {/* Progress Stepper */}
      <ol className="flex items-center gap-2" aria-label="Check-in steps">
        {stepLabels.map((label, idx) => {
          const num = (idx + 1) as 1 | 2 | 3
          const done = step > num || step === 3
          const active = step === num
          return (
            <li key={label} className="flex-1">
              <div
                className={`h-2 rounded-full transition-colors ${
                  done || active ? 'bg-[var(--accent)]' : 'bg-[var(--border)]'
                }`}
              />
              <div
                className={`text-[11px] font-bold mt-1.5 flex items-center gap-1 ${
                  active || done ? 'text-[var(--accent)]' : 'text-[var(--text-subtle)]'
                }`}
              >
                {done && step !== num ? <Check className="w-3 h-3" /> : null}
                <span>
                  {num}. {label}
                </span>
              </div>
            </li>
          )
        })}
      </ol>

      {formError && (
        <div
          role="alert"
          className="flex items-center gap-2 p-3.5 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] text-sm font-semibold"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* STEP 1: Choose or add a spot */}
      {step === 1 && (
        <section className="space-y-4 animate-slide-up">
          <div className="flex items-center gap-2 p-1 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                setIsCustomPlace(false)
                setFormError(null)
              }}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                !isCustomPlace
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              Existing Place
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCustomPlace(true)
                setFormError(null)
              }}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isCustomPlace
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Add New Spot
            </button>
          </div>

          {!isCustomPlace ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {places.map((p) => {
                const selected = selectedPlaceId === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlaceId(p.id)}
                    aria-pressed={selected}
                    className={`p-3.5 rounded-2xl text-left border transition-all flex items-center gap-3 cursor-pointer ${
                      selected
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${categoryTint(p.category)}`}
                    >
                      <CategoryIcon category={p.category} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold truncate">{p.name}</div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {p.neighbourhood} · Score {p.score}
                      </div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border-2 shrink-0 ${
                        selected
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-strong)]'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3" strokeWidth={3} />}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="app-card rounded-3xl p-5 space-y-4">
              <div>
                <label htmlFor="custom-place-name" className="block text-xs font-bold mb-1.5">
                  Place name
                </label>
                <input
                  id="custom-place-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g., Cornerstone Bakery"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="custom-place-addr" className="block text-xs font-bold mb-1.5">
                  Street address
                </label>
                <input
                  id="custom-place-addr"
                  type="text"
                  value={customAddress}
                  onChange={(e) => setCustomAddress(e.target.value)}
                  placeholder="e.g., 74 Willow Lane"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="custom-cat" className="block text-xs font-bold mb-1.5">
                    Category
                  </label>
                  <select
                    id="custom-cat"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as PlaceCategory)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                  >
                    {PLACE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="custom-area" className="block text-xs font-bold mb-1.5">
                    Neighbourhood
                  </label>
                  <select
                    id="custom-area"
                    value={customArea}
                    onChange={(e) => setCustomArea(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                  >
                    {NEIGHBOURHOODS.filter((n) => n !== 'All Areas').map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleNextFromStep1}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
          >
            Continue to Checklist
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* STEP 2: Interactive Accessibility Checklist */}
      {step === 2 && (
        <section className="space-y-4 animate-slide-up">
          {/* Sticky live preview bar */}
          <div className="app-card rounded-3xl p-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                Checking in
              </div>
              <h2 className="text-base font-extrabold truncate">
                {isCustomPlace ? customName : activePlace?.name}
              </h2>
              <p className="text-xs text-[var(--text-muted)] flex items-center gap-1 mt-0.5 truncate">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                {isCustomPlace ? `${customAddress}, ${customArea}` : activePlace?.address}
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="text-right hidden sm:block">
                <div className="text-xs font-extrabold">{scoreTone(liveScore).label}</div>
                <div className="text-[11px] text-[var(--text-subtle)]">
                  {answeredCount}/{AUDIT_CRITERIA.length} rated
                </div>
              </div>
              <ScoreRing score={liveScore} size={58} strokeWidth={6} />
            </div>
          </div>

          {/* Criteria cards */}
          <div className="space-y-3">
            {AUDIT_CRITERIA.map((item) => {
              const current = ratings[item.key]
              return (
                <div key={item.key} className="app-card rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold">{item.label}</h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        {item.prompt}
                      </p>
                    </div>
                  </div>
                  <div
                    className="grid grid-cols-4 gap-2 mt-3"
                    role="group"
                    aria-label={item.label}
                  >
                    {RATING_OPTIONS.map((opt) => {
                      const active = current === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setRatings((prev) => ({
                              ...prev,
                              [item.key]: opt.value,
                            }))
                          }
                          aria-pressed={active}
                          className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            active
                              ? opt.activeClass
                              : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)]/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Optional barrier tags */}
          <div className="app-card rounded-2xl p-4 space-y-2.5">
            <h3 className="text-sm font-extrabold">Notice any barriers? (optional)</h3>
            <div className="flex flex-wrap gap-1.5">
              {BARRIER_TAGS.map((tag) => {
                const active = selectedBarriers.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleBarrier(tag)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/40'
                        : 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]'
                    }`}
                  >
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Note */}
          <div className="app-card rounded-2xl p-4">
            <label htmlFor="audit-note" className="block text-sm font-extrabold mb-1.5">
              Helpful tip for neighbours (optional)
            </label>
            <textarea
              id="audit-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Best step-free route is through the garden patio gate."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium placeholder:text-[var(--text-subtle)] focus:border-[var(--accent)] focus:outline-none resize-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm font-bold text-[var(--text)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              onClick={handleCompleteAudit}
              className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Save Check-In ({liveScore}/100)
            </button>
          </div>
        </section>
      )}

      {/* STEP 3: Result & Impact Summary */}
      {step === 3 && result && (
        <section className="app-card rounded-[2rem] p-6 text-center space-y-5 animate-pop-in">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--good-soft)] text-[var(--good)] text-xs font-extrabold">
            <Award className="w-3.5 h-3.5" />
            +{result.pointsEarned} Impact Points Saved
          </div>

          <div className="flex justify-center">
            <ScoreRing score={result.score} size={118} strokeWidth={10} showLabel />
          </div>

          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Thank you for checking in!
            </h2>
            <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-md mx-auto leading-relaxed">
              Your review of <strong>{result.placeName}</strong> is now saved locally and posted to the community feed as{' '}
              <strong>{scoreTone(result.score).label}</strong>.
            </p>
          </div>

          {result.barrierTags.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1.5">
              {result.barrierTags.map((tag) => (
                <span
                  key={tag}
                  className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--bad-soft)] text-[var(--bad)]"
                >
                  Flagged: {tag}
                </span>
              ))}
            </div>
          )}

          {result.note && (
            <blockquote className="p-4 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm text-[var(--text)] italic text-left">
              &ldquo;{result.note}&rdquo;
            </blockquote>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={onViewProgress}
              className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              <Award className="w-4 h-4" />
              View Saved Progress
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-muted)] text-sm font-bold text-[var(--text)] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Check Another Spot
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
