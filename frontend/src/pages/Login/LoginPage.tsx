import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, User as UserIcon } from 'lucide-react'
import { GoogleLogin } from '@react-oauth/google'
import { useAuth } from '@/hooks/useAuth'
import { toast } from 'sonner'

export const LoginPage: React.FC = () => {
  const navigate = useNavigate()
  const { loginLocal, loginWithGoogle, user, isGoogleConfigured, googleClientId } = useAuth()

  const [username, setUsername] = useState('admin@srilaxmigayatritraders.com')
  const [password, setPassword] = useState('admin123')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [isLoading, setIsLoading] = useState(false)

  // Redirect if already logged in
  React.useEffect(() => {
    if (user) {
      navigate('/dashboard')
    }
  }, [user, navigate])

  const handleLocalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username || !password) {
      toast.error('Please enter both username and password.')
      return
    }

    try {
      setIsLoading(true)
      await loginLocal(username, password, rememberMe)
      navigate('/dashboard')
    } catch {
      // Error handled in useAuth
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleSuccess = async (credentialResponse: any) => {
    console.info('[Auth Diagnostics] Google credential received from popup at origin:', window.location.origin)
    if (!credentialResponse?.credential) {
      console.error('[Auth Diagnostics] Missing credential in Google response.')
      toast.error('Google Sign-In failed: No credential returned from Google.')
      return
    }

    try {
      setIsLoading(true)
      await loginWithGoogle(credentialResponse.credential, rememberMe)
      navigate('/dashboard')
    } catch {
      // Error handled in useAuth
    } finally {
      setIsLoading(false)
    }
  }

  const handleGoogleError = () => {
    console.error('[Auth Diagnostics] Google Sign-In prompt or popup failed/cancelled at origin:', window.location.origin)
    toast.error('Google Sign-In failed or popup was closed. Please try again.')
  }

  const handleUnconfiguredGoogleClick = () => {
    console.info('[Auth Diagnostics] Google Sign-In button clicked at origin:', window.location.origin)
    console.warn('[Auth Diagnostics] GOOGLE_CLIENT_ID is not configured in environment.')
    toast.warning(
      'Google Sign-In requires configuring GOOGLE_CLIENT_ID in %LOCALAPPDATA%\\BB_EXL\\.env or your environment.',
      { duration: 6000 }
    )
  }

  return (
    <div className="min-h-screen bg-[#E9EBF0] p-5 flex items-center justify-center">
      <div className="w-full max-w-[1400px] h-[860px] bg-white rounded-[28px] overflow-hidden shadow-2xl flex border border-[#EEF0F4] relative">
        {/* Left Column: Sign In Form */}
        <div className="w-1/2 p-16 flex flex-col justify-between">
          <div>
            {/* Brand Logo Header */}
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="BB_EXCEL"
                className="w-11 h-11 rounded-xl object-contain shadow-sm border border-slate-100 flex-shrink-0"
              />
              <div className="flex flex-col">
                <span className="font-extrabold text-[17px] text-[#111827] tracking-tight leading-none">
                  BB_EXCEL
                </span>
                <span className="text-[11px] font-medium text-[#6B7280] tracking-tight mt-1">
                  Sri Laxmi Gayatri Traders
                </span>
              </div>
            </div>

            {/* Title & Subtitle */}
            <div className="mt-20">
              <h1 className="text-[32px] font-bold text-[#111827] tracking-tight">Welcome back</h1>
              <p className="text-[14px] text-[#6B7280] mt-1.5">
                Sign in to open your business workspace.
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleLocalSubmit} className="mt-8 flex flex-col gap-5 max-w-[440px]">
              {/* Username Input */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-semibold text-[#111827]">Username</label>
                <div className="relative">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    className="w-full h-[45px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all"
                  />
                  <UserIcon className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* Password Input */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-[12px] font-semibold text-[#111827]">Password</label>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="text-[12px] font-semibold text-[#2F66F6] hover:underline inline-flex items-center gap-1"
                  >
                    {showPassword ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full h-[45px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all"
                  />
                  <Lock className="w-4 h-4 text-[#9CA3AF] absolute right-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* Remember me & Forgot Password */}
              <div className="flex items-center justify-between text-[13px] pt-1">
                <label className="flex items-center gap-2 text-[#111827] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-[#2F66F6] focus:ring-[#2F66F6] cursor-pointer"
                  />
                  <span>Keep me signed in</span>
                </label>
                <a href="#forgot" className="text-[#2F66F6] font-semibold hover:underline">
                  Forgot password?
                </a>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="mt-2 w-full h-[48px] bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white font-semibold text-[15px] rounded-full transition-all shadow-[0_10px_25px_-5px_rgba(47,102,246,0.35)] flex items-center justify-center disabled:opacity-60 btn-press cursor-pointer"
              >
                {isLoading ? 'Signing in…' : 'Sign in'}
              </button>

              {/* Google Sign In Flow */}
              <div className="flex flex-col gap-2 pt-1 items-center">
                {isGoogleConfigured && googleClientId ? (
                  <div className="w-full flex justify-center min-h-[44px]">
                    <GoogleLogin
                      onSuccess={handleGoogleSuccess}
                      onError={handleGoogleError}
                      useOneTap={false}
                      theme="outline"
                      size="large"
                      shape="pill"
                      width="380"
                      text="signin_with"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleUnconfiguredGoogleClick}
                    className="w-full h-[48px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] text-[#111827] font-semibold text-[14px] rounded-full transition-all flex items-center justify-center gap-3 shadow-xs btn-press cursor-pointer hover:border-[#9CA3AF]"
                  >
                    {/* Google 'G' SVG Logo */}
                    <svg className="w-5 h-5" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>Log in with Google</span>
                  </button>
                )}
                {/* Diagnostic origin label for clarity in packaged desktop mode */}
                <div className="text-[11px] text-[#9CA3AF] text-center pt-0.5">
                  Origin: <code className="font-mono text-[10px] text-[#6B7280]">{window.location.origin}</code>
                </div>
              </div>
            </form>
          </div>

          {/* Footer security note */}
          <div className="text-[12px] text-[#6B7280]">
            Your data stays securely on this local PostgreSQL system.
          </div>
        </div>

        {/* Right Column: Hero Banner */}
        <div
          className="w-1/2 m-5 rounded-[24px] p-12 text-white flex flex-col justify-between relative overflow-hidden"
          style={{ background: 'linear-gradient(135deg, #1B2559 0%, #2F66F6 100%)' }}
        >
          {/* Subtle background glow */}
          <div className="absolute -right-20 -bottom-20 w-96 h-96 rounded-full bg-blue-400/20 blur-3xl pointer-events-none"></div>

          <div>
            <h2 className="text-[34px] font-bold leading-tight tracking-tight">
              Billing, customers and<br />stock in one place.
            </h2>
            <p className="text-[14px] text-[#C7D2FE] mt-3 leading-relaxed max-w-md">
              Create A4 tax invoices, track every customer and back up your data with one click.
            </p>
          </div>

          {/* Floating UI Preview Cards matching light-login.svg */}
          <div className="flex flex-col gap-6 relative z-10 pb-8">
            {/* Preview Card 1: Revenue widget */}
            <div className="w-[340px] bg-white rounded-[16px] p-5 text-[#111827] shadow-xl border border-[#EEF0F4] interactive-card">
              <span className="text-[12px] font-medium text-[#6B7280]">Total revenue</span>
              <div className="text-[30px] font-bold text-[#111827] mt-1 tracking-tight font-mono">
                ₹46,620
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full text-[10px] font-semibold bg-[#E6F6EC] text-[#16A34A] border border-[#16A34A]/15 font-mono">
                  ▲ 2 invoice days
                </span>
                {/* Mini SVG Trend Line */}
                <svg className="w-24 h-6" viewBox="0 0 100 24" fill="none">
                  <path
                    d="M5 20 L30 5 L55 16 L75 22 L95 22"
                    stroke="#2F66F6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>

            {/* Preview Card 2: Invoice preview widget */}
            <div className="w-[340px] bg-white rounded-[16px] p-4 text-[#111827] shadow-xl border border-[#EEF0F4] ml-auto interactive-card">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#FDE7D7] flex items-center justify-center font-bold text-[12px] text-[#111827]">
                    S
                  </div>
                  <div>
                    <div className="font-semibold text-[13px] text-[#111827]">sri laxmi</div>
                    <div className="text-[10px] text-[#9CA3AF] font-mono">INV-20260914-150742-001</div>
                  </div>
                </div>
                <div className="font-bold text-[14px] text-[#111827] font-mono">₹12,000.00</div>
              </div>
              <div className="flex items-center justify-between mt-3 pt-2 border-t border-[#EEF0F4]">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#EAF1FF] text-[#2F66F6] font-mono">
                  Current
                </span>
                <span className="text-[10px] text-[#9CA3AF] font-mono">14 Sep 2026</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
