import {
  Accessibility,
  AlignJustify,
  Contrast,
  Moon,
  RotateCcw,
  Sun,
  Type,
  X,
  ZapOff,
} from 'lucide-react'
import { useEffect } from 'react'
import type { AccessibilitySettings } from '../types'

interface AccessibilityDrawerProps {
  open: boolean
  settings: AccessibilitySettings
  onClose: () => void
  onUpdate: (patch: Partial<AccessibilitySettings>) => void
}

export function AccessibilityDrawer({
  open,
  settings,
  onClose,
  onUpdate,
}: AccessibilityDrawerProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const hasCustomizations =
    settings.theme === 'dark' ||
    settings.largeText ||
    settings.highContrast ||
    settings.reducedMotion ||
    Boolean(settings.comfortableSpacing)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-start sm:justify-end bg-black/40 backdrop-blur-xs p-0 sm:p-4 sm:pt-20 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a11y-panel-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:w-[360px] rounded-t-[2rem] sm:rounded-[1.75rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] p-5 animate-slide-up max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Accessibility className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="a11y-panel-title" className="text-base font-extrabold leading-tight">
                Accessibility Tools
              </h2>
              <p className="text-xs text-[var(--text-muted)]">Instant comfort settings</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close accessibility tools"
            className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          <QuickSwitch
            icon={settings.theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            label="Dark Theme"
            hint="Soft low-glare reading canvas"
            checked={settings.theme === 'dark'}
            onChange={(checked) => onUpdate({ theme: checked ? 'dark' : 'light' })}
          />
          <QuickSwitch
            icon={<Type className="w-4 h-4" />}
            label="Larger Text"
            hint="Increases text size by 12%"
            checked={settings.largeText}
            onChange={(checked) => onUpdate({ largeText: checked })}
          />
          <QuickSwitch
            icon={<Contrast className="w-4 h-4" />}
            label="High Contrast"
            hint="Stronger ink and border contrast"
            checked={settings.highContrast}
            onChange={(checked) => onUpdate({ highContrast: checked })}
          />
          <QuickSwitch
            icon={<AlignJustify className="w-4 h-4" />}
            label="Reading Spacing"
            hint="Wider letters & line height"
            checked={Boolean(settings.comfortableSpacing)}
            onChange={(checked) => onUpdate({ comfortableSpacing: checked })}
          />
          <QuickSwitch
            icon={<ZapOff className="w-4 h-4" />}
            label="Reduce Motion"
            hint="Disables UI slide animations"
            checked={settings.reducedMotion}
            onChange={(checked) => onUpdate({ reducedMotion: checked })}
          />
        </div>

        <div className="flex items-center justify-between pt-4 mt-4 border-t border-[var(--border)]">
          <span className="text-[11px] font-semibold text-[var(--text-subtle)]">
            Saved automatically on this device
          </span>
          {hasCustomizations && (
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  theme: 'light',
                  largeText: false,
                  highContrast: false,
                  reducedMotion: false,
                  comfortableSpacing: false,
                })
              }
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Default
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function QuickSwitch({
  icon,
  label,
  hint,
  checked,
  onChange,
}: {
  icon: React.ReactNode
  label: string
  hint: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-full flex items-center justify-between gap-3 p-3 rounded-2xl border text-left transition-all cursor-pointer ${
        checked
          ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40'
          : 'bg-[var(--surface-muted)] border-[var(--border)] hover:border-[var(--border-strong)]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            checked
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'bg-[var(--surface)] text-[var(--text-muted)]'
          }`}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-extrabold leading-tight">{label}</div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{hint}</div>
        </div>
      </div>

      <span
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
        }`}
        aria-hidden="true"
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  )
}
