import { it, expect, vi } from 'vitest'
import { api } from './api'
import { IdempotentOperation, dayInstant } from './operations'
it('retains the operation key after a lost response, and changes it for a new payload', async () => {
  const request = vi
    .spyOn(api, 'request')
    .mockRejectedValueOnce(new Error('Connection lost'))
    .mockResolvedValue({ id: '1' })
  const operation = new IdempotentOperation()
  await expect(operation.send('/operations/send', { source_amount: '100.01' })).rejects.toThrow()
  await operation.send('/operations/send', { source_amount: '100.01' })
  await operation.send('/operations/send', { source_amount: '200.01' })
  const headers = request.mock.calls.map((c) => c[1]?.headers)
  expect(headers[0]).toEqual(headers[1])
  expect(headers[2]).not.toEqual(headers[1])
  expect(request.mock.calls[1][1]?.body).toEqual({ source_amount: '100.01' })
})
it('converts report boundaries into UTC without altering date-only values', () => {
  expect(dayInstant('2026-10-15')).toBe('2026-10-15T00:00:00Z')
  expect(dayInstant('2026-10-15', true)).toBe('2026-10-15T23:59:59.999Z')
  expect(dayInstant('')).toBe('')
})
