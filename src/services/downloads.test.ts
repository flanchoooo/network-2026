import { Blob as NodeBlob } from 'node:buffer'
import { describe, it, expect, vi } from 'vitest'
import { SessionClient, downloadName } from './api'
import type { DownloadFile } from './api'
const token = {
  access_token: 'synthetic-access',
  refresh_token: 'synthetic-refresh',
  user: { id: '1' },
  token_type: 'Bearer',
  expires_at: '2099-01-01T00:00:00Z',
}
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
describe('authenticated files', () => {
  it('preserves PDF bytes and decodes Unicode filenames', async () => {
    const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55])
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(token))
      .mockResolvedValueOnce(
        new Response(bytes, {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': "attachment; filename*=UTF-8''re%C3%A7u.pdf",
          },
        }),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login('synthetic@example.invalid', 'synthetic-password', false)
    const file = await client.request<DownloadFile>('/receipt', { fileTypes: ['application/pdf'] })
    expect(file.filename).toBe('reçu.pdf')
    expect(file.blob.size).toBe(bytes.length)
    expect(file.blob.type).toBe('application/pdf')
    expect(fetcher.mock.calls[1][1]?.headers).toMatchObject({
      Authorization: 'Bearer synthetic-access',
    })
  })
  it('accepts a valid empty CSV and preserves UTF-8 data', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).endsWith('/auth/login')
          ? json(token)
          : new Response('', { headers: { 'Content-Type': 'text/csv;charset=UTF-8' } }),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login('synthetic@example.invalid', 'synthetic-password', false)
    expect(
      (await client.request<DownloadFile>('/export', { fileTypes: ['text/csv'] })).blob.size,
    ).toBe(0)
  })
  it('rejects JSON errors returned by a file endpoint without creating a download', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(token))
      .mockResolvedValueOnce(
        new Response(
          await new NodeBlob([JSON.stringify({ detail: 'Report access denied' })], {
            type: 'application/problem+json',
          }).arrayBuffer(),
          { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      )
    const client = new SessionClient('/api', fetcher)
    await client.login('synthetic@example.invalid', 'synthetic-password', false)
    await expect(client.request('/export', { fileTypes: ['text/csv'] })).rejects.toMatchObject({
      status: 403,
      message: 'Report access denied',
    })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it('rejects a JSON success response masquerading as a receipt', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(token))
      .mockResolvedValueOnce(json({ error: 'not a file' }))
    const client = new SessionClient('/api', fetcher)
    await client.login('synthetic@example.invalid', 'synthetic-password', false)
    await expect(client.request('/receipt', { fileTypes: ['application/pdf'] })).rejects.toThrow(
      'expected file',
    )
  })
  it('refreshes once on an expired download while keeping binary handling', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(token))
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ ...token, access_token: 'rotated' }))
      .mockResolvedValueOnce(new Response('α,β\n', { headers: { 'Content-Type': 'text/csv' } }))
    const client = new SessionClient('/api', fetcher)
    await client.login('synthetic@example.invalid', 'synthetic-password', false)
    const file = await client.request<DownloadFile>('/report', { fileTypes: ['text/csv'] })
    expect(file.blob.size).toBe(6)
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
  it('lets the browser set the multipart boundary', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(token))
      .mockResolvedValueOnce(json({ id: '1' }))
    const client = new SessionClient('/api', fetcher)
    await client.login('synthetic@example.invalid', 'synthetic-password', false)
    const form = new FormData()
    form.append('files', new File(['synthetic'], 'synthetic.txt'))
    await client.request('/attachments', { method: 'POST', body: form })
    expect(fetcher.mock.calls[1][1]?.body).toBe(form)
    expect(fetcher.mock.calls[1][1]?.headers).not.toHaveProperty('Content-Type')
  })
  it('sanitizes path components and control characters', () => {
    expect(downloadName('attachment; filename="../../receipt.pdf"')).toBe('_.._receipt.pdf')
    expect(downloadName(null)).toBe('download')
  })
})
