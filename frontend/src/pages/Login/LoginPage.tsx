import React, { useEffect, useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { useAuth, LoginError } from '@/hooks/useAuth'
import { GoogleSignIn } from '@/components/auth/GoogleSignIn'
import { Spinner } from '@/components/ui/States'
import { BUILD_INFO, BUILD_LABEL } from '@/lib/buildInfo'

type Pending = 'local' | 'google' | null

export const LoginPage: React.FC = () => {
  const navigate = useNavigate()
  const { loginLocal, loginWithGoogle, user, googleStatus, googleClientId } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [pending, setPending] = useState<Pending>(null)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({})
  const ids = { email: useId(), password: useId(), error: useId() }

  // Redirect if already signed in
  useEffect(() => {
    if (user) navigate('/dashboard', { replace: true })
  }, [user, navigate])

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (pending) return
    const nextErrors: typeof fieldErrors = {}
    if (!email.trim()) nextErrors.email = 'Enter your email address.'
    if (!password) nextErrors.password = 'Enter your password.'
    setFieldErrors(nextErrors)
    setError('')
    if (nextErrors.email || nextErrors.password) {
      document.getElementById(nextErrors.email ? ids.email : ids.password)?.focus()
      return
    }

    setPending('local')
    try {
      await loginLocal(email.trim(), password, rememberMe)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err instanceof LoginError ? err.message : 'Sign-in failed. Please try again.')
      setPending(null)
    }
  }

  const handleGoogleCredential = async (credential: string) => {
    if (pending) return
    setError('')
    setPending('google')
    try {
      await loginWithGoogle(credential, rememberMe)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(err instanceof LoginError ? err.message : 'Google sign-in failed. Please try again.')
      setPending(null)
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-canvas p-0 sm:p-5 flex items-center justify-center">
      <div className="w-full max-w-[1400px] min-h-full sm:min-h-0 lg:h-[min(860px,calc(100vh-40px))] bg-surface sm:rounded-[28px] overflow-hidden shadow-2xl flex border border-line relative">
        {/* Left Column: Sign In Form */}
        <main className="w-full lg:w-1/2 px-6 py-10 sm:p-12 lg:p-16 flex flex-col justify-between gap-10 overflow-y-auto">
          <div>
            {/* Brand */}
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt=""
                className="w-11 h-11 rounded-xl object-contain shadow-sm border border-line bg-white flex-shrink-0"
              />
              <div className="flex flex-col">
                <span className="font-extrabold text-[17px] text-ink tracking-tight leading-none">BB_EXCEL</span>
                <span className="text-[11px] font-medium text-ink-muted tracking-tight mt-1">
                  Sri Laxmi Gayatri Traders
                </span>
              </div>
            </div>

            <div className="mt-12 lg:mt-20">
              <h1 className="text-[28px] sm:text-[32px] font-bold text-ink tracking-tight">Welcome back</h1>
              <p className="text-[14px] text-ink-muted mt-1.5">Sign in to open your business workspace.</p>
            </div>

            <form
              onSubmit={handleLocalSubmit}
              noValidate
              aria-describedby={error ? ids.error : undefined}
              className="mt-8 flex flex-col gap-5 max-w-[440px]"
            >
              {error && (
                <div
                  id={ids.error}
                  role="alert"
                  className="rounded-[12px] border border-danger-line bg-danger-soft px-3.5 py-3 text-[13px] text-danger-ink flex gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* Email */}
              <div className="flex flex-col">
                <label htmlFor={ids.email} className="field-label">
                  Email
                </label>
                <div className="relative">
                  <input
                    id={ids.email}
                    type="email"
                    autoComplete="username"
                    autoFocus
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined }))
                    }}
                    aria-invalid={fieldErrors.email ? true : undefined}
                    aria-describedby={fieldErrors.email ? `${ids.email}-err` : undefined}
                    placeholder="you@example.com"
                    className="field-input h-[46px] pr-10"
                  />
                  <Mail className="w-4 h-4 text-ink-faint absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                </div>
                {fieldErrors.email && (
                  <p id={`${ids.email}-err`} className="field-error">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="flex flex-col">
                <div className="flex justify-between items-center">
                  <label htmlFor={ids.password} className="field-label">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-controls={ids.password}
                    aria-pressed={showPassword}
                    className="mb-1.5 text-[12px] font-semibold text-primary-accent hover:underline inline-flex items-center gap-1 rounded"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                    {showPassword ? 'Hide password' : 'Show password'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    id={ids.password}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined }))
                    }}
                    aria-invalid={fieldErrors.password ? true : undefined}
                    aria-describedby={fieldErrors.password ? `${ids.password}-err` : undefined}
                    className="field-input h-[46px] pr-10"
                  />
                  <Lock className="w-4 h-4 text-ink-faint absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                </div>
                {fieldErrors.password && (
                  <p id={`${ids.password}-err`} className="field-error">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] pt-1">
                <label className="flex items-center gap-2 text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-line-hover accent-primary cursor-pointer"
                  />
                  <span>Keep me signed in</span>
                </label>
                <span className="text-[12px] text-ink-muted">Forgot it? Ask your administrator to reset it.</span>
              </div>

              <button
                type="submit"
                disabled={pending !== null}
                aria-busy={pending === 'local'}
                className="btn-primary mt-1 w-full h-[48px] text-[15px] shadow-lg shadow-primary/30"
              >
                {pending === 'local' ? (
                  <>
                    <Spinner className="w-4 h-4 border-white border-t-transparent" label="Signing in" />
                    <span aria-hidden="true">Signing in…</span>
                  </>
                ) : (
                  'Sign in'
                )}
              </button>

              <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-ink-muted" aria-hidden="true">
                <span className="h-px flex-1 bg-surface-strong" />
                or
                <span className="h-px flex-1 bg-surface-strong" />
              </div>

              <GoogleSignIn
                status={googleStatus}
                clientId={googleClientId}
                busy={pending === 'google'}
                disabled={pending === 'local'}
                onCredential={handleGoogleCredential}
                onError={setError}
                onStart={() => setError('')}
              />
            </form>
          </div>

          <p className="text-[12px] text-ink-muted">Your business records stay in your own BB_EXL database.</p>
          <p className="text-[11px] text-ink-muted" data-testid="login-build">
            BB_EXCEL {BUILD_LABEL} · {BUILD_INFO.release ? 'Release build' : 'Local build'}
          </p>
        </main>

        {/* Right Column: Hero Banner */}
        <div
          className="hidden lg:flex w-1/2 m-5 rounded-[24px] p-12 text-white flex-col justify-between relative overflow-hidden brand-gradient"
          aria-hidden="true"
        >
          {/* Subtle background glow */}
          <div className="absolute -right-20 -bottom-20 w-96 h-96 rounded-full bg-white/10 blur-3xl pointer-events-none"></div>

          <div>
            <h2 className="text-[34px] font-bold leading-tight tracking-tight">
              Billing, customers and<br />stock in one place.
            </h2>
            <p className="text-[14px] text-white/80 mt-3 leading-relaxed max-w-md">
              Create A4 tax invoices, track every customer and back up your data with one click.
            </p>
          </div>

          {/* Floating UI Preview Cards matching light-login.svg */}
          <div className="flex flex-col gap-6 relative z-10 pb-8">
            {/* Preview Card 1: Revenue widget */}
            <div className="w-[340px] bg-surface rounded-[16px] p-5 text-ink shadow-xl border border-line interactive-card">
              <span className="text-[12px] font-medium text-ink-muted">Total revenue</span>
              <div className="text-[30px] font-bold text-ink mt-1 tracking-tight font-mono">
                ₹46,620
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-[10px] font-semibold bg-success-soft text-success-ink border border-success/15 font-mono">
                  ▲ 2 invoice days
                </span>
                {/* Mini SVG Trend Line */}
                <svg className="w-24 h-6" viewBox="0 0 100 24" fill="none">
                  <path
                    d="M5 20 L30 5 L55 16 L75 22 L95 22"
                    className="stroke-primary"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Preview Card 2: Invoice preview widget */}
            <div className="w-[340px] bg-surface rounded-[16px] p-4 text-ink shadow-xl border border-line ml-auto interactive-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-warning-soft flex items-center justify-center font-bold text-[12px] text-ink">
                    S
                  </div>
                  <div>
                    <div className="font-semibold text-[13px] text-ink">sri laxmi</div>
                    <div className="text-[10px] text-ink-faint font-mono">INV-20260914-150742-001</div>
                  </div>
                </div>
                <div className="font-bold text-[14px] text-ink font-mono">₹12,000.00</div>
              </div>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-line">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-primary-soft text-primary-accent font-mono">
                  Current
                </span>
                <span className="text-[10px] text-ink-faint font-mono">14 Sep 2026</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
