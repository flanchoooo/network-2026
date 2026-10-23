import { describe, it, expect, vi } from 'vitest'
import { SessionClient, ApiError, safeReturn } from './api'
import type { Tokens, User } from './types'
const user: User = {
  id: '1',
  name: 'Synthetic Teller',
  email: 'teller@example.invalid',
  role: 'teller',
  status: 'active',
  branch_id: '1',
  can_send_money: true,
  can_cash_out: true,
  version: 0,
  permissions: [],
  created_at: null,
  updated_at: null,
}
const tokens = (suffix = '1'): Tokens => ({
  access_token: 'access-' + suffix,
  refresh_token: 'refresh-' + suffix,
  token_type: 'Bearer',
  expires_at: '2099-01-01T00:00:00Z',
  user,
})
const ok = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}
describe('session lifecycle', () => {
  it('keeps tokens in memory unless this tab is explicitly remembered', async () => {
    sessionStorage.clear()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => ok(tokens()))
    const client = new SessionClient('/api', fetcher, sessionStorage)
    await client.login(user.email, 'synthetic-password', false)
    expect(sessionStorage.getItem('network-refresh')).toBeNull()
    expect(localStorage.getItem('network-refresh')).toBeNull()
    await client.login(user.email, 'synthetic-password', true)
    expect(sessionStorage.getItem('network-refresh')).toBe('refresh-1')
  })
  it('restores once and revalidates the live user', async () => {
    sessionStorage.setItem('network-refresh', 'saved')
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/auth/me')
          ? ok({ ...user, permissions: ['audit.read'] })
          : ok(tokens()),
      )
    const client = new SessionClient('/api', fetcher, sessionStorage)
    await Promise.all([client.restore(), client.restore()])
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(client.snapshot().user?.permissions).toEqual(['audit.read'])
  })
  it('shares one rotating refresh across simultaneous unauthorized requests', async () => {
    const gate = deferred<Response>()
    let refreshes = 0
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const path = String(input)
      if (path.endsWith('/auth/login')) return ok(tokens())
      if (path.endsWith('/auth/refresh')) {
        refreshes++
        return gate.promise
      }
      return (init?.headers as Record<string, string>).Authorization === 'Bearer access-1'
        ? ok({ detail: 'Expired' }, 401)
        : ok({ value: 42 })
    })
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    const requests = [client.request('/a'), client.request('/b')]
    await vi.waitFor(() => expect(refreshes).toBe(1))
    gate.resolve(ok(tokens('2')))
    expect(await Promise.all(requests)).toEqual([{ value: 42 }, { value: 42 }])
    expect(refreshes).toBe(1)
  })
  it('does not refresh forbidden requests or discard the authenticated session', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok(tokens()))
      .mockResolvedValue(ok({ detail: 'Permission denied' }, 403))
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    await expect(client.request('/restricted')).rejects.toMatchObject({ status: 403 })
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(client.snapshot().status).toBe('authenticated')
  })
  it('clears session and persisted refresh credentials when rotation fails', async () => {
    sessionStorage.clear()
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok(tokens()))
      .mockResolvedValue(ok({ detail: 'Invalid session' }, 401))
    const client = new SessionClient('/api', fetcher, sessionStorage)
    await client.login(user.email, 'synthetic-password', true)
    await expect(client.request('/protected')).rejects.toBeInstanceOf(ApiError)
    expect(client.snapshot().status).toBe('guest')
    expect(sessionStorage.getItem('network-refresh')).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
  it('retries at most once and clears a session rejected after refresh', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/auth/login')
          ? ok(tokens())
          : String(input).endsWith('/auth/refresh')
            ? ok(tokens('2'))
            : ok({}, 401),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    await expect(client.request('/protected')).rejects.toMatchObject({ status: 401 })
    expect(fetcher).toHaveBeenCalledTimes(4)
    expect(client.snapshot().status).toBe('guest')
  })
  it('revokes a late refresh without restoring a signed-out session', async () => {
    const gate = deferred<Response>()
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/auth/login')
          ? ok(tokens())
          : String(input).endsWith('/auth/refresh')
            ? gate.promise
            : ok(null, 204),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    const refresh = client.refresh()
    await client.logout()
    gate.resolve(ok(tokens('2')))
    await expect(refresh).rejects.toMatchObject({ status: 401 })
    expect(client.snapshot().status).toBe('guest')
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/auth/logout'))).toHaveLength(
      2,
    )
  })
  it('ignores an old logout failure after a new login', async () => {
    const gate = deferred<Response>()
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/auth/logout') ? gate.promise : ok(tokens()),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    const logout = client.logout()
    await client.login(user.email, 'synthetic-password', false)
    gate.resolve(ok({}, 503))
    await logout
    expect(client.snapshot().status).toBe('authenticated')
  })
  it('refreshes effective permissions using the current backend account', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok(tokens()))
      .mockResolvedValueOnce(
        ok({ ...user, role: 'reports', permissions: ['reports.read'], can_send_money: false }),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    await client.syncUser()
    expect(client.snapshot().user).toMatchObject({
      role: 'reports',
      permissions: ['reports.read'],
      can_send_money: false,
    })
  })
  it('maps backend validation and correlation IDs without exposing raw payloads', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      ok(
        {
          detail: 'Validation failed',
          fields: [{ field: 'passwordConfirmation', reason: 'Must match' }],
          correlation_id: 'synthetic-request',
        },
        422,
      ),
    )
    const client = new SessionClient('/api', fetcher)
    await expect(
      client.request('/auth/reset-password', { auth: false, method: 'POST', body: {} }),
    ).rejects.toMatchObject({
      fields: { password_confirmation: 'Must match' },
      correlation: 'synthetic-request',
    })
  })
  it('accepts only routes inside the application', () => {
    expect(safeReturn('/app/settings')).toBe('/app/settings')
    for (const path of [
      'https://example.invalid',
      '//evil.invalid',
      '/application',
      '/app/\\evil',
      '/app/\nfoo',
      null,
    ])
      expect(safeReturn(path)).toBe('/app')
  })
  it('discards a protected response arriving after logout', async () => {
    const gate = deferred<Response>()
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/auth/login')
          ? ok(tokens())
          : String(input).endsWith('/auth/logout')
            ? ok(null, 204)
            : gate.promise,
      )
    const client = new SessionClient('/api', fetcher)
    await client.login(user.email, 'synthetic-password', false)
    const request = client.request('/private')
    await client.logout()
    gate.resolve(ok({ private: true }))
    await expect(request).rejects.toMatchObject({ status: 401 })
    expect(client.snapshot().status).toBe('guest')
  })
  it('clears the local session when another tab broadcasts logout', async () => {
    class Channel {
      static latest: Channel
      onmessage: ((event: { data: string }) => void) | null = null
      constructor() {
        Channel.latest = this
      }
      postMessage = vi.fn()
    }
    vi.stubGlobal('BroadcastChannel', Channel)
    try {
      const client = new SessionClient(
        '/api',
        vi.fn<typeof fetch>().mockImplementation(async () => ok(tokens())),
      )
      client.connectTabs()
      await client.login(user.email, 'synthetic-password', false)
      Channel.latest.onmessage?.({ data: 'logout' })
      expect(client.snapshot()).toMatchObject({
        status: 'guest',
        user: null,
        notice: 'You signed out in another tab.',
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
