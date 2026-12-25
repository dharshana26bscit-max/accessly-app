import {
  Accessibility,
  AlertTriangle,
  Ban,
  Camera,
  CheckCircle2,
  Construction,
  LocateFixed,
  MapPin,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type {
  AccessibilitySubmission,
  AuthSession,
  IssueSubtype,
  SubmissionSeverity,
} from '../types'
import {
  ISSUE_SUBTYPE_META,
  SEVERITY_META,
  createSubmission,
} from '../utils/submissions'

interface ReportBarrierModalProps {
  open: boolean
  session: AuthSession | null
  defaultNeighbourhood: string
  initialSubtype?: IssueSubtype
  onClose: () => void
  onSubmitted: (submission: AccessibilitySubmission) => void
}

const SUBTYPE_CARDS: {
  id: IssueSubtype
  icon: typeof Construction
  title: string
  subtitle: string
}[] = [
  {
    id: 'damaged_footpath',
    icon: Construction,
    title: 'Damaged Footpath',
    subtitle: 'Cracks, uneven slabs, potholes',
  },
  {
    id: 'blocked_pathway',
    icon: Ban,
    title: 'Blocked Pathway',
    subtitle: 'Vehicles, debris, cones, hedges',
  },
  {
    id: 'accessibility_problem',
    icon: Accessibility,
    title: 'Accessibility Problem',
    subtitle: 'Ramp, lift, door, light, restroom',
  },
]

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file.'))
      img.onload = () => {
        const maxDim = 800
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          } else {
            width = Math.round((width * maxDim) / height)
            height = maxDim
          }
        }
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas compression unavailable.'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        let quality = 0.74
        let dataUrl = canvas.toDataURL('image/jpeg', quality)
        while (dataUrl.length > 340_000 && quality > 0.35) {
          quality -= 0.1
          dataUrl = canvas.toDataURL('image/jpeg', quality)
        }
        if (dataUrl.length > 350_000) {
          reject(new Error('Image is still too large after compression. Try a simpler photo.'))
          return
        }
        resolve(dataUrl)
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function ReportBarrierModal({
  open,
  session,
  defaultNeighbourhood,
  initialSubtype = 'damaged_footpath',
  onClose,
  onSubmitted,
}: ReportBarrierModalProps) {
  const validArea = defaultNeighbourhood === 'All Areas' ? 'Maplewood' : defaultNeighbourhood
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [subtype, setSubtype] = useState<IssueSubtype>(initialSubtype)
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [landmarkNote, setLandmarkNote] = useState('')
  const [neighbourhood, setNeighbourhood] = useState(validArea)
  const [severity, setSeverity] = useState<SubmissionSeverity>('high')
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [description, setDescription] = useState('')
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [gpsLoading, setGpsLoading] = useState(false)
  const [gpsMessage, setGpsMessage] = useState<string | null>(null)
  const [photoData, setPhotoData] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [anonymous, setAnonymous] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [guestEmail, setGuestEmail] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<AccessibilitySubmission | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const activeMeta = ISSUE_SUBTYPE_META[subtype]

  const switchSubtype = (next: IssueSubtype) => {
    setSubtype(next)
    setSelectedTags([])
    setError(null)
  }

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    )
  }

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsMessage('GPS location is not supported in this browser.')
      return
    }
    setGpsLoading(true)
    setGpsMessage(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        })
        setGpsLoading(false)
        setGpsMessage('GPS coordinates attached.')
      },
      () => {
        setGpsLoading(false)
        setGpsMessage('Location permission denied — enter street address instead.')
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoError(null)
    if (!file.type.startsWith('image/')) {
      setPhotoError('Please choose a JPEG, PNG, or WebP image file.')
      return
    }
    try {
      const compressed = await compressImageToDataUrl(file)
      setPhotoData(compressed)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process image.')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (title.trim().length < 4) {
      setError('Please enter a brief issue summary (at least 4 characters).')
      return
    }
    if (location.trim().length < 3) {
      setError('Please include the street, crossing, or building entrance.')
      return
    }
    if (description.trim().length < 10) {
      setError('Please add at least 10 characters describing the issue or detour.')
      return
    }

    setSubmitting(true)
    try {
      const res = await createSubmission({
        type: 'complaint',
        issueSubtype: subtype,
        category: activeMeta.category,
        title: title.trim(),
        location: location.trim(),
        landmarkNote: landmarkNote.trim() || undefined,
        neighbourhood,
        severity,
        description: description.trim(),
        obstructionTags: selectedTags,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
        photoData,
        anonymous: session ? anonymous : false,
        authorName: session ? undefined : guestName.trim() || undefined,
        authorEmail: session ? undefined : guestEmail.trim() || undefined,
      })

      if (!res.ok) {
        setError(res.error)
        return
      }

      setReceipt(res.submission)
      onSubmitted(res.submission)
    } finally {
      setSubmitting(false)
    }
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
        className="w-full sm:max-w-xl rounded-t-[2rem] sm:rounded-[2rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] p-5 sm:p-6 animate-slide-up max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: activeMeta.bg, color: activeMeta.color }}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="report-modal-title" className="text-lg font-extrabold leading-tight">
                {receipt ? 'Report Saved' : 'Report Pathway or Access Issue'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {receipt
                  ? 'Saved to SQLite and queued for review'
                  : 'Damaged footpaths, blocked paths & accessibility hazards'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report form"
            className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Receipt View */}
        {receipt ? (
          <div className="space-y-4 py-2 text-center animate-pop-in">
            <div className="w-14 h-14 rounded-2xl bg-[var(--good-soft)] text-[var(--good)] flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-subtle)]">
                Tracking Reference Code
              </p>
              <div className="inline-block mt-1 px-4 py-1.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] font-mono text-2xl font-extrabold tracking-wider">
                {receipt.referenceCode}
              </div>
              <p className="text-sm text-[var(--text-muted)] mt-3 max-w-md mx-auto leading-relaxed">
                Your <strong>{activeMeta.label.toLowerCase()}</strong> report for{' '}
                <strong>{receipt.location}</strong> is now saved in the database, shared on the community feed, and visible in the Administrator queue.
              </p>
            </div>

            {receipt.photoData && (
              <img
                src={receipt.photoData}
                alt={`Attached evidence for ${receipt.title}`}
                className="w-full max-h-48 object-cover rounded-2xl border border-[var(--border)]"
              />
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs font-bold text-[var(--bad)] bg-[var(--bad-soft)] p-3 rounded-xl"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Issue Type 3-Card Selector */}
            <div>
              <span className="block text-xs font-bold mb-2">What type of issue are you reporting?</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {SUBTYPE_CARDS.map(({ id, icon: Icon, title: cardTitle, subtitle }) => {
                  const active = subtype === id
                  const meta = ISSUE_SUBTYPE_META[id]
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => switchSubtype(id)}
                      aria-pressed={active}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-transparent ring-2'
                          : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: meta.bg,
                              color: meta.color,
                              boxShadow: 'inset 0 0 0 1.5px currentColor',
                            }
                          : undefined
                      }
                    >
                      <Icon className="w-4 h-4 mb-1.5" />
                      <div className="text-xs font-extrabold text-[var(--text)] leading-tight">
                        {cardTitle}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5 leading-snug">
                        {subtitle}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Specific Tags */}
            <div>
              <span className="block text-xs font-bold mb-1.5">
                Quick details (optional)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {activeMeta.tags.map((tag) => {
                  const active = selectedTags.includes(tag)
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      aria-pressed={active}
                      className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                          : 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]'
                      }`}
                    >
                      {tag}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Summary Title */}
            <div>
              <label htmlFor="hazard-title" className="block text-xs font-bold mb-1">
                Short summary
              </label>
              <input
                id="hazard-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  subtype === 'damaged_footpath'
                    ? 'e.g., Cracked paving slab lifting 4 cm near crosswalk'
                    : subtype === 'blocked_pathway'
                      ? 'e.g., Parked van blocking curb ramp on Elm St'
                      : 'e.g., Automatic door button unresponsive at south entry'
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {/* Location + Neighbourhood + GPS */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label htmlFor="hazard-location" className="block text-xs font-bold mb-1">
                  Street address or venue
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="hazard-location"
                    type="text"
                    maxLength={120}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g., 118 Elm Street sidewalk"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="hazard-area" className="block text-xs font-bold mb-1">
                  Area
                </label>
                <select
                  id="hazard-area"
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

            <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center">
              <input
                type="text"
                maxLength={140}
                value={landmarkNote}
                onChange={(e) => setLandmarkNote(e.target.value)}
                placeholder="Cross-street / landmark (optional)"
                aria-label="Cross-street or landmark"
                className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsLoading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-xs font-bold hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer shrink-0 disabled:opacity-60"
              >
                <LocateFixed className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-pulse' : ''}`} />
                {coords
                  ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`
                  : gpsLoading
                    ? 'Locating...'
                    : 'Use Current GPS'}
              </button>
            </div>
            {gpsMessage && (
              <p className="text-[11px] font-semibold text-[var(--text-subtle)] -mt-2">
                {gpsMessage}
              </p>
            )}

            {/* Severity */}
            <div>
              <span className="block text-xs font-bold mb-1.5">Safety / access urgency</span>
              <div className="grid grid-cols-4 gap-1.5">
                {(['low', 'medium', 'high', 'critical'] as SubmissionSeverity[]).map((lvl) => {
                  const active = severity === lvl
                  const meta = SEVERITY_META[lvl]
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSeverity(lvl)}
                      aria-pressed={active}
                      className={`py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        active
                          ? 'border-transparent shadow-xs'
                          : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)]'
                      }`}
                      style={
                        active ? { backgroundColor: meta.bg, color: meta.color } : undefined
                      }
                    >
                      {meta.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="hazard-desc" className="text-xs font-bold">
                  Description & safe detour tip
                </label>
                <span className="text-[11px] text-[var(--text-subtle)]">
                  {description.length}/1500
                </span>
              </div>
              <textarea
                id="hazard-desc"
                rows={3}
                maxLength={1500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe width/height impact, lighting conditions, or the easiest step-free detour..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
              />
            </div>

            {/* Optional Photo Attachment */}
            <div className="p-3.5 rounded-2xl bg-[var(--surface-muted)] border border-dashed border-[var(--border-strong)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold">Photo evidence (optional)</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Auto-compressed before saving to SQLite
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] cursor-pointer shrink-0"
                >
                  <Camera className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {photoData ? 'Replace' : 'Add Photo'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handlePhotoChange(e)}
                  className="hidden"
                />
              </div>
              {photoError && (
                <p className="text-[11px] font-bold text-[var(--bad)]">{photoError}</p>
              )}
              {photoData && (
                <div className="relative">
                  <img
                    src={photoData}
                    alt="Selected hazard evidence preview"
                    className="w-full max-h-40 object-cover rounded-xl border border-[var(--border)]"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoData(null)}
                    aria-label="Remove attached photo"
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Identity / Privacy */}
            {session ? (
              <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(e) => setAnonymous(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--accent)]"
                />
                Post anonymously on the public board
              </label>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Your name (optional)"
                  aria-label="Your name (optional)"
                  className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium"
                />
                <input
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="Email for updates (optional)"
                  aria-label="Email for updates (optional)"
                  className="px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-medium"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--bad)] text-white text-sm font-extrabold hover:opacity-95 transition-opacity disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Submitting report...' : `Submit ${activeMeta.label} Report`}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
