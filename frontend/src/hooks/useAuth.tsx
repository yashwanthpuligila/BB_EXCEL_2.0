import React, { createContext, useContext, useEffect, useState } from 'react'
import type { User } from '@/types'
import { authApi } from '@/services/api'
import { toast } from 'sonner'

interface AuthContextType {
  user: User | null
  loading: boolean
  googleClientId: string
  isGoogleConfigured: boolean
  loginWithGoogle: (idToken: string, rememberMe?: boolean) => Promise<User>
  loginLocal: (username: string, password: string, rememberMe?: boolean) => Promise<User>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [googleClientId, setGoogleClientId] = useState<string>(
    import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
  )
  const [isGoogleConfigured, setIsGoogleConfigured] = useState<boolean>(
    Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)
  )

  const refreshUser = async () => {
    try {
      const me = await authApi.getMe()
      setUser(me)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    console.info('[Auth Diagnostics] AuthProvider initialized at origin:', window.location.origin)
    refreshUser()

    authApi.getAuthConfig()
      .then((cfg) => {
        const activeId = cfg.google_client_id || import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
        setGoogleClientId(activeId)
        setIsGoogleConfigured(Boolean(activeId))
        if (activeId) {
          console.info(`[Auth Diagnostics] Google Client ID loaded: ${activeId.substring(0, 16)}...`)
        } else {
          console.info('[Auth Diagnostics] Google Client ID is unconfigured (empty in environment).')
        }
      })
      .catch((err) => {
        console.warn('[Auth Diagnostics] Could not fetch auth config from backend:', err?.message || err)
      })
  }, [])

  const loginWithGoogle = async (idToken: string, rememberMe = true): Promise<User> => {
    try {
      setLoading(true)
      console.info('[Auth Diagnostics] Submitting Google ID token to /api/auth/google...')
      const loggedIn = await authApi.loginWithGoogle(idToken, rememberMe)
      setUser(loggedIn)
      console.info('[Auth Diagnostics] Google authentication succeeded for:', loggedIn.email)
      toast.success(`Welcome back, ${loggedIn.name}!`)
      return loggedIn
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Google sign in failed. Please try again.'
      console.error('[Auth Diagnostics] Google authentication failed:', msg)
      toast.error(msg)
      throw err
    } finally {
      setLoading(false)
    }
  }

  const loginLocal = async (username: string, password: string, rememberMe = true): Promise<User> => {
    try {
      setLoading(true)
      console.info('[Auth Diagnostics] Submitting local credentials to /api/auth/login...')
      const loggedIn = await authApi.loginLocal(username, password, rememberMe)
      setUser(loggedIn)
      console.info('[Auth Diagnostics] Local login succeeded for:', loggedIn.email)
      toast.success(`Welcome back, ${loggedIn.name}!`)
      return loggedIn
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Invalid username or password.'
      console.error('[Auth Diagnostics] Local login failed:', msg)
      toast.error(msg)
      throw err
    } finally {
      setLoading(false)
    }
  }

  const logout = async () => {
    try {
      console.info('[Auth Diagnostics] Logging out user session...')
      await authApi.logout()
      setUser(null)
      toast.info('Signed out successfully.')
    } catch {
      setUser(null)
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        googleClientId,
        isGoogleConfigured,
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
