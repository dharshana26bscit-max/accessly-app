import { Camera, ImagePlus, Trash2, UploadCloud } from 'lucide-react'
import { useRef, useState } from 'react'

export interface DraftPhoto {
  id: string
  dataUrl: string
  caption: string
  sizeKb: number
}

interface PhotoUploaderProps {
  photos: DraftPhoto[]
  onChange: (next: DraftPhoto[]) => void
  maxPhotos?: number
  label?: string
  hint?: string
}

function estimateDataUrlKb(dataUrl: string): number {
  const base64Len = dataUrl.length - (dataUrl.indexOf(',') + 1)
  return Math.max(1, Math.round((base64Len * 0.75) / 1024))
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file.'))
      img.onload = () => {
        const maxDim = 900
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
          reject(new Error('Image compression unavailable in this browser.'))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        let quality = 0.76
        let dataUrl = canvas.toDataURL('image/jpeg', quality)
        while (dataUrl.length > 340_000 && quality > 0.34) {
          quality -= 0.08
          dataUrl = canvas.toDataURL('image/jpeg', quality)
        }
        if (dataUrl.length > 355_000) {
          reject(new Error('Photo is still too large after compression. Choose a simpler shot.'))
          return
        }
        resolve(dataUrl)
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function PhotoUploader({
  photos,
  onChange,
  maxPhotos = 4,
  label = 'Photos & descriptions (optional)',
  hint = 'Upload up to 4 JPEG, PNG, or WebP photos — add a short caption for each.',
}: PhotoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const [dragging, setDragging] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const remaining = Math.max(0, maxPhotos - photos.length)

  const ingestFiles = async (fileList: FileList | File[]) => {
    setError(null)
    const files = Array.from(fileList)
    if (files.length === 0) return

    if (remaining === 0) {
      setError(`Maximum of ${maxPhotos} photos reached. Remove one to add another.`)
      return
    }

    const slice = files.slice(0, remaining)
    if (files.length > remaining) {
      setError(`Only added ${remaining} photo(s) — limit is ${maxPhotos} per report.`)
    }

    setProcessing(true)
    try {
      const added: DraftPhoto[] = []
      for (const file of slice) {
        if (!file.type.startsWith('image/')) {
          setError('Only JPEG, PNG, and WebP images are supported.')
          continue
        }
        const dataUrl = await compressImage(file)
        added.push({
          id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          dataUrl,
          caption: '',
          sizeKb: estimateDataUrlKb(dataUrl),
        })
      }
      if (added.length > 0) {
        onChange([...photos, ...added])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process image.')
    } finally {
      setProcessing(false)
    }
  }

  const updateCaption = (id: string, caption: string) => {
    onChange(photos.map((p) => (p.id === id ? { ...p, caption } : p)))
  }

  const removePhoto = (id: string) => {
    onChange(photos.filter((p) => p.id !== id))
    setError(null)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-bold">{label}</span>
          <span className="block text-[11px] text-[var(--text-muted)]">{hint}</span>
        </div>
        <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] text-[var(--text-muted)] shrink-0">
          {photos.length}/{maxPhotos}
        </span>
      </div>

      {/* Drop Zone */}
      {remaining > 0 && (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            void ingestFiles(e.dataTransfer.files)
          }}
          className={`rounded-2xl border border-dashed p-4 transition-colors text-center space-y-2.5 ${
            dragging
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]/60'
              : 'border-[var(--border-strong)] bg-[var(--surface-muted)]/70'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-[var(--surface)] text-[var(--accent)] border border-[var(--border)] flex items-center justify-center mx-auto">
            <UploadCloud className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            {processing
              ? 'Compressing photo(s)...'
              : 'Drag & drop photos here, or choose from device'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={processing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-bold hover:border-[var(--accent)] transition-colors cursor-pointer disabled:opacity-60"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[var(--accent)]" />
              Browse Photos
            </button>
            <button
              type="button"
              disabled={processing}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60"
            >
              <Camera className="w-3.5 h-3.5" />
              Take Photo
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void ingestFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void ingestFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="text-[11px] font-bold text-[var(--bad)] bg-[var(--bad-soft)] px-3 py-2 rounded-xl">
          {error}
        </p>
      )}

      {/* Uploaded Previews with Per-Photo Descriptions */}
      {photos.length > 0 && (
        <div className="space-y-2.5">
          {photos.map((photo, idx) => (
            <div
              key={photo.id}
              className="flex flex-col sm:flex-row gap-3 p-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] items-start"
            >
              <div className="relative w-full sm:w-24 h-28 sm:h-24 rounded-xl overflow-hidden border border-[var(--border)] shrink-0 bg-[var(--surface)]">
                <img
                  src={photo.dataUrl}
                  alt={photo.caption || `Uploaded issue photo ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-bold">
                  #{idx + 1} · {photo.sizeKb} KB
                </span>
              </div>

              <div className="flex-1 w-full space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`photo-caption-${photo.id}`}
                    className="text-[11px] font-bold text-[var(--text-muted)]"
                  >
                    Photo {idx + 1} description
                  </label>
                  <button
                    type="button"
                    onClick={() => removePhoto(photo.id)}
                    aria-label={`Remove photo ${idx + 1}`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--bad)] hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>
                <textarea
                  id={`photo-caption-${photo.id}`}
                  rows={2}
                  maxLength={200}
                  value={photo.caption}
                  onChange={(e) => updateCaption(photo.id, e.target.value)}
                  placeholder="Describe what this photo shows (e.g., 4 cm slab edge beside north crosswalk)..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs font-medium focus:border-[var(--accent)] focus:outline-none resize-none"
                />
                <div className="text-[10px] text-[var(--text-subtle)] text-right">
                  {photo.caption.length}/200
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
