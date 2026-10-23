import { api } from './api'
export type Row = Record<string, unknown>
export const text = (value: unknown): string =>
  value === null || value === undefined ? '—' : String(value)
export const rows = (value: unknown): Row[] => (Array.isArray(value) ? value : [])
export const label = (key: string) =>
  (
    ({
      ym: 'Month',
      fx_rate_applied: 'Applied exchange rate',
      source_currency_code: 'Source currency',
      destination_currency_code: 'Destination currency',
      rounded_destination_amount: 'Payout amount (rounded)',
    }) as Record<string, string>
  )[key] ?? key.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
export function params(input: Record<string, unknown>) {
  const q = new URLSearchParams()
  Object.entries(input).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined) q.set(k, String(v))
  })
  return q.toString()
}
export interface ResultPage {
  items: Row[]
  total: number
  page: number
  size: number
  totals?: Row
}
export interface Option {
  id: string
  name?: string
  code?: string
}
export const options = (value: unknown): Option[] =>
  rows(value).map((v) => ({
    id: text(v.id),
    name: text(v.name),
    code: v.code ? text(v.code) : undefined,
  }))
export function dayInstant(date: string, end = false) {
  return date ? date + (end ? 'T23:59:59.999Z' : 'T00:00:00Z') : ''
}
export class IdempotentOperation {
  private body = ''
  private key = ''
  send<T>(path: string, body: unknown) {
    const fingerprint = JSON.stringify([path, body])
    if (this.body !== fingerprint) {
      this.body = fingerprint
      this.key = crypto.randomUUID()
    }
    return api.request<T>(path, { method: 'POST', body, headers: { 'Idempotency-Key': this.key } })
  }
}
