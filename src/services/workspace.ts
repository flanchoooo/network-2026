import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import type { Activity, Capabilities, Dashboard, Page, User } from './types'
export function useCapabilities(user: User) {
  return useQuery({
    queryKey: ['capabilities', user.id, user.version, user.role],
    queryFn: ({ signal }) => api.request<Capabilities>('/account/capabilities', { signal }),
    refetchInterval: 30000,
    refetchOnWindowFocus: 'always',
  })
}
export function useDashboard(user: User) {
  return useQuery({
    queryKey: [
      'dashboard',
      user.id,
      user.role,
      user.branch_id,
      user.version,
      user.permissions.join(','),
    ],
    queryFn: ({ signal }) =>
      api.request<Dashboard>(user.role === 'teller' ? '/teller/dashboard' : '/admin/dashboard', {
        signal,
      }),
    enabled: user.role !== 'teller' || !!user.branch_id,
    refetchOnWindowFocus: true,
  })
}
export function useActivity(user: User) {
  return useQuery({
    queryKey: [
      'activity',
      user.id,
      user.role,
      user.branch_id,
      user.version,
      user.permissions.join(','),
    ],
    queryFn: ({ signal }) => api.request<Page<Activity>>('/transactions?size=5', { signal }),
    enabled: user.role !== 'reports',
    refetchOnWindowFocus: true,
  })
}
