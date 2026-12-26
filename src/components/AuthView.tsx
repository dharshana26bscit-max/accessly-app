import {
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { NEIGHBOURHOODS } from '../data/seed'
import type { AuthSession, BackendHealth, MemberRole } from '../types'
import {
  DEMO_ACCOUNT,
  DEMO_ADMIN_ACCOUNT,
  checkBackendHealth,
  evaluatePasswordStrength,
  getCurrentSourceOrigin,
  loginOfflineDemo,
  loginWithBackend,
  registerOfflineAccount,
  registerWithBackend,
  requestVerificationCode,
} from '../utils/auth'

interface AuthViewProps {
  initialMode?: 'login' | 'register'
  activeA11yCount: number
  onOpenA11y: () => void
  onAuthenticated: (session: AuthSession, isNewAccount: boolean) => void
  onContinueAsGuest: () => void
}

const ROLES: MemberRole[] = [
  'Resident',
  'Accessibility Advocate',
  'Caregiver',
  'Local Venue',
]

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function AuthView({
  initialMode = 'login',
  activeA11yCount,
  onOpenA11y,
  onAuthenticated,
  onContinueAsGuest,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode)
  const [regStep, setRegStep] = useState<1 | 2>(1)

  // Shared
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  // Login fields
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [lockSeconds, setLockSeconds] = useState(0)

  // Registration fields
  const [fullName, setFullName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [neighbourhood, setNeighbourhood] = useState('Maplewood')
  const [role, setRole] = useState<MemberRole>('Resident')
  const [regPassword, setRegPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)

  // Source verification (Step 2 OTP)
  const [generatedCode, setGeneratedCode] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [codeExpirySeconds, setCodeExpirySeconds] = useState(0)
  const [resendMessage, setResendMessage] = useState<string | null>(null)
  const [health, setHealth] = useState<BackendHealth | null>(null)
  const [healthChecked, setHealthChecked] = useState(false)

  const origin = useMemo(() => getCurrentSourceOrigin(), [])
  const strength = useMemo(() => evaluatePasswordStrength(regPassword), [regPassword])

  // Check backend & SQLite database health
  useEffect(() => {
    let active = true
    void checkBackendHealth().then((result) => {
      if (!active) return
      setHealth(result)
      setHealthChecked(true)
    })
    return () => {
      active = false
    }
  }, [])

  // Lockout countdown timer
  useEffect(() => {
    if (lockSeconds <= 0) return
    const id = window.setInterval(() => {
      setLockSeconds((s) => (s > 1 ? s - 1 : 0))
    }, 1000)
    return () => window.clearInterval(id)
  }, [lockSeconds])

  // OTP expiry countdown timer
  useEffect(() => {
    if (regStep !== 2 || codeExpirySeconds <= 0) return
    const id = window.setInterval(() => {
      setCodeExpirySeconds((s) => (s > 1 ? s - 1 : 0))
    }, 1000)
    return () => window.clearInterval(id)
  }, [regStep, codeExpirySeconds])

  const switchMode = (next: 'login' | 'register') => {
    setMode(next)
    setRegStep(1)
    setError(null)
    setResendMessage(null)
    setShowPassword(false)
    setShowConfirm(false)
  }

  const handleFillDemo = (kind: 'user' | 'admin' = 'user') => {
    const account = kind === 'admin' ? DEMO_ADMIN_ACCOUNT : DEMO_ACCOUNT
    setMode('login')
    setLoginEmail(account.email)
    setLoginPassword(account.password)
    setError(null)
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!EMAIL_RE.test(loginEmail.trim())) {
      setError('Please enter a valid email address.')
      return
    }
    if (loginPassword.length < 1) {
      setError('Please enter your password.')
      return
    }

    setSubmitting(true)
    try {
      const result = await loginWithBackend(loginEmail, loginPassword, rememberMe)
      if (!result.ok) {
        setError(result.error)
        if (result.lockedSeconds) setLockSeconds(result.lockedSeconds)
        return
      }
      onAuthenticated(result.session, false)
    } finally {
      setSubmitting(false)
    }
  }

  const requestCodeFromServer = async () => {
    setSubmitting(true)
    try {
      const result = await requestVerificationCode(regEmail)
      if (!result.ok) {
        setError(result.error)
        return false
      }
      setGeneratedCode(result.demoCode)
      setCodeInput('')
      setCodeExpirySeconds(result.expiresInSeconds)
      return true
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateOfflineAccount = () => {
    setError(null)
    setResendMessage(null)

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (!EMAIL_RE.test(regEmail.trim())) {
      setError('Please enter a valid email address.')
      return
    }
    if (strength.score < 2) {
      setError('Choose a stronger password (at least 8 characters with mixed letters and numbers).')
      return
    }
    if (regPassword !== confirmPassword) {
      setError('Passwords do not match. Please double-check.')
      return
    }

    const res = registerOfflineAccount({
      name: fullName,
      email: regEmail,
      password: regPassword,
      neighbourhood,
      role,
    })
    if (!res.ok) {
      setError(res.error)
      return
    }
    onAuthenticated(res.session, true)
  }

  const handleStartRegistration = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setResendMessage(null)

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }
    if (!EMAIL_RE.test(regEmail.trim())) {
      setError('Please enter a valid email address.')
      return
    }
    if (strength.score < 2) {
      setError('Choose a stronger password (at least 8 characters with mixed letters and numbers).')
      return
    }
    if (regPassword !== confirmPassword) {
      setError('Passwords do not match. Please double-check.')
      return
    }
    if (!acceptedTerms) {
      setError('Please confirm that you understand how your account is stored.')
      return
    }

    if (!health) {
      handleCreateOfflineAccount()
      return
    }

    const ok = await requestCodeFromServer()
    if (ok) setRegStep(2)
  }

  const handleVerifyAndCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setResendMessage(null)

    const cleaned = codeInput.replace(/\D/g, '')
    if (codeExpirySeconds <= 0) {
      setError('This verification code expired. Tap "Send new code" to generate a fresh one.')
      return
    }
    if (cleaned.length !== 6) {
      setError('Please enter the 6-digit verification code.')
      return
    }

    setSubmitting(true)
    try {
      const result = await registerWithBackend({
        name: fullName,
        email: regEmail,
        password: regPassword,
        neighbourhood,
        role,
        code: cleaned,
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onAuthenticated(result.session, true)
    } finally {
      setSubmitting(false)
    }
  }

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${m}:${String(s).padStart(2, '0')}`
  }

  const strengthColor =
    strength.score <= 1
      ? 'var(--bad)'
      : strength.score === 2
        ? 'var(--warn)'
        : strength.score === 3
          ? 'var(--info)'
          : 'var(--good)'

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      <a href="#auth-card" className="skip-link">
        Skip to sign in form
      </a>

      {/* Minimal Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between safe-pt">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm">
            <Accessibility className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="leading-none">
            <div className="text-base sm:text-lg font-extrabold tracking-tight">Accessly</div>
            <div className="text-[10px] font-semibold text-[var(--text-subtle)] mt-0.5">
              Source-Verified Access
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenA11y}
          aria-label={`Open accessibility tools${activeA11yCount > 0 ? `, ${activeA11yCount} active` : ''}`}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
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
      </header>

      {/* Main Split Layout */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-8 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left Hero / Trust Column */}
          <section
            aria-label="About Accessly source authentication"
            className="hidden lg:flex lg:col-span-6 flex-col justify-between rounded-[2rem] p-8 xl:p-10 text-white relative overflow-hidden shadow-[var(--shadow-card)]"
            style={{
              background:
                'linear-gradient(140deg, #093f3b 0%, #0f6e66 52%, #188e82 100%)',
            }}
          >
            <div
              className="absolute -right-24 -top-20 w-80 h-80 rounded-full border border-white/15 pointer-events-none"
              aria-hidden="true"
            />
            <div
              className="absolute -left-16 -bottom-24 w-72 h-72 rounded-full bg-[#7de2d1]/15 blur-3xl pointer-events-none"
              aria-hidden="true"
            />

            <div className="relative space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/14 backdrop-blur-sm border border-white/15 text-xs font-bold">
                <ShieldCheck className="w-4 h-4 text-[#7de2d1]" aria-hidden="true" />
                <span>Trusted Local Source Authentication</span>
              </div>

              <h1 className="text-3xl xl:text-[2.5rem] font-extrabold tracking-tight leading-[1.15]">
                Every voice counts. Every check-in is verified.
              </h1>

              <p className="text-sm xl:text-base text-white/85 leading-relaxed max-w-lg">
                Sign in or create a free neighbour profile to save accessible routes, log community check-ins, and keep local barrier alerts trustworthy.
              </p>

              <div className="space-y-3 pt-3">
                <TrustRow
                  icon={<KeyRound className="w-4 h-4 text-[#7de2d1]" />}
                  title="Server-Side PBKDF2-SHA-256 Hashing"
                  desc="Passwords are salted and hashed on the Node.js API server (100,000 iterations) and compared with timingSafeEqual."
                />
                <TrustRow
                  icon={<Database className="w-4 h-4 text-[#7de2d1]" />}
                  title="Persistent SQLite Database"
                  desc="Users, verified OTP codes, active sessions, lockouts, and security audit logs persist in server/data/accessly.db."
                />
                <TrustRow
                  icon={<Fingerprint className="w-4 h-4 text-[#7de2d1]" />}
                  title="HttpOnly Origin-Bound Sessions"
                  desc={`Sessions are stored as HttpOnly cookies with cryptographic nonces tied to ${origin}.`}
                />
              </div>
            </div>

            <div className="relative mt-8 pt-5 border-t border-white/15 flex items-center justify-between gap-4 text-xs text-white/80">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Lock className="w-3.5 h-3.5 text-[#7de2d1]" />
                {health ? `SQLite connected · ${health.usersCount} users` : 'Waiting for API server'}
              </span>
              <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-black/20 truncate max-w-[200px]">
                {origin}
              </span>
            </div>
          </section>

          {/* Right Interactive Auth Card */}
          <section
            id="auth-card"
            aria-label={mode === 'login' ? 'Sign in to Accessly' : 'Create an Accessly account'}
            className="lg:col-span-6 flex items-center justify-center"
          >
            <div className="w-full max-w-md app-card rounded-[2rem] p-6 sm:p-8 space-y-5 animate-pop-in">
              {/* Mobile Intro Header */}
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {mode === 'login'
                    ? 'Welcome Back'
                    : regStep === 1
                      ? 'Join the Community'
                      : 'Verify Your Source'}
                </div>
                <h2 className="text-2xl sm:text-[1.7rem] font-extrabold tracking-tight leading-tight">
                  {mode === 'login'
                    ? 'Sign in to Accessly'
                    : regStep === 1
                      ? 'Create your account'
                      : 'Confirm verification code'}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                  {mode === 'login'
                    ? 'Access your saved routes, check-ins, and verified profile.'
                    : regStep === 1
                      ? 'Free forever, private to this device, and accessible to everyone.'
                      : 'Enter the 6-digit source verification code to activate your account.'}
                </p>
              </div>

              {/* Live Backend Connection Indicator */}
              {healthChecked && (
                <div
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[11px] font-bold border ${
                    health
                      ? 'bg-[var(--good-soft)] text-[var(--good)] border-transparent'
                      : 'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 shrink-0" />
                    {health
                      ? `Backend connected · SQLite (${health.usersCount} accounts)`
                      : 'Demo / Offline Mode — works locally without server'}
                  </span>
                  {!health && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onAuthenticated(loginOfflineDemo('user'), false)}
                        className="px-2 py-0.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[10px] font-extrabold cursor-pointer"
                      >
                        Enter Demo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void checkBackendHealth().then(setHealth)
                        }}
                        className="underline cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Mode Switcher */}
              {regStep === 1 && (
                <div
                  role="tablist"
                  aria-label="Authentication mode"
                  className="grid grid-cols-2 p-1 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'login'}
                    onClick={() => switchMode('login')}
                    className={`py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'register'}
                    onClick={() => switchMode('register')}
                    className={`py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                      mode === 'register'
                        ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              )}

              {/* Error Alert */}
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] text-xs sm:text-sm font-semibold"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* Resend Info */}
              {resendMessage && (
                <div
                  role="status"
                  className="flex items-center gap-2 p-3 rounded-2xl bg-[var(--good-soft)] text-[var(--good)] text-xs font-bold"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{resendMessage}</span>
                </div>
              )}

              {/* LOGIN FORM */}
              {mode === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                  <div>
                    <label htmlFor="login-email" className="block text-xs font-bold mb-1.5">
                      Email address
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="you@example.org"
                        className="w-full pl-10 pr-3.5 py-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-bold mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-11 py-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-[var(--text-subtle)] hover:text-[var(--text)] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded accent-[var(--accent)]"
                      />
                      Keep me signed in (7 days)
                    </label>

                    <button
                      type="button"
                      onClick={() => handleFillDemo('user')}
                      className="text-xs font-bold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Use demo account
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || lockSeconds > 0}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {lockSeconds > 0
                      ? `Locked (${lockSeconds}s)`
                      : submitting
                        ? 'Verifying credentials...'
                        : 'Sign In Securely'}
                    {!submitting && lockSeconds <= 0 && <ArrowRight className="w-4 h-4" />}
                  </button>

                  {/* Demo helper boxes */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleFillDemo('user')}
                      className="p-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] hover:border-[var(--accent)]/55 text-left transition-colors cursor-pointer"
                    >
                      <div className="text-[11px] font-extrabold text-[var(--accent)]">
                        Fill User Demo
                      </div>
                      <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {DEMO_ACCOUNT.email}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFillDemo('admin')}
                      className="p-3 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] hover:border-[var(--text)]/45 text-left transition-colors cursor-pointer"
                    >
                      <div className="text-[11px] font-extrabold text-[var(--text)] flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--info)]" />
                        Fill Admin Demo
                      </div>
                      <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                        {DEMO_ADMIN_ACCOUNT.email}
                      </div>
                    </button>
                  </div>
                </form>
              )}

              {/* REGISTER STEP 1 */}
              {mode === 'register' && regStep === 1 && (
                <form onSubmit={handleStartRegistration} className="space-y-3.5" noValidate>
                  <div>
                    <label htmlFor="reg-name" className="block text-xs font-bold mb-1.5">
                      Full name
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g., Samira Patel"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-email" className="block text-xs font-bold mb-1.5">
                      Email address
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-email"
                        type="email"
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="samira@example.org"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="reg-area" className="block text-xs font-bold mb-1.5">
                        Neighbourhood
                      </label>
                      <div className="relative">
                        <MapPin
                          className="w-4 h-4 text-[var(--text-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <select
                          id="reg-area"
                          value={neighbourhood}
                          onChange={(e) => setNeighbourhood(e.target.value)}
                          className="w-full pl-9 pr-3 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                        >
                          {NEIGHBOURHOODS.filter((n) => n !== 'All Areas').map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="reg-role" className="block text-xs font-bold mb-1.5">
                        Community role
                      </label>
                      <select
                        id="reg-role"
                        value={role}
                        onChange={(e) => setRole(e.target.value as MemberRole)}
                        className="w-full px-3 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-password" className="block text-xs font-bold mb-1.5">
                      Create password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full pl-10 pr-11 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-[var(--text-subtle)] hover:text-[var(--text)] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Strength meter */}
                    {regPassword && (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[var(--text-muted)]">Password strength</span>
                          <span style={{ color: strengthColor }}>{strength.label}</span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((bar) => (
                            <div
                              key={bar}
                              className="h-1.5 rounded-full transition-colors"
                              style={{
                                backgroundColor:
                                  strength.score >= bar ? strengthColor : 'var(--border)',
                              }}
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[10.5px] font-semibold">
                          <ReqChip met={strength.checks.length} label="8+ chars" />
                          <ReqChip met={strength.checks.upper && strength.checks.lower} label="Aa case" />
                          <ReqChip met={strength.checks.number} label="Number" />
                          <ReqChip met={strength.checks.symbol} label="Symbol" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label htmlFor="reg-confirm" className="block text-xs font-bold mb-1.5">
                      Confirm password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[var(--text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reg-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full pl-10 pr-11 py-2.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm font-medium focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                        aria-pressed={showConfirm}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl text-[var(--text-subtle)] hover:text-[var(--text)] cursor-pointer"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer pt-0.5 select-none">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="w-4 h-4 rounded accent-[var(--accent)] mt-0.5 shrink-0"
                    />
                    <span className="leading-snug">
                      I understand my credentials are hashed on the backend server (PBKDF2-SHA-256) and saved in the SQLite database.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting
                      ? 'Requesting code...'
                      : health
                        ? 'Continue to Verification'
                        : 'Create Account (Offline Mode)'}
                    {!submitting && <ArrowRight className="w-4 h-4" />}
                  </button>

                  {health && (
                    <button
                      type="button"
                      onClick={handleCreateOfflineAccount}
                      className="w-full py-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
                    >
                      Skip verification &amp; create local Demo/Offline account
                    </button>
                  )}
                </form>
              )}

              {/* REGISTER STEP 2: SOURCE VERIFICATION CODE */}
              {mode === 'register' && regStep === 2 && (
                <form onSubmit={handleVerifyAndCreate} className="space-y-4 animate-slide-up" noValidate>
                  <div className="p-4 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/35 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--accent)]">
                        <ShieldCheck className="w-4 h-4" />
                        Source Verification Code
                      </span>
                      <span className="text-[11px] font-bold text-[var(--text-muted)]">
                        {codeExpirySeconds > 0 ? `Expires ${formatTimer(codeExpirySeconds)}` : 'Expired'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      Stored in SQLite for <strong>{regEmail}</strong> (also logged in the server terminal; no SMTP configured):
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span
                        aria-label={`Generated verification code ${generatedCode.split('').join(' ')}`}
                        className="font-mono text-2xl font-extrabold tracking-[0.28em] text-[var(--text)] bg-[var(--surface)] px-4 py-2 rounded-xl border border-[var(--border)]"
                      >
                        {generatedCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCodeInput(generatedCode)}
                        className="px-3 py-2 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-bold hover:bg-[var(--accent-hover)] cursor-pointer shrink-0"
                      >
                        Auto-fill
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="otp-input" className="block text-xs font-bold mb-1.5">
                      Enter 6-digit verification code
                    </label>
                    <input
                      id="otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••••"
                      className="w-full text-center font-mono text-xl font-extrabold tracking-[0.35em] px-4 py-3.5 rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setRegStep(1)
                        setError(null)
                        setResendMessage(null)
                      }}
                      className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Edit details
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={async () => {
                        setError(null)
                        const ok = await requestCodeFromServer()
                        if (ok) setResendMessage('Fresh verification code saved in database.')
                      }}
                      className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Send new code
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-extrabold hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {submitting ? 'Creating encrypted account...' : 'Verify & Create Account'}
                  </button>
                </form>
              )}

              {/* Source Integrity Pill + Guest Escape */}
              <div className="pt-3 border-t border-[var(--border)] space-y-3">
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[var(--text-subtle)]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--good)] shrink-0" />
                  <span className="truncate">
                    Source origin verified: <strong className="font-mono">{origin}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onContinueAsGuest}
                  className="w-full py-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                >
                  Continue as Guest (Explore without signing in)
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}

function TrustRow({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode
  title: string
  desc: string
}) {
  return (
    <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/10 border border-white/12">
      <div className="w-9 h-9 rounded-xl bg-white/12 flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div>
        <div className="text-sm font-extrabold leading-snug">{title}</div>
        <p className="text-xs text-white/80 mt-0.5 leading-relaxed">{desc}</p>
      </div>
    </div>
  )
}

function ReqChip({ met, label }: { met: boolean; label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1"
      style={{ color: met ? 'var(--good)' : 'var(--text-subtle)' }}
    >
      <Check className="w-3 h-3" strokeWidth={3} />
      {label}
    </span>
  )
}
