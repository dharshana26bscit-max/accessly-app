import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Plus,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { CommunityUpdate } from '../types'

interface CommunityViewProps {
  updates: CommunityUpdate[]
  neighbourhood: string
  onConfirmUpdate: (updateId: string) => void
  onResolveBarrier: (updateId: string) => void
  onOpenReport: () => void
  onOpenPlaceById: (placeId: string) => void
}

type FeedFilter = 'all' | 'barrier' | 'verified' | 'mine'

export function CommunityView({
  updates,
  neighbourhood,
  onConfirmUpdate,
  onResolveBarrier,
  onOpenReport,
  onOpenPlaceById,
}: CommunityViewProps) {
  const [filter, setFilter] = useState<FeedFilter>('all')

  const filtered = useMemo(() => {
    return updates.filter((u) => {
      if (filter === 'barrier') return u.type === 'barrier' && !u.resolved
      if (filter === 'verified') return u.type === 'verified' || u.resolved
      if (filter === 'mine') {
        return neighbourhood === 'All Areas' ? true : u.neighbourhood === neighbourhood
      }
      return true
    })
  }, [updates, filter, neighbourhood])

  const openBarrierCount = updates.filter((u) => u.type === 'barrier' && !u.resolved).length
  const resolvedCount = updates.filter((u) => u.resolved).length
  const verifiedWinsCount = updates.filter((u) => u.type === 'verified').length

  return (
    <div className="space-y-5 safe-pt pb-6 animate-fade-in">
      <header className="flex items-start justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
            Community updates
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Real-time barrier alerts, fixes, and fresh neighbour check-ins.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenReport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          Report
        </button>
      </header>

      {/* Pulse metrics */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-xl sm:text-2xl font-extrabold text-[var(--bad)]">{openBarrierCount}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-0.5">Open Alerts</div>
        </div>
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-xl sm:text-2xl font-extrabold text-[var(--good)]">{verifiedWinsCount}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-0.5">Access Wins</div>
        </div>
        <div className="app-card rounded-2xl p-3.5">
          <div className="text-xl sm:text-2xl font-extrabold text-[var(--accent)]">{resolvedCount}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)] mt-0.5">Resolved</div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5" role="group" aria-label="Filter community updates">
        {(
          [
            { id: 'all', label: 'All Updates' },
            { id: 'barrier', label: `Active Alerts (${openBarrierCount})` },
            { id: 'verified', label: 'Fixes & Wins' },
            {
              id: 'mine',
              label: neighbourhood === 'All Areas' ? 'Nearby' : neighbourhood,
            },
          ] as { id: FeedFilter; label: string }[]
        ).map((tab) => {
          const active = filter === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--text)] text-[var(--surface)] border-[var(--text)]'
                  : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Feed list */}
      {filtered.length === 0 ? (
        <div className="app-card rounded-3xl p-8 text-center">
          <CheckCircle2 className="w-9 h-9 text-[var(--good)] mx-auto mb-2" />
          <h2 className="text-base font-extrabold">All clear here!</h2>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            No matching community updates right now.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isBarrier = item.type === 'barrier' && !item.resolved
            const isResolved = Boolean(item.resolved)
            const iconBg = isBarrier
              ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
              : item.type === 'verified' || isResolved
                ? 'bg-[var(--good-soft)] text-[var(--good)]'
                : 'bg-[var(--accent-soft)] text-[var(--accent)]'

            return (
              <article
                key={item.id}
                className="app-card rounded-3xl p-4 sm:p-5 space-y-3 transition-all"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${iconBg}`}>
                    {isBarrier ? (
                      <AlertTriangle className="w-5 h-5" />
                    ) : item.type === 'verified' || isResolved ? (
                      <ShieldCheck className="w-5 h-5" />
                    ) : (
                      <ClipboardCheck className="w-5 h-5" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          isResolved
                            ? 'bg-[var(--good-soft)] text-[var(--good)]'
                            : isBarrier
                              ? 'bg-[var(--bad-soft)] text-[var(--bad)]'
                              : item.type === 'verified'
                                ? 'bg-[var(--good-soft)] text-[var(--good)]'
                                : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        }`}
                      >
                        {isResolved
                          ? 'Resolved'
                          : isBarrier
                            ? `${item.severity ?? 'medium'} barrier`
                            : item.type === 'verified'
                              ? 'Verified win'
                              : 'Check-in'}
                      </span>
                      <span className="text-[11px] text-[var(--text-subtle)] font-medium">
                        {item.createdAt} · {item.author}
                      </span>
                    </div>

                    <h2 className="text-base font-extrabold leading-snug">{item.title}</h2>
                    <button
                      type="button"
                      onClick={() => item.placeId && onOpenPlaceById(item.placeId)}
                      disabled={!item.placeId}
                      className={`inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)] mt-0.5 ${
                        item.placeId ? 'hover:text-[var(--accent)] cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      {item.location} · {item.neighbourhood}
                    </button>
                  </div>
                </div>

                <p className="text-sm text-[var(--text)] leading-relaxed">{item.description}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => onConfirmUpdate(item.id)}
                    aria-pressed={Boolean(item.confirmedByMe)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      item.confirmedByMe
                        ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                        : 'bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    {item.confirmedByMe ? 'Confirmed' : 'Helpful'} ({item.confirmations})
                  </button>

                  {isBarrier && (
                    <button
                      type="button"
                      onClick={() => onResolveBarrier(item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--good-soft)] text-[var(--good)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Resolved
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
