import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SubmissionPhoto } from '../types'

interface PhotoGalleryProps {
  photos?: SubmissionPhoto[]
  fallbackPhotoData?: string | null
  title: string
  compact?: boolean
}

export function PhotoGallery({
  photos,
  fallbackPhotoData,
  title,
  compact = false,
}: PhotoGalleryProps) {
  const list: SubmissionPhoto[] =
    photos && photos.length > 0
      ? photos
      : fallbackPhotoData
        ? [{ id: 'single-fallback', dataUrl: fallbackPhotoData, caption: '' }]
        : []

  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  useEffect(() => {
    if (activeIndex === null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveIndex(null)
      if (e.key === 'ArrowRight') setActiveIndex((i) => (i === null ? null : (i + 1) % list.length))
      if (e.key === 'ArrowLeft') {
        setActiveIndex((i) => (i === null ? null : (i - 1 + list.length) % list.length))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeIndex, list.length])

  if (list.length === 0) return null

  const activePhoto = activeIndex !== null ? list[activeIndex] : null

  return (
    <>
      <div
        className={`grid gap-2 ${
          list.length === 1
            ? 'grid-cols-1'
            : list.length === 2
              ? 'grid-cols-2'
              : 'grid-cols-2 sm:grid-cols-3'
        }`}
      >
        {list.map((photo, idx) => (
          <figure
            key={photo.id}
            className="rounded-2xl overflow-hidden border border-[var(--border)] bg-[var(--surface-muted)] flex flex-col"
          >
            <button
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`Inspect photo ${idx + 1} for ${title}`}
              className={`group relative w-full overflow-hidden cursor-pointer ${
                list.length === 1
                  ? compact
                    ? 'h-44'
                    : 'h-56'
                  : 'h-32'
              }`}
            >
              <img
                src={photo.dataUrl}
                alt={photo.caption || `Photo ${idx + 1} for ${title}`}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute top-2 right-2 p-1.5 rounded-full bg-black/55 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                <Expand className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              {list.length > 1 && (
                <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-bold">
                  {idx + 1}/{list.length}
                </span>
              )}
            </button>
            {photo.caption && (
              <figcaption className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)] leading-snug line-clamp-2">
                {photo.caption}
              </figcaption>
            )}
          </figure>
        ))}
      </div>

      {/* Fullscreen Lightbox */}
      {activePhoto && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photo viewer: ${title}`}
          onClick={() => setActiveIndex(null)}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-3xl flex flex-col items-center gap-3"
          >
            <div className="w-full flex items-center justify-between text-white">
              <div className="min-w-0">
                <div className="text-sm font-extrabold truncate">{title}</div>
                <div className="text-xs text-white/70">
                  Photo {activeIndex + 1} of {list.length}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Close photo viewer"
                className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative w-full flex items-center justify-center">
              <img
                src={activePhoto.dataUrl}
                alt={activePhoto.caption || `Photo ${activeIndex + 1} for ${title}`}
                className="max-h-[72vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
              />
              {list.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous photo"
                    onClick={() =>
                      setActiveIndex((activeIndex - 1 + list.length) % list.length)
                    }
                    className="absolute left-2 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() => setActiveIndex((activeIndex + 1) % list.length)}
                    className="absolute right-2 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {activePhoto.caption && (
              <p className="w-full text-center text-sm text-white/95 bg-white/10 backdrop-blur-sm px-4 py-2.5 rounded-2xl">
                {activePhoto.caption}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
