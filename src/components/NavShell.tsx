import {
  Accessibility,
  AlertTriangle,
  Award,
  Bell,
  ClipboardCheck,
  Compass,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquarePlus,
  MessagesSquare,
  Shield,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { AuthSession, TabId } from '../types'
import { getInitials } from '../utils/auth'

interface NavShellProps {
  activeTab: TabId
  onSelectTab: (tab: TabId) => void
  barrierCount: number
  activeA11yCount: number
  unreadNotifications: number
  neighbourhood: string
  session: AuthSession | null
  onOpenA11y: () => void
  onOpenNotifications: () => void
  onOpenReport: () => void
  onOpenAuth: (mode: 'login' | 'register') => void
  onSignOut: () => void
  children: React.ReactNode
}

const BASE_NAV_ITEMS: { id: TabId; label: string; shortLabel: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', shortLabel: 'Explore', icon: Compass },
  { id: 'audit', label: 'Check-In', shortLabel: 'Check-In', icon: ClipboardCheck },
  { id: 'feedback', label: 'Feedback', shortLabel: 'Feedback', icon: MessageSquarePlus },
  { id: 'community', label: 'Reports', shortLabel: 'Reports', icon: Users },
  { id: 'discuss', label: 'Discuss', shortLabel: 'Discuss', icon: MessagesSquare },
  { id: 'progress', label: 'Progress', shortLabel: 'Saved', icon: Award },
]

const ADMIN_NAV_ITEM = {
  id: 'admin' as TabId,
  label: 'Admin',
  shortLabel: 'Admin',
  icon: Shield,
}

export function NavShell({
  activeTab,
  onSelectTab,
  barrierCount,
  activeA11yCount,
  unreadNotifications,
  neighbourhood,
  session,
  onOpenA11y,
  onOpenNotifications,
  onOpenReport,
  onOpenAuth,
  onSignOut,
  children,
}: NavShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const isAdmin = session?.role === 'Administrator'
  const navItems = isAdmin ? [ADMIN_NAV_ITEM, ...BASE_NAV_ITEMS] : BASE_NAV_ITEMS

  const navigate = (tab: TabId) => {
    onSelectTab(tab)
    setMenuOpen(false)
    setAccountOpen(false)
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
            className="hidden md:flex items-center gap-0.5 p-1 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] overflow-x-auto no-scrollbar max-w-full"
          >
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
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
              onClick={onOpenNotifications}
              aria-label={`Open notifications${unreadNotifications > 0 ? `, ${unreadNotifications} unread` : ''}`}
              className="relative p-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]/50 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--bad)] text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-[var(--surface)]">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenA11y}
              aria-label={`Open accessibility tools${activeA11yCount > 0 ? `, ${activeA11yCount} active` : ''}`}
              className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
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

            {/* Account Menu / Sign In */}
            {session ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-expanded={accountOpen}
                  aria-label={`Account menu for ${session.name}`}
                  className="inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]/50 transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-extrabold flex items-center justify-center">
                    {getInitials(session.name)}
                  </span>
                  <span className="hidden sm:inline text-xs font-bold max-w-[92px] truncate">
                    {session.name.split(' ')[0]}
                  </span>
                </button>

                {accountOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-float)] p-2 z-50 animate-fade-in"
                  >
                    <div className="px-3 py-2.5 border-b border-[var(--border)] mb-1">
                      <div className="text-sm font-extrabold truncate">{session.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{session.email}</div>
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--good-soft)] text-[var(--good)] text-[10px] font-bold">
                          <ShieldCheck className="w-3 h-3" />
                          Verified
                        </span>
                        {isAdmin && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#0f172a] text-[#7de2d1] text-[10px] font-extrabold">
                            <Shield className="w-3 h-3" />
                            Admin
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigate('profile')}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--text)] hover:bg-[var(--surface-muted)] cursor-pointer"
                    >
                      <User className="w-4 h-4 text-[var(--accent)]" />
                      My Profile
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigate('admin')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--text)] hover:bg-[var(--surface-muted)] cursor-pointer"
                      >
                        <Shield className="w-4 h-4 text-[var(--info)]" />
                        Admin Console
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigate('progress')}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--text)] hover:bg-[var(--surface-muted)] cursor-pointer"
                    >
                      <Award className="w-4 h-4 text-[var(--accent)]" />
                      Progress & Security
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false)
                        onSignOut()
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}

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
              {navItems.map(({ id, label, icon: Icon }) => {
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

            <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-col gap-2">
              {session ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('profile')}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                      activeTab === 'profile'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text)] hover:bg-[var(--surface-muted)]'
                    }`}
                  >
                    <User className="w-4 h-4" />
                    My Profile
                  </button>
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--surface-muted)]">
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate">{session.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{session.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onSignOut()
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bad-soft)] text-[var(--bad)] text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenAuth('login')
                    }}
                    className="py-2.5 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-extrabold cursor-pointer"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenAuth('register')
                    }}
                    className="py-2.5 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] text-xs font-extrabold cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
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

      {/* Mobile Bottom Navigation (5 crisp core destinations; all others in top Menu) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)]/95 backdrop-blur-lg border-t border-[var(--border)] safe-pb"
      >
        <div className="grid grid-cols-5 max-w-lg mx-auto px-1 pt-2">
          {(isAdmin
            ? [
                ADMIN_NAV_ITEM,
                BASE_NAV_ITEMS[0],
                BASE_NAV_ITEMS[4],
                BASE_NAV_ITEMS[5],
                BASE_NAV_ITEMS[6],
              ]
            : [
                BASE_NAV_ITEMS[0],
                BASE_NAV_ITEMS[1],
                BASE_NAV_ITEMS[4],
                BASE_NAV_ITEMS[5],
                BASE_NAV_ITEMS[6],
              ]
          ).map(({ id, shortLabel, icon: Icon }) => {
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
