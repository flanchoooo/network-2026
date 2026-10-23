import { describe, it, expect } from 'vitest'
import { allowed } from './access'
import type { User } from './types'
const user = { id: '1', role: 'teller', branch_id: '1', permissions: [] } as unknown as User
describe('navigation and route policy', () => {
  it('requires a live enabled capability even for a super administrator', () => {
    expect(
      allowed(
        'send',
        { ...user, role: 'super_admin' },
        {
          branch: { id: '1', name: 'Test', code: 'TEST' },
          can_send_money: false,
          can_cash_out: true,
        },
      ),
    ).toBe(false)
    expect(allowed('cashout', user)).toBe(false)
  })
  it('requires both administrative role and explicit team permission', () => {
    expect(allowed('users', { ...user, role: 'admin' })).toBe(false)
    expect(allowed('users', { ...user, permissions: ['users.manage'] })).toBe(false)
    expect(allowed('users', { ...user, role: 'admin', permissions: ['users.manage'] })).toBe(true)
  })
  it('keeps reporting accounts out of transactions and expense actions', () => {
    const report = { ...user, role: 'reports' as const, permissions: ['reports.read'] }
    expect(allowed('reports', report)).toBe(true)
    expect(allowed('transactions', report)).toBe(false)
    expect(allowed('expenses', report)).toBe(false)
  })
  it('requires a branch for teller expense requests', () => {
    expect(allowed('request-expense', { ...user, branch_id: null })).toBe(false)
    expect(allowed('expenses', { ...user, role: 'admin' })).toBe(true)
    expect(allowed('request-expense', { ...user, role: 'admin' })).toBe(false)
  })
})
