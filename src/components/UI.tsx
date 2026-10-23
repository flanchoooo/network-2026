import { LoaderCircle, CircleAlert, CheckCircle2, ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { ApiError } from '../services/api'
import { Brand } from './Brand'
export function LoadingScreen() {
  return (
    <div className="startup">
      <Brand />
      <LoaderCircle className="spin" aria-hidden="true" />
      <p role="status">Opening your workspace…</p>
    </div>
  )
}
export function Spinner() {
  return <LoaderCircle className="spin" size={17} aria-hidden="true" />
}
export function Alert({
  children,
  tone = 'error',
}: {
  children: ReactNode
  tone?: 'error' | 'success' | 'info'
}) {
  return (
    <div className={`alert ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {tone === 'error' ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}
      <div>{children}</div>
    </div>
  )
}
export function ErrorMessage({ error }: { error: unknown }) {
  return error ? (
    <Alert>
      {error instanceof Error ? error.message : 'Something went wrong. Please try again.'}
      {error instanceof ApiError && error.correlation && (
        <span className="error-reference">Support reference: {error.correlation}</span>
      )}
    </Alert>
  ) : null
}
export function Field({
  label,
  error,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = props.id ?? props.name
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        {...props}
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
      />
      {error && (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
      {hint && !error && (
        <span className="field-hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  )
}
export function Empty({
  title,
  children,
  icon,
}: {
  title: string
  children: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}
export function NotFound() {
  return (
    <div className="standalone">
      <Brand />
      <span className="eyebrow">PAGE NOT FOUND</span>
      <h1>Let’s get you back on track.</h1>
      <p>This page may have moved, or the link is incorrect.</p>
      <Link className="button primary" to="/app">
        <ArrowLeft size={17} /> Back to workspace
      </Link>
    </div>
  )
}
export const roleTitles = {
  super_admin: 'Super administrator',
  admin: 'Administrator',
  teller: 'Teller',
  reports: 'Reporting',
}
