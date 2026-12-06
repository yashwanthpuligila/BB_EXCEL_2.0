import React, { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react'

/** The user's choice. "system" follows the operating system's light/dark setting. */
export type ThemePreference = 'light' | 'dark' | 'system'
/** What is actually on screen. */
export type ResolvedTheme = 'light' | 'dark'

/** Must match the key read by the inline script in index.html (applies the theme before React loads). */
export const THEME_STORAGE_KEY = 'bb_exl_theme'
const DEFAULT_THEME: ThemePreference = 'dark'
const DARK_QUERY = '(prefers-color-scheme: dark)'

function readStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    // Storage can be unavailable (private mode, locked-down WebView): fall back to the default
  }
  return DEFAULT_THEME
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia?.(DARK_QUERY).matches ? 'dark' : 'light'
}

function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
}

interface ThemeContextValue {
  theme: ThemePreference
  resolvedTheme: ResolvedTheme
  setTheme: (theme: ThemePreference) => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemePreference>(readStoredPreference)
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme)
  const resolvedTheme: ResolvedTheme = theme === 'system' ? system : theme

  // Follow the operating system while in "system" mode
  useEffect(() => {
    const mq = window.matchMedia?.(DARK_QUERY)
    if (!mq) return
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyTheme(resolvedTheme)
  }, [resolvedTheme])

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // Not persisted; the choice still applies for this session
    }
  }, [])

  return <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within a ThemeProvider')
  return context
}

/**
 * Reads colour tokens (CSS variables holding "R G B" channels) for libraries that need
 * plain colour strings, such as chart SVG attributes. Re-reads whenever the theme changes.
 */
export function useThemeColors<K extends string>(tokens: Record<K, string>): Record<K, string> {
  // Re-render when the theme class on <html> changes; the token values follow it
  useSyncExternalStore(subscribeToRootClass, () => document.documentElement.className)
  return readTokens(tokens)
}

function subscribeToRootClass(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

function readTokens<K extends string>(tokens: Record<K, string>): Record<K, string> {
  const style = getComputedStyle(document.documentElement)
  const out = {} as Record<K, string>
  for (const name of Object.keys(tokens) as K[]) {
    const channels = style.getPropertyValue(`--${tokens[name]}`).trim()
    out[name] = channels ? `rgb(${channels})` : 'currentColor'
  }
  return out
}
