import React from 'react'

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'invoice-detective-theme'

type ThemeContextValue = {
  preference: ThemePreference
  resolvedTheme: ResolvedTheme
  setPreference: (next: ThemePreference, options?: { markUserSelected?: boolean }) => void
  syncFromServer: (serverAppearance: ThemePreference) => void
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null)

function readStoredPreference(): ThemePreference | null {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // ignore storage errors
  }
  return null
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = React.useState<ThemePreference>(() => readStoredPreference() ?? 'dark')
  const [systemTheme, setSystemTheme] = React.useState<ResolvedTheme>(getSystemTheme)
  const userToggledRef = React.useRef<boolean>(readStoredPreference() !== null)

  const resolvedTheme: ResolvedTheme = preference === 'system' ? systemTheme : preference

  React.useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemTheme(media.matches ? 'dark' : 'light')
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  React.useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.style.colorScheme = resolvedTheme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', resolvedTheme === 'dark' ? '#060a10' : '#f7f9f8')
    }
  }, [resolvedTheme])

  const setPreference = React.useCallback((next: ThemePreference, options?: { markUserSelected?: boolean }) => {
    setPreferenceState(next)
    if (options?.markUserSelected !== false) {
      userToggledRef.current = true
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }, [])

  const syncFromServer = React.useCallback((serverAppearance: ThemePreference) => {
    if (!userToggledRef.current) {
      setPreferenceState(serverAppearance)
      try {
        localStorage.setItem(THEME_STORAGE_KEY, serverAppearance)
      } catch {
        // ignore storage errors
      }
    }
  }, [])

  const value = React.useMemo(
    () => ({ preference, resolvedTheme, setPreference, syncFromServer }),
    [preference, resolvedTheme, setPreference, syncFromServer],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
