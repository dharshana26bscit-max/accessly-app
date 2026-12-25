import { CheckCircle2, X } from 'lucide-react'

interface ToastProps {
  message: string | null
  onDismiss: () => void
}

export function Toast({ message, onDismiss }: ToastProps) {
  if (!message) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm animate-slide-up"
    >
      <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#10241f] text-white dark:bg-[#e7f5f3] dark:text-[#0b2622] shadow-[var(--shadow-float)] border border-white/10">
        <CheckCircle2 className="w-4 h-4 text-[#5eead4] dark:text-[#0f6e66] shrink-0" aria-hidden="true" />
        <p className="text-sm font-semibold flex-1 leading-snug">{message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 rounded-full opacity-75 hover:opacity-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
