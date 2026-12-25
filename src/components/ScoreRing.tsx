import { scoreTone } from '../utils/scoring'

interface ScoreRingProps {
  score: number
  size?: number
  strokeWidth?: number
  showLabel?: boolean
  inverted?: boolean
}

export function ScoreRing({
  score,
  size = 64,
  strokeWidth = 6,
  showLabel = false,
  inverted = false,
}: ScoreRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)))
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference
  const tone = scoreTone(clamped)

  const strokeColor = inverted ? '#ffffff' : tone.ring
  const trackColor = inverted ? 'rgba(255,255,255,0.22)' : 'var(--surface-muted)'
  const textColor = inverted ? '#ffffff' : 'var(--text)'

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Accessibility score ${clamped} out of 100`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className="font-extrabold tracking-tight"
          style={{
            color: textColor,
            fontSize: size >= 90 ? '1.6rem' : size >= 64 ? '1.05rem' : '0.82rem',
          }}
        >
          {clamped}
        </span>
        {showLabel && (
          <span
            className="text-[10px] font-semibold uppercase tracking-wider mt-0.5 opacity-80"
            style={{ color: textColor }}
          >
            /100
          </span>
        )}
      </div>
    </div>
  )
}
