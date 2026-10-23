export type Role = 'super_admin' | 'admin' | 'teller' | 'reports'
export interface User {
  id: string
  name: string
  email: string
  role: Role
  status: 'active' | 'suspended'
  branch_id: string | null
  can_send_money: boolean
  can_cash_out: boolean
  version: number
  permissions: string[]
  created_at: string | null
  updated_at: string | null
}
export interface Tokens {
  token_type: string
  access_token: string
  refresh_token: string
  expires_at: string
  user: User
}
export interface Capabilities {
  branch: { id: string; name: string; code: string } | null
  can_send_money: boolean
  can_cash_out: boolean
}
export interface CurrencyActivity {
  currency_id: string
  code: string
  decimals: number
  sent_count: number
  sent_total: string
  received_count: number
  received_total: string
}
export interface Dashboard {
  overall_txns?: number
  overall_sent_total?: string
  overall_received_total?: string
  by_currency?: CurrencyActivity[]
  total_transactions?: number
  total_volume?: string
  active_branches?: number
  active_tellers?: number
  volume_by_currency?: { source_currency_id: string; total: string }[]
  branches_performance?: {
    sender_branch_id: string | null
    branch: string | null
    transactions: number
    volume: string
  }[]
}
export interface Activity {
  time: string
  type: 'send' | 'cashout'
  reference: string
  currency_id: string | null
  amount: string
  status: string
  transaction_id: string
  payout_id: string | null
}
export interface Page<T> {
  items: T[]
  total: number
  page: number
  size: number
}
export const roleName: Record<Role, string> = {
  super_admin: 'Super administrator',
  admin: 'Administrator',
  teller: 'Teller',
  reports: 'Reporting',
}
