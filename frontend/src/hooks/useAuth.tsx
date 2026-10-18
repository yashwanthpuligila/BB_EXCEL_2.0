import React, { createContext, useContext, useEffect, useState } from 'react'
import type { User } from '@/types'
import { authApi } from '@/services/api'
import { toast } from 'sonner'

interface AuthContextType {
  user: User | null
  loading: boolean
  loginWithGoogle: (idToken: string, rememberMe?: boolean) => Promise<void>
  loginLocal: (username: string, password: string, rememberMe?: boolean) => Promise<void>
  logout: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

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
    refreshUser()
  }, [])

  const loginWithGoogle = async (idToken: string, rememberMe = true) => {
    try {
      setLoading(true)
      const loggedIn = await authApi.loginWithGoogle(idToken, rememberMe)
      setUser(loggedIn)
      toast.success(`Welcome back, ${loggedIn.name}!`)
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Google sign in failed. Please try again.'
      toast.error(msg)
      throw err
    } finally {
      setLoading(false)
    }
  }

  const loginLocal = async (username: string, password: string, rememberMe = true) => {
    try {
      setLoading(true)
      const loggedIn = await authApi.loginLocal(username, password, rememberMe)
      setUser(loggedIn)
      toast.success(`Welcome back, ${loggedIn.name}!`)
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Invalid username or password.'
      toast.error(msg)
      throw err
    } finally {
      setLoading(false)
    }
  }

  const logout = async () => {
    try {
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
