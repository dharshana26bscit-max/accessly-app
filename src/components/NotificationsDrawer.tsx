import {
  Bell,
  CheckCheck,
  MessageCircle,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AppNotification } from '../types'
import { STATUS_META, formatRelativeDate } from '../utils/submissions'

interface NotificationsDrawerProps {
  open: boolean
  notifications: AppNotification[]
  loading?: boolean
  onClose: () => void
  onRefresh: () => void
  onOpenReport: (notification: AppNotification) => void
  onMarkAllRead: () => void
  onDismiss: (id: string) => void
}

export function NotificationsDrawer({
  open,
  notifications,
  loading = false,
  onClose,
  onRefresh,
  onOpenReport,
  onMarkAllRead,
  onDismiss,
}: NotificationsDrawerProps) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all')

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const unreadCount = notifications.filter((n) => !n.isRead).length
  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-start sm:justify-end bg-black/40 backdrop-blur-xs p-0 sm:p-4 sm:pt-20 animate-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:w-[400px] rounded-t-[2rem] sm:rounded-[1.75rem] bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] overflow-hidden animate-slide-up max-h-[85vh] flex flex-col"
      >
        {/* Header */}
        <div className="p-5 pb-3.5 border-b border-[var(--border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="notifications-title" className="text-base font-extrabold leading-tight">
                  Notifications
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  {unreadCount > 0 ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onRefresh}
                aria-label="Refresh notifications"
                className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close notifications"
                className="p-2 rounded-full border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex p-0.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-bold">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                  filter === 'all'
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                  filter === 'unread'
                    ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        {/* Notifications List */}
        <div className="overflow-y-auto divide-y divide-[var(--border)] flex-1">
          {visible.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Bell className="w-8 h-8 text-[var(--text-subtle)] mx-auto opacity-70" />
              <div className="text-sm font-extrabold">
                {filter === 'unread' ? 'No unread updates' : 'No notifications yet'}
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                You will be notified here whenever a report status changes or an administrator posts an official reply.
              </p>
            </div>
          ) : (
            visible.map((n) => {
              const stMeta = n.status ? STATUS_META[n.status] : null
              return (
                <div
                  key={n.id}
                  className={`p-4 flex items-start gap-3 transition-colors ${
                    n.isRead ? 'bg-[var(--surface)]' : 'bg-[var(--accent-soft)]/35'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                      n.type === 'admin_response'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : n.type === 'comment'
                          ? 'bg-[var(--good-soft)] text-[var(--good)]'
                          : 'bg-[var(--info-soft)] text-[var(--info)]'
                    }`}
                  >
                    {n.type === 'admin_response' ? (
                      <MessageSquareText className="w-4 h-4" />
                    ) : n.type === 'comment' ? (
                      <MessageCircle className="w-4 h-4" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenReport(n)}
                    className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!n.isRead && (
                        <span
                          className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0"
                          aria-label="Unread"
                        />
                      )}
                      <span className="font-mono text-[10.5px] font-extrabold px-1.5 py-0.5 rounded bg-[var(--surface-muted)] border border-[var(--border)]">
                        {n.referenceCode}
                      </span>
                      {stMeta && (
                        <span
                          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full"
                          style={{ backgroundColor: stMeta.bg, color: stMeta.color }}
                        >
                          {stMeta.label}
                        </span>
                      )}
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold leading-snug">
                      {n.title}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-snug">
                      {n.message}
                    </p>
                    <div className="text-[10.5px] font-semibold text-[var(--text-subtle)] pt-0.5">
                      {formatRelativeDate(n.createdAt)} · Tap to track timeline
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDismiss(n.id)}
                    aria-label="Dismiss notification"
                    className="p-1.5 rounded-lg text-[var(--text-subtle)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
