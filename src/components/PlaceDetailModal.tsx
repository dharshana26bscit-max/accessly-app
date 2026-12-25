import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  ShieldCheck,
  ThumbsUp,
  X,
} from 'lucide-react'
import { useEffect } from 'react'
import { FEATURE_META } from '../data/seed'
import type { Place } from '../types'
import { scoreTone } from '../utils/scoring'
import { categoryTint } from '../utils/categoryTint'
import { CategoryIcon, FeatureIcon } from './Icons'
import { ScoreRing } from './ScoreRing'

interface PlaceDetailModalProps {
  place: Place | null
  isSaved: boolean
  isVerifiedByMe: boolean
  onClose: () => void
  onToggleSave: (placeId: string) => void
  onVerify: (placeId: string) => void
  onStartAudit: (place: Place) => void
}

export function PlaceDetailModal({
  place,
  isSaved,
  isVerifiedByMe,
  onClose,
  onToggleSave,
  onVerify,
  onStartAudit,
}: PlaceDetailModalProps) {
  useEffect(() => {
    if (!place) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [place, onClose])

  if (!place) return null
  const tone = scoreTone(place.score)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs animate-fade-in p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="place-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-[2rem] sm:rounded-[2rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 pt-4 pb-3 bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${categoryTint(place.category)}`}
            >
              <CategoryIcon category={place.category} className="w-4 h-4" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-subtle)]">
              {place.category} · {place.neighbourhood}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleSave(place.id)}
              aria-label={isSaved ? 'Remove from saved places' : 'Save place'}
              className={`p-2 rounded-full border transition-colors cursor-pointer ${
                isSaved
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close place details"
              className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Header summary */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 id="place-modal-title" className="text-xl font-extrabold tracking-tight leading-snug">
                {place.name}
              </h2>
              <p className="flex items-center gap-1.5 text-sm text-[var(--text-muted)] mt-1">
                <MapPin className="w-4 h-4 shrink-0" />
                {place.address} · {place.distanceKm.toFixed(1)} km away
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold"
                  style={{ backgroundColor: tone.bg, color: tone.color }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {tone.label}
                </span>
                <span className="text-xs font-medium text-[var(--text-subtle)]">
                  Verified {place.lastVerified} · {place.verifications} checks
                </span>
              </div>
            </div>
            <ScoreRing score={place.score} size={74} strokeWidth={7} showLabel />
          </div>

          {/* Caution banner */}
          {place.caution && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)] text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-xs uppercase tracking-wider">Heads-up</div>
                <p className="mt-0.5 text-[var(--text)] font-medium leading-relaxed">{place.caution}</p>
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onStartAudit(place)}
              className="flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" />
              Log Check-In
            </button>
            <button
              type="button"
              onClick={() => onVerify(place.id)}
              disabled={isVerifiedByMe}
              className={`flex items-center justify-center gap-2 py-3 px-4 rounded-2xl border text-sm font-bold transition-colors ${
                isVerifiedByMe
                  ? 'bg-[var(--good-soft)] border-transparent text-[var(--good)] cursor-default'
                  : 'border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer'
              }`}
            >
              {isVerifiedByMe ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Confirmed!
                </>
              ) : (
                <>
                  <ThumbsUp className="w-4 h-4" />
                  Still Accurate
                </>
              )}
            </button>
          </div>

          {/* Accessibility Features */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-subtle)] mb-2.5">
              Verified Features
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {place.features.map((key) => {
                const meta = FEATURE_META[key]
                const detail = place.featureDetails[key]
                return (
                  <div
                    key={key}
                    className="p-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <FeatureIcon feature={key} className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--text)]">{meta.label}</div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
                        {detail ?? meta.description}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Community Notes */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                Recent Community Notes ({place.reviews.length})
              </h3>
            </div>
            <div className="space-y-2.5">
              {place.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">{rev.author}</span>
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: scoreTone(rev.score).bg,
                          color: scoreTone(rev.score).color,
                        }}
                      >
                        {rev.score}/100
                      </span>
                      <span className="text-[11px] text-[var(--text-subtle)]">{rev.date}</span>
                    </div>
                  </div>
                  <p className="text-sm text-[var(--text)] mt-2 leading-relaxed">{rev.note}</p>
                  {rev.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {rev.tags.map((t) => (
                        <span
                          key={t}
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
