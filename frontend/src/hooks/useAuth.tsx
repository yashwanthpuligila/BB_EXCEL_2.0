import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { User } from '@/types'
import { authApi } from '@/services/api'
import { getApiErrorMessage } from '@/lib/errors'
import { toast } from 'sonner'

/**
 * Google Sign-In availability, decided by the backend (the only place the client ID lives):
 * - loading:      still asking the server
 * - ready:        a valid client ID is configured
 * - unconfigured: GOOGLE_CLIENT_ID is not set
 * - invalid:      GOOGLE_CLIENT_ID is set but malformed
 * - unavailable:  the server could not be reached
 */
export type GoogleAuthStatus = 'loading' | 'ready' | 'unconfigured' | 'invalid' | 'unavailable'

interface AuthContextType {
  user: User | null
  loading: boolean
  googleClientId: string
  googleStatus: GoogleAuthStatus
  loginWithGoogle: (idToken: string, rememberMe?: boolean) => Promise<User>
  loginLocal: (username: string, password: string, rememberMe?: boolean) => Promise<User>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

/** Error thrown by the login helpers; `message` is ready to show to the user. */
export class LoginError extends Error {}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [googleClientId, setGoogleClientId] = useState('')
  const [googleStatus, setGoogleStatus] = useState<GoogleAuthStatus>('loading')

  const refreshUser = useCallback(async () => {
    try {
      setUser(await authApi.getMe())
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshUser()

    authApi
      .getAuthConfig()
      .then((cfg) => {
        const id = (cfg.google_client_id || '').trim()
        setGoogleClientId(id)
        if (id) setGoogleStatus('ready')
        else setGoogleStatus(cfg.google_config_problem === 'invalid_client_id' ? 'invalid' : 'unconfigured')
      })
      .catch(() => setGoogleStatus('unavailable'))
  }, [refreshUser])

  const loginWithGoogle = async (idToken: string, rememberMe = true): Promise<User> => {
    try {
      const loggedIn = await authApi.loginWithGoogle(idToken, rememberMe)
      setUser(loggedIn)
      toast.success(`Welcome back, ${loggedIn.name}!`)
      return loggedIn
    } catch (err) {
      throw new LoginError(getApiErrorMessage(err, 'Google sign-in failed. Please try again.'))
    }
  }

  const loginLocal = async (username: string, password: string, rememberMe = true): Promise<User> => {
    try {
      const loggedIn = await authApi.loginLocal(username, password, rememberMe)
      setUser(loggedIn)
      toast.success(`Welcome back, ${loggedIn.name}!`)
      return loggedIn
    } catch (err) {
      throw new LoginError(getApiErrorMessage(err, 'Invalid email or password.'))
    }
  }

  const logout = async () => {
    try {
      await authApi.logout()
      toast.info('Signed out.')
    } catch {
      // The session is cleared locally either way
    } finally {
      setUser(null)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        googleClientId,
        googleStatus,
        loginWithGoogle,
        loginLocal,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
