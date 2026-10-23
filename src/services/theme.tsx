import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
type Mode = 'light' | 'dark' | 'system'
type Accent = 'green' | 'teal' | 'blue'
interface Theme {
  mode: Mode
  accent: Accent
}
function initial(): Theme {
  try {
    const t = JSON.parse(localStorage.getItem('network-theme') ?? '{}') as Partial<Theme>
    return {
      mode: ['light', 'dark', 'system'].includes(t.mode ?? '') ? t.mode! : 'system',
      accent: ['green', 'teal', 'blue'].includes(t.accent ?? '') ? t.accent! : 'green',
    }
  } catch {
    return { mode: 'system', accent: 'green' }
  }
}
const Context = createContext<{ theme: Theme; setTheme: (theme: Theme) => void }>({
  theme: initial(),
  setTheme: () => {},
})
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(initial)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      document.documentElement.dataset.theme =
        theme.mode === 'system' ? (media.matches ? 'dark' : 'light') : theme.mode
      document.documentElement.dataset.accent = theme.accent
    }
    apply()
    media.addEventListener('change', apply)
    try {
      localStorage.setItem('network-theme', JSON.stringify(theme))
    } catch {
      /* Preference is optional. */
    }
    return () => media.removeEventListener('change', apply)
  }, [theme])
  return <Context.Provider value={{ theme, setTheme }}>{children}</Context.Provider>
}
export const useTheme = () => useContext(Context)
