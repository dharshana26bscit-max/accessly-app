import {
  Accessibility,
  AlertTriangle,
  Award,
  ClipboardCheck,
  Compass,
  Home,
  Menu,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { TabId } from '../types'

interface NavShellProps {
  activeTab: TabId
  onSelectTab: (tab: TabId) => void
  barrierCount: number
  activeA11yCount: number
  neighbourhood: string
  onOpenA11y: () => void
  onOpenReport: () => void
  children: React.ReactNode
}

const NAV_ITEMS: { id: TabId; label: string; shortLabel: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', shortLabel: 'Explore', icon: Compass },
  { id: 'audit', label: 'Check-In', shortLabel: 'Check-In', icon: ClipboardCheck },
  { id: 'community', label: 'Community', shortLabel: 'Feed', icon: Users },
  { id: 'progress', label: 'Progress', shortLabel: 'Saved', icon: Award },
]

export function NavShell({
  activeTab,
  onSelectTab,
  barrierCount,
  activeA11yCount,
  neighbourhood,
  onOpenA11y,
  onOpenReport,
  children,
}: NavShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  const navigate = (tab: TabId) => {
    onSelectTab(tab)
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Sticky Top Navigation Menu */}
      <header className="sticky top-0 z-40 bg-[var(--surface)]/92 backdrop-blur-lg border-b border-[var(--border)] safe-pt">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-left shrink-0 cursor-pointer group"
            aria-label="Go to Accessly home"
          >
            <span className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm transition-transform group-hover:scale-105">
              <Accessibility className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-base sm:text-lg font-extrabold tracking-tight">Accessly</span>
              <span className="text-[10px] font-semibold text-[var(--text-subtle)] mt-0.5 hidden sm:inline">
                {neighbourhood}
              </span>
            </span>
          </button>

          {/* Desktop Navigation Pills */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)]"
          >
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs lg:text-sm font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                  <span>{label}</span>
                  {id === 'community' && barrierCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-extrabold bg-[var(--bad-soft)] text-[var(--bad)]">
                      {barrierCount}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenReport}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              Report Barrier
            </button>

            <button
              type="button"
              onClick={onOpenA11y}
              aria-label={`Open accessibility tools${activeA11yCount > 0 ? `, ${activeA11yCount} active` : ''}`}
              className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                activeA11yCount > 0
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]/50'
              }`}
            >
              <Accessibility className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Display</span>
              {activeA11yCount > 0 && (
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] font-extrabold bg-[var(--accent)] text-[var(--accent-ink)]">
                  {activeA11yCount}
                </span>
              )}
            </button>

            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              className="md:hidden p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Slide-down Navigation Menu */}
        {menuOpen && (
          <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 animate-fade-in shadow-lg">
            <nav aria-label="Mobile menu" className="grid grid-cols-1 gap-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      {label}
                    </span>
                    {id === 'community' && barrierCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--bad-soft)] text-[var(--bad)]">
                        {barrierCount} alerts
                      </span>
                    )}
                  </button>
                )
              })}
            </nav>

            <div className="mt-3 pt-3 border-t border-[var(--border)] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenReport()
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs font-extrabold cursor-pointer"
              >
                <AlertTriangle className="w-4 h-4" />
                Report Barrier
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenA11y()
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-extrabold cursor-pointer"
              >
                <Accessibility className="w-4 h-4" />
                Accessibility Tools
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1 min-w-0 pb-24 md:pb-12">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7">
          {children}
        </div>
      </main>

      {/* Subtle Footer (desktop) */}
      <footer className="hidden md:block border-t border-[var(--border)] bg-[var(--surface)]/70">
        <div className="max-w-6xl mx-auto px-6 lg:px-8 py-5 flex items-center justify-between gap-4 text-xs text-[var(--text-subtle)]">
          <div className="flex items-center gap-2 font-semibold">
            <Accessibility className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
            <span>Accessly — Inclusive neighbourhood access guide</span>
          </div>
          <span>Offline-ready · All preferences & check-ins stay saved locally</span>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)]/95 backdrop-blur-lg border-t border-[var(--border)] safe-pb"
      >
        <div className="grid grid-cols-5 max-w-lg mx-auto px-1 pt-2">
          {NAV_ITEMS.map(({ id, shortLabel, icon: Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-1 rounded-2xl transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--text-subtle)] hover:text-[var(--text)]'
                }`}
              >
                <span
                  className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                    active ? 'bg-[var(--accent-soft)]' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
                  {id === 'community' && barrierCount > 0 && (
                    <span
                      className="absolute -top-0.5 right-1 w-2.5 h-2.5 rounded-full bg-[var(--bad)] ring-2 ring-[var(--surface)]"
                      aria-label={`${barrierCount} active alerts`}
                    />
                  )}
                </span>
                <span className={`text-[10.5px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                  {shortLabel}
                </span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
