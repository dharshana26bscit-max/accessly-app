import { AlertTriangle, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type { Severity } from '../types'

interface ReportBarrierModalProps {
  open: boolean
  defaultNeighbourhood: string
  onClose: () => void
  onSubmit: (payload: {
    title: string
    location: string
    neighbourhood: string
    description: string
    severity: Severity
  }) => void
}

export function ReportBarrierModal({
  open,
  defaultNeighbourhood,
  onClose,
  onSubmit,
}: ReportBarrierModalProps) {
  const validArea = defaultNeighbourhood === 'All Areas' ? 'Maplewood' : defaultNeighbourhood
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [neighbourhood, setNeighbourhood] = useState(validArea)
  const [severity, setSeverity] = useState<Severity>('medium')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !location.trim()) {
      setError('Add a short summary and location so neighbours know where to look.')
      return
    }
    onSubmit({
      title: title.trim(),
      location: location.trim(),
      neighbourhood,
      description:
        description.trim() || 'Community member reported an accessibility barrier at this location.',
      severity,
    })
    setTitle('')
    setLocation('')
    setDescription('')
    setSeverity('medium')
    setError(null)
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-[2rem] sm:rounded-[2rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] p-5 animate-slide-up max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h2 id="report-modal-title" className="text-base font-extrabold">
                Report a Barrier
              </h2>
              <p className="text-xs text-[var(--text-muted)]">Alerts neighbours immediately (+25 pts)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report form"
            className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {error && (
            <p className="text-xs font-bold text-[var(--bad)] bg-[var(--bad-soft)] p-3 rounded-xl">
              {error}
            </p>
          )}

          <div>
            <label htmlFor="barrier-title" className="block text-xs font-bold mb-1.5">
              What happened?
            </label>
            <input
              id="barrier-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Blocked curb ramp near crosswalk"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="barrier-loc" className="block text-xs font-bold mb-1.5">
                Location
              </label>
              <input
                id="barrier-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Elm St & 4th"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="barrier-area" className="block text-xs font-bold mb-1.5">
                Area
              </label>
              <select
                id="barrier-area"
                value={neighbourhood}
                onChange={(e) => setNeighbourhood(e.target.value)}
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

          <div>
            <span className="block text-xs font-bold mb-1.5">Impact level</span>
            <div className="grid grid-cols-3 gap-2">
              {(['low', 'medium', 'high'] as Severity[]).map((lvl) => {
                const active = severity === lvl
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSeverity(lvl)}
                    aria-pressed={active}
                    className={`py-2 rounded-xl text-xs font-bold capitalize border transition-colors cursor-pointer ${
                      active
                        ? lvl === 'high'
                          ? 'bg-[var(--bad)] text-white border-[var(--bad)]'
                          : lvl === 'medium'
                            ? 'bg-[var(--warn)] text-white border-[var(--warn)]'
                            : 'bg-[var(--info)] text-white border-[var(--info)]'
                        : 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]'
                    }`}
                  >
                    {lvl}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label htmlFor="barrier-desc" className="block text-xs font-bold mb-1.5">
              Details or detour tip
            </label>
            <textarea
              id="barrier-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share which alternative path is easiest to use..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3.5 rounded-2xl bg-[var(--bad)] text-white text-sm font-extrabold hover:opacity-95 transition-opacity cursor-pointer"
          >
            Post Community Alert
          </button>
        </form>
      </div>
    </div>
  )
}
