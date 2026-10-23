import type { Tokens, User } from './types'
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: Record<string, string> = {},
    public correlation?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}
interface State {
  status: 'initializing' | 'guest' | 'authenticated'
  user: User | null
  notice?: string
}
export interface RequestOptions {
  headers?: Record<string, string>
  fileTypes?: string[]
  method?: string
  body?: unknown
  signal?: AbortSignal
  auth?: boolean
}
const key = 'network-refresh'
export class SessionClient {
  private access: string | null = null
  private refreshToken: string | null = null
  private remember = false
  private epoch = 0
  private flight: Promise<void> | null = null
  private restoration: Promise<void> | null = null
  private listeners = new Set<() => void>()
  private state: State = { status: 'initializing', user: null }
  private channel: BroadcastChannel | null = null
  constructor(
    private base: string,
    private fetcher: typeof fetch = fetch,
    private storage: Storage | null = null,
  ) {}
  connectTabs() {
    if (typeof BroadcastChannel !== 'undefined' && !this.channel) {
      this.channel = new BroadcastChannel('network-session')
      this.channel.onmessage = (e) => {
        if (e.data === 'logout') this.clear('You signed out in another tab.')
      }
    }
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.state
  private set(next: State) {
    this.state = next
    this.listeners.forEach((l) => l())
  }
  private clear(notice?: string) {
    this.epoch++
    this.flight = null
    this.access = null
    this.refreshToken = null
    try {
      this.storage?.removeItem(key)
    } catch {
      /* Storage may be blocked. */
    }
    this.set({ status: 'guest', user: null, notice })
  }
  private commit(tokens: Tokens, epoch: number) {
    if (epoch !== this.epoch) throw new ApiError(401, 'This session has ended.')
    this.access = tokens.access_token
    this.refreshToken = tokens.refresh_token
    try {
      if (this.remember) this.storage?.setItem(key, this.refreshToken)
      else this.storage?.removeItem(key)
    } catch {
      /* Memory-only session remains available. */
    }
    this.set({ status: 'authenticated', user: tokens.user })
  }
  private async send<T>(
    path: string,
    options: RequestOptions = {},
    token?: string | null,
  ): Promise<T> {
    const controller = new AbortController()
    const timeout = setTimeout(
      () => controller.abort(new DOMException('Request timed out', 'TimeoutError')),
      options.fileTypes ? 60000 : 15000,
    )
    const abort = () => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', abort, { once: true })
    if (options.signal?.aborted) abort()
    try {
      const fetcher = this.fetcher
      const response = await fetcher(this.base + path, {
        method: options.method ?? 'GET',
        credentials: 'omit',
        signal: controller.signal,
        headers: {
          Accept: options.fileTypes?.join(', ') ?? 'application/json',
          ...options.headers,
          ...(options.body === undefined || options.body instanceof FormData
            ? {}
            : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(options.body === undefined
          ? {}
          : {
              body: options.body instanceof FormData ? options.body : JSON.stringify(options.body),
            }),
      })
      if (!response.ok) {
        let problem: {
          detail?: string
          fields?: { field: string; reason: string }[]
          correlation_id?: string
        } = {}
        try {
          problem = await response.json()
        } catch {
          /* A proxy error can be non-JSON. */
        }
        const fields: Record<string, string> = {}
        for (const field of problem.fields ?? [])
          fields[field.field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())] = field.reason
        throw new ApiError(
          response.status,
          problem.detail ??
            (response.status === 403
              ? 'You do not have access to this area.'
              : 'We could not complete this request.'),
          fields,
          problem.correlation_id ?? response.headers.get('X-Correlation-ID') ?? undefined,
        )
      }
      if (options.fileTypes) {
        const mime = response.headers.get('Content-Type')?.split(';')[0].toLowerCase() ?? ''
        if (!options.fileTypes.includes(mime))
          throw new ApiError(0, 'The server did not return the expected file.')
        const reader = response.body?.getReader()
        const chunks: Uint8Array<ArrayBuffer>[] = []
        let size = 0
        if (reader) {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > 50 * 1024 * 1024) {
              await reader.cancel()
              throw new ApiError(0, 'This download exceeds 50 MB. Narrow your report date range.')
            }
            chunks.push(new Uint8Array(value))
          }
        }
        return {
          blob: new Blob(chunks, { type: mime }),
          filename: downloadName(response.headers.get('Content-Disposition')),
        } as T
      }
      if (response.status === 204) return undefined as T
      return (await response.json()) as T
    } catch (error) {
      if (error instanceof ApiError) throw error
      if (options.signal?.aborted) throw error
      throw new ApiError(
        0,
        controller.signal.aborted
          ? 'This request took too long. Please try again.'
          : 'Unable to connect. Check your connection and try again.',
      )
    } finally {
      clearTimeout(timeout)
      options.signal?.removeEventListener('abort', abort)
    }
  }
  async refresh() {
    if (this.flight) return this.flight
    if (!this.refreshToken) {
      this.clear('Your session has ended. Please sign in again.')
      throw new ApiError(401, 'Please sign in again.')
    }
    const epoch = this.epoch,
      token = this.refreshToken
    const operation = this.send<Tokens>('/auth/refresh', {
      method: 'POST',
      body: { refresh_token: token },
    })
      .then(async (tokens) => {
        if (epoch !== this.epoch) {
          await this.send('/auth/logout', { method: 'POST' }, tokens.access_token).catch(
            () => undefined,
          )
          throw new ApiError(401, 'This session has ended.')
        }
        this.commit(tokens, epoch)
      })
      .catch((error) => {
        if (epoch === this.epoch) this.clear('Your session has ended. Please sign in again.')
        throw error
      })
    this.flight = operation
    try {
      await operation
    } finally {
      if (this.flight === operation) this.flight = null
    }
  }
  restore() {
    if (this.restoration) return this.restoration
    this.restoration = (async () => {
      try {
        this.refreshToken = this.storage?.getItem(key) ?? null
        this.remember = !!this.refreshToken
        if (this.refreshToken) {
          await this.refresh()
          await this.syncUser()
        } else this.set({ status: 'guest', user: null })
      } catch {
        if (this.state.status === 'initializing') this.clear('Please sign in again.')
      }
    })()
    return this.restoration
  }
  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    if (options.auth === false) return this.send<T>(path, options)
    const epoch = this.epoch,
      used = this.access
    if (!used) throw new ApiError(401, 'Please sign in to continue.')
    try {
      const result = await this.send<T>(path, options, used)
      if (epoch !== this.epoch) throw new ApiError(401, 'This session has ended.')
      return result
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && epoch === this.epoch) {
        if (this.access === used) await this.refresh()
        try {
          const result = await this.send<T>(path, options, this.access)
          if (epoch !== this.epoch) throw new ApiError(401, 'This session has ended.')
          return result
        } catch (retryError) {
          if (retryError instanceof ApiError && retryError.status === 401 && epoch === this.epoch)
            this.clear('Your session has ended. Please sign in again.')
          throw retryError
        }
      }
      throw error
    }
  }
  async login(email: string, password: string, remember: boolean) {
    const epoch = ++this.epoch
    this.remember = remember
    const tokens = await this.send<Tokens>('/auth/login', {
      method: 'POST',
      body: { email, password },
    })
    if (epoch !== this.epoch) {
      await this.send('/auth/logout', { method: 'POST' }, tokens.access_token).catch(
        () => undefined,
      )
      return
    }
    this.commit(tokens, epoch)
  }
  async syncUser() {
    if (!this.access) return
    const epoch = this.epoch
    const user = await this.request<User>('/auth/me')
    if (epoch === this.epoch) this.set({ status: 'authenticated', user })
  }
  async logout() {
    const access = this.access,
      refresh = this.refreshToken,
      pending = this.flight
    this.clear()
    const logoutEpoch = this.epoch
    this.channel?.postMessage('logout')
    if (!access) return
    try {
      await this.send('/auth/logout', { method: 'POST' }, access)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && refresh && !pending) {
        try {
          const tokens = await this.send<Tokens>('/auth/refresh', {
            method: 'POST',
            body: { refresh_token: refresh },
          })
          await this.send('/auth/logout', { method: 'POST' }, tokens.access_token)
          return
        } catch {
          /* Local logout still holds. */
        }
      }
      if (this.epoch === logoutEpoch)
        this.set({
          status: 'guest',
          user: null,
          notice: 'Signed out on this device. Server sign-out could not be confirmed.',
        })
    }
  }
}
let storage: Storage | null = null
try {
  storage = window.sessionStorage
} catch {
  /* Session storage is optional. */
}
export const api = new SessionClient(
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1',
  fetch,
  storage,
)
export function safeReturn(value: unknown) {
  return typeof value === 'string' &&
    (value === '/app' || value.startsWith('/app/')) &&
    !value.startsWith('//') &&
    !value.includes('\\') &&
    !/[\r\n]/.test(value)
    ? value
    : '/app'
}

export interface DownloadFile {
  blob: Blob
  filename: string
}
export function downloadName(header: string | null) {
  let name = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  try {
    if (name) name = decodeURIComponent(name)
  } catch {
    name = undefined
  }
  name ??=
    header?.match(/filename="([^"]+)"/i)?.[1] ??
    header?.match(/filename=([^;]+)/i)?.[1] ??
    'download'
  return (
    Array.from(name)
      .map((c) =>
        c === '/' || c === '\\' || c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? '_' : c,
      )
      .join('')
      .replace(/^\.+/, '')
      .trim()
      .slice(0, 180) || 'download'
  )
}
export async function downloadFile(path: string, types: string[]) {
  const file = await api.request<DownloadFile>(path, { fileTypes: types })
  const url = URL.createObjectURL(file.blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
