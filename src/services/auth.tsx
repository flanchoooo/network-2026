import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from './api'
const AuthContext = createContext(api.snapshot())
export function AuthProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(api.subscribe, api.snapshot)
  const cache = useQueryClient()
  useEffect(() => {
    api.connectTabs()
    void api.restore()
  }, [])
  useEffect(() => {
    if (state.status === 'guest') {
      void cache.cancelQueries()
      cache.clear()
    }
  }, [state.status, cache])
  useEffect(() => {
    if (state.status !== 'authenticated') return
    const sync = () => {
      if (document.visibilityState === 'visible') void api.syncUser().catch(() => undefined)
    }
    window.addEventListener('focus', sync)
    const timer = setInterval(sync, 30000)
    return () => {
      window.removeEventListener('focus', sync)
      clearInterval(timer)
    }
  }, [state.status])
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}
export const useAuth = () => useContext(AuthContext)
