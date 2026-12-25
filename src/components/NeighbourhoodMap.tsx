import { Bookmark, ChevronRight, MapPin } from 'lucide-react'
import { useState } from 'react'
import type { Place } from '../types'
import { scoreTone } from '../utils/scoring'
import { categoryTint } from '../utils/categoryTint'
import { CategoryIcon } from './Icons'

interface NeighbourhoodMapProps {
  places: Place[]
  savedIds: string[]
  onOpenPlace: (place: Place) => void
  onToggleSave: (placeId: string) => void
}

export function NeighbourhoodMap({
  places,
  savedIds,
  onOpenPlace,
  onToggleSave,
}: NeighbourhoodMapProps) {
  const [selectedId, setSelectedId] = useState<string | null>(places[0]?.id ?? null)
  const selected = places.find((p) => p.id === selectedId) ?? places[0] ?? null

  return (
    <div className="app-card rounded-3xl overflow-hidden animate-fade-in">
      <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] bg-[var(--map-bg)] select-none overflow-hidden">
        {/* Stylized offline neighbourhood street map */}
        <svg
          viewBox="0 0 1000 620"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          {/* Parkland */}
          <path
            d="M 620 40 C 720 20, 880 55, 920 155 C 940 215, 865 250, 770 230 C 660 208, 600 130, 620 40 Z"
            fill="var(--map-park)"
            opacity="0.92"
          />
          <rect x="85" y="340" width="160" height="110" rx="28" fill="var(--map-park)" opacity="0.65" />

          {/* Creek */}
          <path
            d="M -20 510 C 190 480, 320 560, 520 500 C 690 450, 810 530, 1020 470 L 1020 540 C 820 595, 690 515, 520 565 C 320 625, 190 545, -20 575 Z"
            fill="var(--map-water)"
            opacity="0.9"
          />

          {/* Subtle city blocks */}
          <g fill="var(--surface)" opacity="0.45">
            <rect x="65" y="75" width="145" height="90" rx="14" />
            <rect x="255" y="80" width="180" height="82" rx="14" />
            <rect x="470" y="90" width="110" height="100" rx="14" />
            <rect x="110" y="210" width="165" height="90" rx="14" />
            <rect x="330" y="210" width="190" height="105" rx="14" />
            <rect x="570" y="255" width="165" height="95" rx="14" />
            <rect x="780" y="275" width="160" height="110" rx="14" />
            <rect x="320" y="365" width="215" height="85" rx="14" />
            <rect x="590" y="385" width="175" height="70" rx="14" />
          </g>

          {/* Roads */}
          <g stroke="var(--map-road)" strokeLinecap="round" fill="none">
            <path d="M 0 185 L 1000 185" strokeWidth="22" />
            <path d="M 0 335 L 1000 325" strokeWidth="18" />
            <path d="M 0 470 L 1000 445" strokeWidth="16" />
            <path d="M 295 0 L 285 620" strokeWidth="20" />
            <path d="M 550 0 L 560 620" strokeWidth="18" />
            <path d="M 760 0 L 750 620" strokeWidth="14" />
            <path d="M 105 0 L 95 620" strokeWidth="12" opacity="0.85" />
          </g>

          {/* Accessible route highlight */}
          <path
            d="M 280 200 L 555 200 L 560 275 L 740 135"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="5"
            strokeDasharray="10 10"
            strokeLinecap="round"
            opacity="0.55"
          />

          {/* Street labels */}
          <g
            fill="var(--text-subtle)"
            fontSize="15"
            fontWeight="700"
            opacity="0.72"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            <text x="320" y="176">CEDAR AVENUE</text>
            <text x="580" y="317">ELM STREET</text>
            <text x="150" y="460">HARBOR WAY</text>
            <text x="720" y="128" fill="var(--good)">Greenway Park</text>
          </g>
        </svg>

        {/* Legend pill */}
        <div className="absolute top-3 left-3 flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[var(--surface)]/92 backdrop-blur-md border border-[var(--border)] text-[11px] font-semibold shadow-sm">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#15803d]" /> 85+
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#d97706]" /> 65–84
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#dc2626]" /> &lt;65
          </span>
        </div>

        {/* Interactive Pins */}
        {places.map((place) => {
          const active = selected?.id === place.id
          const tone = scoreTone(place.score)
          return (
            <button
              key={place.id}
              type="button"
              onClick={() => setSelectedId(place.id)}
              aria-label={`${place.name}, accessibility score ${place.score}`}
              aria-pressed={active}
              style={{
                left: `${place.mapX}%`,
                top: `${place.mapY}%`,
                backgroundColor: tone.ring,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full text-white font-extrabold shadow-md border-2 border-white transition-transform cursor-pointer ${
                active
                  ? 'w-11 h-11 text-xs scale-110 z-20 ring-4 ring-[var(--accent)]/35'
                  : 'w-9 h-9 text-[11px] hover:scale-105 z-10'
              }`}
            >
              {place.score}
            </button>
          )
        })}

        {places.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[var(--bg)]/60 backdrop-blur-sm">
            <MapPin className="w-8 h-8 text-[var(--text-subtle)] mb-2" />
            <p className="text-sm font-bold">No spots match those filters</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Try clearing a feature tag or switching neighbourhoods.
            </p>
          </div>
        )}
      </div>

      {/* Selected pin preview */}
      {selected && (
        <div className="p-4 flex items-center gap-3.5 bg-[var(--surface)] border-t border-[var(--border)]">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${categoryTint(selected.category)}`}
          >
            <CategoryIcon category={selected.category} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold truncate">{selected.name}</h3>
              <span
                className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0"
                style={{
                  backgroundColor: scoreTone(selected.score).bg,
                  color: scoreTone(selected.score).color,
                }}
              >
                {selected.score}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
              {selected.address} · {selected.distanceKm.toFixed(1)} km · {selected.verifications} checks
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToggleSave(selected.id)}
            aria-label={savedIds.includes(selected.id) ? 'Remove bookmark' : 'Save place'}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              savedIds.includes(selected.id)
                ? 'bg-[var(--accent-soft)] border-[var(--accent)]/30 text-[var(--accent)]'
                : 'border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Bookmark
              className="w-4 h-4"
              fill={savedIds.includes(selected.id) ? 'currentColor' : 'none'}
            />
          </button>
          <button
            type="button"
            onClick={() => onOpenPlace(selected)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-bold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer shrink-0"
          >
            Details
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
