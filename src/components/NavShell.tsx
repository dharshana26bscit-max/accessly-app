import { Accessibility, Award, ClipboardCheck, Compass, Users } from 'lucide-react'
import type { TabId } from '../types'

interface NavShellProps {
  activeTab: TabId
  onSelectTab: (tab: TabId) => void
  barrierCount: number
  children: React.ReactNode
}

const NAV_ITEMS: { id: TabId; label: string; icon: typeof Compass }[] = [
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'audit', label: 'Check-In', icon: ClipboardCheck },
  { id: 'community', label: 'Community', icon: Users },
  { id: 'progress', label: 'Progress', icon: Award },
]

export function NavShell({
  activeTab,
  onSelectTab,
  barrierCount,
  children,
}: NavShellProps) {
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Tablet / Desktop Side Rail */}
      <aside
        className="hidden md:flex md:flex-col md:w-64 lg:w-72 shrink-0 border-r border-[var(--border)] bg-[var(--surface)] sticky top-0 h-screen px-5 py-6 justify-between"
        aria-label="Primary navigation"
      >
        <div>
          <div className="flex items-center gap-3 px-2 mb-8">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm">
              <Accessibility className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight leading-none">Accessly</div>
              <div className="text-xs font-medium text-[var(--text-subtle)] mt-1">
                Community Accessibility
              </div>
            </div>
          </div>

          <nav className="flex flex-col gap-1.5">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                  {id === 'community' && barrierCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold bg-[var(--bad-soft)] text-[var(--bad)]">
                      {barrierCount}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="rounded-2xl p-4 bg-[var(--surface-muted)] border border-[var(--border)]">
          <div className="text-xs font-bold text-[var(--text)]">Built for everyone</div>
          <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
            Your check-ins and barrier alerts stay saved on this device offline and help neighbours plan confident routes.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <main
        id="main-content"
        className="flex-1 min-w-0 pb-24 md:pb-10"
      >
        <div className="w-full max-w-2xl md:max-w-3xl lg:max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)]/95 backdrop-blur-lg border-t border-[var(--border)] safe-pb"
      >
        <div className="grid grid-cols-4 max-w-lg mx-auto px-2 pt-2">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-colors cursor-pointer ${
                  active ? 'text-[var(--accent)]' : 'text-[var(--text-subtle)] hover:text-[var(--text)]'
                }`}
              >
                <span
                  className={`relative flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                    active ? 'bg-[var(--accent-soft)]' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
                  {id === 'community' && barrierCount > 0 && (
                    <span
                      className="absolute -top-0.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[var(--bad)] ring-2 ring-[var(--surface)]"
                      aria-label={`${barrierCount} active alerts`}
                    />
                  )}
                </span>
                <span className={`text-[11px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                  {label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
