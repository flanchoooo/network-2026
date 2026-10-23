import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { api } from '../services/api'
import { SendMoney } from './Transactions'
import { ExpenseDetail } from './Expenses'
const auth = vi.hoisted(() => ({
  user: {
    id: '1',
    name: 'Synthetic Admin',
    role: 'admin',
    branch_id: '1',
    permissions: [],
    version: 0,
  },
}))
vi.mock('../services/auth', () => ({ useAuth: () => auth }))
vi.mock('../services/workspace', () => ({
  useCapabilities: () => ({
    data: { branch: { id: '1' }, can_send_money: true, can_cash_out: true },
  }),
}))
function mount(element: React.ReactNode, path = '/app/send', route = '/app/send') {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={element} />
          <Route path="/app/transfers/:id/summary" element={<h1>Saved transfer summary</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
describe('critical operational journeys', () => {
  it.each([null, '0', '2.50'])(
    'quotes and confirms a source-currency fee override of %s',
    async (override) => {
      const request = vi.spyOn(api, 'request').mockImplementation(async (path, opts) => {
        if (path === '/operations/send/options')
          return {
            currencies: [
              { id: '1', code: 'AED', name: 'Dirham', status: 'active' },
              { id: '2', code: 'USD', name: 'Dollar', status: 'active' },
            ],
            branches: [],
          }
        if (path === '/operations/send/preview')
          return {
            source_amount: '367.01',
            rounded_destination_amount: '100',
            destination_amount: '100.00',
            fees: override ?? '1.23',
            effective_rate: '3.6701',
          }
        if (path === '/operations/send' && opts?.method === 'POST') return { id: '42' }
        throw Error('Unexpected API path')
      })
      const user = userEvent.setup()
      mount(<SendMoney />)
      await screen.findByText('Who is sending and receiving?')
      for (const [name, value] of [
        ['Sender Name', 'Synthetic Sender'],
        ['Sender phone (UAE)', '+971501234567'],
        ['Sender National Id', 'SYNTHETIC-1'],
        ['Receiver Name', 'Synthetic Receiver'],
        ['Receiver Phone', '000000000'],
        ['Receiver National Id', 'SYNTHETIC-2'],
        ['Source Of Funds', 'Salary'],
        ['Gender', 'Female'],
      ])
        await user.type(screen.getByLabelText(new RegExp(name.replace(/[()]/g, '\\$&'))), value)
      await user.click(screen.getByRole('button', { name: 'Continue' }))
      await user.selectOptions(screen.getByLabelText(/Source Currency/), '1')
      await user.selectOptions(screen.getByLabelText(/Destination Currency/), '2')
      await user.type(screen.getByLabelText(/Source Amount/), '367.01')
      expect(screen.getByLabelText('Transaction fee override (AED)')).toBeVisible()
      if (override !== null)
        await user.type(screen.getByLabelText('Transaction fee override (AED)'), override)
      await user.click(screen.getByRole('button', { name: 'Get live quote' }))
      await screen.findByText('Review your transfer')
      expect(
        screen.getAllByText(override ?? '1.23').find((e) => !e.closest('dialog')),
      ).toBeVisible()
      expect(request.mock.calls.filter((c) => c[0] === '/operations/send')).toHaveLength(0)
      await user.click(screen.getByRole('button', { name: 'Confirm transfer' }))
      const dialog = screen.getByRole('dialog', { name: 'Create this transfer?' })
      await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
      expect(await screen.findByRole('heading', { name: 'Saved transfer summary' })).toBeVisible()
      expect(request).toHaveBeenCalledWith(
        '/operations/send',
        expect.objectContaining({
          headers: { 'Idempotency-Key': expect.any(String) },
          body: expect.objectContaining({
            fees: override === null ? null : String(Number(override)),
            source_amount: '367.01',
            source_currency_id: '1',
            destination_currency_id: '2',
          }),
        }),
      )
    },
  )
  it('confirms an expense decision with the current version and entered comment', async () => {
    let expense = {
      id: '7',
      item: 'Synthetic branch supplies',
      status: 'SUBMITTED',
      requester_id: '2',
      version: 4,
      attachments: [],
      approvals: [],
      audit_history: [],
    }
    const request = vi.spyOn(api, 'request').mockImplementation(async (path, opts) => {
      if (opts?.method === 'POST') {
        expense = { ...expense, status: 'ACQUITTAL_PENDING', version: 5 }
        return expense
      }
      if (path === '/expenses/7') return expense
      throw Error('Unexpected API path')
    })
    const user = userEvent.setup()
    mount(<ExpenseDetail />, '/app/expenses/7', '/app/expenses/:id')
    await screen.findByText('Next action')
    await user.type(screen.getByLabelText('Decision comment'), 'Synthetic approval note')
    await user.click(screen.getByRole('button', { name: 'approve' }))
    const dialog = screen.getByRole('dialog', { name: 'approve this request?' })
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(await screen.findByText('Expense updated.')).toBeVisible()
    expect(request).toHaveBeenCalledWith('/admin/expenses/7/approve', {
      method: 'POST',
      body: { version: 4, comment: 'Synthetic approval note' },
    })
  })
})
