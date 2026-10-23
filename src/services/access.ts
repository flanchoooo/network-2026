import type { User } from './types'
import type { Capabilities } from './types'
export type Area =
  | 'send'
  | 'cashout'
  | 'transactions'
  | 'expenses'
  | 'request-expense'
  | 'users'
  | 'catalog'
  | 'reports'
  | 'audit'
  | 'flags'
  | 'reversal'
export function allowed(area: Area, user: User, caps?: Capabilities) {
  switch (area) {
    case 'send':
      return !!caps?.can_send_money
    case 'cashout':
      return !!caps?.can_cash_out
    case 'transactions':
      return user.role !== 'reports'
    case 'request-expense':
      return user.role === 'super_admin' || (user.role === 'teller' && !!user.branch_id)
    case 'expenses':
      return (
        user.role === 'super_admin' ||
        user.role === 'admin' ||
        (user.role === 'teller' && !!user.branch_id)
      )
    case 'users':
      return (
        ['admin', 'super_admin'].includes(user.role) && user.permissions.includes('users.manage')
      )
    case 'catalog':
    case 'reversal':
      return user.role === 'super_admin'
    case 'reports':
      return (
        ['admin', 'super_admin', 'reports'].includes(user.role) &&
        user.permissions.includes('reports.read')
      )
    case 'audit':
      return user.permissions.includes('audit.read')
    case 'flags':
      return (
        ['admin', 'super_admin'].includes(user.role) && user.permissions.includes('flags.manage')
      )
  }
}
