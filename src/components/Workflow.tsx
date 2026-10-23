import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, downloadFile } from '../services/api'
import { useAuth } from '../services/auth'
import { label, text, rows } from '../services/operations'
import type { Row, ResultPage, Option } from '../services/operations'
import { Alert, Empty, ErrorMessage, Spinner } from './UI'
export function useResource<T>(path: string, enabled = true) {
  const { user } = useAuth()
  return useQuery({
    queryKey: [
      'resource',
      user?.id,
      user?.role,
      user?.version,
      user?.branch_id,
      user?.permissions.join(','),
      path,
    ],
    queryFn: ({ signal }) => api.request<T>(path, { signal }),
    enabled,
    refetchOnWindowFocus: false,
  })
}
export function useAction() {
  const lock = useRef(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null),
    [success, setSuccess] = useState('')
  const cache = useQueryClient()
  return {
    busy,
    error,
    success,
    fields: error instanceof ApiError ? error.fields : {},
    run: async (fn: () => Promise<void>, message = '') => {
      if (lock.current) return
      lock.current = true
      setBusy(true)
      setError(null)
      setSuccess('')
      try {
        await fn()
        await cache.invalidateQueries()
        setSuccess(message)
      } catch (e) {
        setError(e)
      } finally {
        lock.current = false
        setBusy(false)
      }
    },
  }
}
export function Page({
  title,
  description,
  children,
  actions,
}: {
  title: string
  description: string
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow">NETWORK CONNECTION</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="toolbar">{actions}</div>
      </div>
      {children}
    </div>
  )
}
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel workflow-panel">
      <header className="panel-header">
        <h2>{title}</h2>
      </header>
      <div className="workflow-body">{children}</div>
    </section>
  )
}
export function Feedback({ action }: { action: ReturnType<typeof useAction> }) {
  const cache = useQueryClient()
  return (
    <>
      <ErrorMessage error={action.error} />
      {action.error instanceof ApiError && action.error.status === 409 && (
        <Alert tone="info">
          This record may have changed. Reload it before editing again; your changes have not
          overwritten the current version.
          <button
            type="button"
            className="text-button"
            onClick={() => void cache.invalidateQueries({ queryKey: ['resource'] })}
          >
            Reload current record
          </button>
        </Alert>
      )}
      {action.success && <Alert tone="success">{action.success}</Alert>}
    </>
  )
}
export function QueryState({
  query,
  children,
}: {
  query: { isPending: boolean; error: unknown }
  children: ReactNode
}) {
  return query.isPending ? (
    <div className="panel-loading" role="status">
      <Spinner /> Loading…
    </div>
  ) : query.error ? (
    <ErrorMessage error={query.error} />
  ) : (
    children
  )
}
export function Details({ data, keys }: { data: Row; keys: string[] }) {
  return (
    <dl className="record-details">
      {keys.map((k) => (
        <div key={k}>
          <dt>{label(k)}</dt>
          <dd>{k.endsWith('_at') && data[k] ? timestamp(data[k]) : text(data[k])}</dd>
        </div>
      ))}
    </dl>
  )
}
export function timestamp(value: unknown) {
  const date = new Date(String(value))
  return Number.isNaN(date.valueOf())
    ? '—'
    : new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Harare',
      }).format(date)
}
export function Table({
  data,
  columns,
  link,
}: {
  data: Row[]
  columns: string[]
  link?: (row: Row) => string
}) {
  if (!data.length)
    return <Empty title="No records found">No matching records are available for this view.</Empty>
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {columns.map((k) => (
              <th key={k} scope="col">
                {label(k)}
              </th>
            ))}
            {link && <th scope="col">Details</th>}
          </tr>
        </thead>
        <tbody>
          {data.map((r, i) => (
            <tr key={text(r.id ?? i)}>
              {columns.map((k) => (
                <td key={k}>
                  {k.endsWith('_at') || k === 'time' ? (
                    timestamp(r[k])
                  ) : typeof r[k] === 'object' && r[k] !== null ? (
                    <details>
                      <summary>View details</summary>
                      <pre>{JSON.stringify(r[k], null, 2)}</pre>
                    </details>
                  ) : (
                    text(r[k])
                  )}
                </td>
              ))}
              {link && (
                <td>
                  <Link className="text-button" to={link(r)}>
                    View{' '}
                    <span className="sr-only">{text(r.reference ?? r.item ?? r.name ?? r.id)}</span>{' '}
                    →
                  </Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Pagination({
  data,
  page,
  setPage,
}: {
  data: ResultPage | undefined
  page: number
  setPage: (page: number) => void
}) {
  return (
    <div className="pagination">
      <span>
        {data
          ? `${data.total} ${data.total === 1 ? 'record' : 'records'} · Page ${page + 1}`
          : 'Loading records…'}
      </span>
      <div>
        <button
          className="button secondary"
          disabled={page === 0}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <button
          className="button secondary"
          disabled={!data || (page + 1) * data.size >= data.total}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  )
}
export type Spec = {
  key: string
  name?: string
  type?: string
  required?: boolean
  options?: Option[] | string[]
  step?: string
  min?: string
  maxLength?: number
}
export function FormFields({
  spec,
  data = {},
  errors = {},
}: {
  spec: Spec[]
  data?: Row
  errors?: Record<string, string>
}) {
  return (
    <div className="form-grid">
      {spec.map((f) => (
        <label className={`field ${f.type === 'textarea' ? 'wide' : ''}`} key={f.key}>
          <span>
            {f.name ?? label(f.options ? f.key.replace(/_id$/, '') : f.key)}
            {f.required && <span aria-hidden="true"> *</span>}
          </span>
          {f.type === 'checkbox' ? (
            <input name={f.key} type="checkbox" defaultChecked={data[f.key] === true} />
          ) : f.options ? (
            <select
              name={f.key}
              required={f.required}
              defaultValue={data[f.key] === null ? '' : String(data[f.key] ?? '')}
              aria-invalid={!!errors[f.key]}
            >
              <option value="">Select…</option>
              {f.options.map((o) =>
                typeof o === 'string' ? (
                  <option key={o} value={o}>
                    {label(o)}
                  </option>
                ) : (
                  <option key={o.id} value={o.id}>
                    {o.code ? `${o.code} · ` : ''}
                    {o.name}
                  </option>
                ),
              )}
            </select>
          ) : f.type === 'textarea' ? (
            <textarea
              name={f.key}
              maxLength={f.maxLength ?? 5000}
              defaultValue={String(data[f.key] ?? '')}
              aria-invalid={!!errors[f.key]}
            />
          ) : (
            <input
              name={f.key}
              type={f.type ?? 'text'}
              required={f.required}
              step={f.step}
              min={f.min}
              maxLength={f.maxLength ?? 255}
              defaultValue={String(data[f.key] ?? '')}
              autoComplete={f.type === 'password' ? 'new-password' : undefined}
              aria-invalid={!!errors[f.key]}
            />
          )}{' '}
          {errors[f.key] && <span className="field-error">{errors[f.key]}</span>}
        </label>
      ))}
    </div>
  )
}
export function formBody(e: FormEvent<HTMLFormElement>, spec: Spec[]) {
  e.preventDefault()
  const form = new FormData(e.currentTarget),
    body: Row = {}
  for (const f of spec) {
    const v = form.get(f.key)
    body[f.key] = f.type === 'checkbox' ? v === 'on' : v === '' ? null : String(v ?? '')
  }
  return body
}
export function Submit({
  busy,
  children = 'Save changes',
}: {
  busy: boolean
  children?: ReactNode
}) {
  return (
    <button className="button primary" disabled={busy}>
      {busy ? (
        <>
          <Spinner /> Processing…
        </>
      ) : (
        children
      )}
    </button>
  )
}
export function Confirm({
  label: caption,
  title,
  children,
  onConfirm,
  busy = false,
}: {
  label: string
  title: string
  children?: ReactNode
  onConfirm: () => void
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        type="button"
        className="button secondary"
        disabled={busy}
        onClick={() => ref.current?.showModal()}
      >
        {caption}
      </button>
      <dialog className="confirm-dialog" ref={ref} aria-label={title}>
        <h2>{title}</h2>
        <div className="confirm-copy">
          {children ?? <p>This change will be recorded in the audit trail.</p>}
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="button secondary"
            autoFocus
            onClick={() => ref.current?.close()}
          >
            Go back
          </button>
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() => {
              ref.current?.close()
              onConfirm()
            }}
          >
            Confirm
          </button>
        </div>
      </dialog>
    </>
  )
}
export function Download({
  path,
  types,
  children,
}: {
  path: string
  types: string[]
  children: ReactNode
}) {
  const action = useAction()
  return (
    <div>
      <button
        type="button"
        className="button secondary"
        disabled={action.busy}
        onClick={() => void action.run(() => downloadFile(path, types))}
      >
        {action.busy ? <Spinner /> : null}
        {children}
      </button>
      <Feedback action={action} />
    </div>
  )
}
export function Timeline({ data }: { data: unknown }) {
  return (
    <Table
      data={rows(data)}
      columns={['created_at', 'action', 'actor_id', 'from_status', 'to_status', 'metadata']}
    />
  )
}
