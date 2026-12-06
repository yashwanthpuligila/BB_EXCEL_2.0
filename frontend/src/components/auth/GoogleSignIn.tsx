import React, { useEffect, useRef, useState } from 'react'
import { GoogleLogin, GoogleOAuthProvider, useGoogleOAuth } from '@react-oauth/google'
import type { CredentialResponse } from '@react-oauth/google'
import { AlertTriangle, Info, RotateCcw } from 'lucide-react'
import type { GoogleAuthStatus } from '@/hooks/useAuth'
import { useTheme } from '@/hooks/useTheme'
import { Spinner } from '@/components/ui/States'

interface GoogleSignInProps {
  status: GoogleAuthStatus
  clientId: string
  /** True while the credential is being verified by the server */
  busy: boolean
  /** True while another sign-in method is running */
  disabled: boolean
  onCredential: (credential: string) => void
  onError: (message: string) => void
  onStart: () => void
}

const ButtonPlaceholder: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="w-full h-[44px] rounded-full border border-line-strong bg-surface-sunken flex items-center justify-center gap-2 text-[13px] text-ink-muted"
    role="status"
  >
    <Spinner className="w-4 h-4" label={label} />
    <span aria-hidden="true">{label}</span>
  </div>
)

const Note: React.FC<{ tone: 'info' | 'warn'; children: React.ReactNode }> = ({ tone, children }) => (
  <div
    className={
      tone === 'warn'
        ? 'w-full rounded-[12px] border border-warning-line bg-warning-soft px-3.5 py-2.5 text-[12px] text-warning-ink flex gap-2'
        : 'w-full rounded-[12px] border border-line-strong bg-surface-sunken px-3.5 py-2.5 text-[12px] text-ink-secondary flex gap-2'
    }
  >
    {tone === 'warn' ? (
      <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-px" aria-hidden="true" />
    ) : (
      <Info className="w-4 h-4 flex-shrink-0 mt-px" aria-hidden="true" />
    )}
    <div>{children}</div>
  </div>
)

const SetupHelp: React.FC = () => (
  <details className="mt-1.5 text-[11.5px] text-ink-secondary">
    <summary className="cursor-pointer font-semibold text-primary-accent w-fit rounded">Setup help for administrators</summary>
    <p className="mt-1.5 leading-relaxed">
      Set <code className="font-mono text-[11px]">GOOGLE_CLIENT_ID</code> in{' '}
      <code className="font-mono text-[11px]">%LOCALAPPDATA%\BB_EXL\.env</code> and restart BB_EXL. In Google Cloud
      Console, add <code className="font-mono text-[11px]">{window.location.origin}</code> as an authorized
      JavaScript origin for that client ID.
    </p>
  </details>
)

/** Renders the real Google button once Google's script has loaded. */
const GoogleButton: React.FC<Omit<GoogleSignInProps, 'status' | 'clientId'> & { scriptFailed: boolean; onRetry: () => void }> = ({
  busy,
  disabled,
  onCredential,
  onError,
  onStart,
  scriptFailed,
  onRetry,
}) => {
  const { scriptLoadedSuccessfully } = useGoogleOAuth()
  const { resolvedTheme } = useTheme()
  // Ignore duplicate callbacks while a sign-in is already being verified
  const inFlight = useRef(false)
  useEffect(() => {
    inFlight.current = busy
  }, [busy])

  if (scriptFailed) {
    return (
      <Note tone="warn">
        Google Sign-In couldn't load. Check the internet connection, or sign in with your email and password.{' '}
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-semibold text-primary-accent hover:underline">
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          Retry
        </button>
      </Note>
    )
  }
  if (!scriptLoadedSuccessfully) return <ButtonPlaceholder label="Loading Google Sign-In…" />

  const handleSuccess = (res: CredentialResponse) => {
    if (inFlight.current) return
    if (!res.credential) {
      onError('Google did not return a sign-in token. Please try again.')
      return
    }
    inFlight.current = true
    onCredential(res.credential)
  }

  return (
    <div className="relative w-full flex justify-center min-h-[44px]" aria-busy={busy}>
      <div className={disabled || busy ? 'pointer-events-none opacity-50' : undefined} aria-hidden={busy || undefined}>
        <GoogleLogin
          key={resolvedTheme} // Google draws the button once; redraw it when the theme changes
          onSuccess={handleSuccess}
          onError={() =>
            onError('Google sign-in was cancelled or the pop-up was blocked. Allow pop-ups for BB_EXL and try again.')
          }
          click_listener={onStart}
          useOneTap={false}
          theme={resolvedTheme === 'dark' ? 'filled_black' : 'outline'}
          size="large"
          shape="pill"
          width="320"
          text="signin_with"
        />
      </div>
      {busy && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-full bg-surface/85 text-[13px] font-semibold text-ink">
          <Spinner className="w-4 h-4" label="Signing in with Google" />
          <span aria-hidden="true">Signing in with Google…</span>
        </div>
      )}
    </div>
  )
}

/**
 * Google Sign-In section of the login page. Google's script is only loaded when the
 * server reports a valid client ID; otherwise a clear note replaces the button.
 */
export const GoogleSignIn: React.FC<GoogleSignInProps> = ({ status, clientId, ...rest }) => {
  const [scriptFailed, setScriptFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  if (status === 'loading') return <ButtonPlaceholder label="Checking Google Sign-In…" />

  if (status === 'unconfigured') {
    return (
      <Note tone="info">
        Google Sign-In isn't set up on this computer. Sign in with your email and password.
        <SetupHelp />
      </Note>
    )
  }
  if (status === 'invalid') {
    return (
      <Note tone="warn">
        Google Sign-In is turned off because the configured Google client ID isn't valid. Sign in with your email and
        password.
        <SetupHelp />
      </Note>
    )
  }
  if (status === 'unavailable') {
    return <Note tone="warn">Couldn't reach the BB_EXL server to check Google Sign-In. Make sure BB_EXL is running.</Note>
  }

  return (
    <GoogleOAuthProvider
      key={attempt}
      clientId={clientId}
      onScriptLoadError={() => setScriptFailed(true)}
      onScriptLoadSuccess={() => setScriptFailed(false)}
    >
      <GoogleButton
        {...rest}
        scriptFailed={scriptFailed}
        onRetry={() => {
          setScriptFailed(false)
          setAttempt((n) => n + 1)
        }}
      />
    </GoogleOAuthProvider>
  )
}
