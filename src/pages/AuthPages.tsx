import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, ArrowLeft, Eye, EyeOff, MailCheck, ShieldCheck } from 'lucide-react'
import { api, ApiError, safeReturn } from '../services/api'
import { useAuth } from '../services/auth'
import { Alert, ErrorMessage, Field, Spinner } from '../components/UI'
function useSubmission() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null),
    pending = useRef(false)
  return {
    busy,
    error,
    fields: error instanceof ApiError ? error.fields : {},
    run: async (fn: () => Promise<void>) => {
      if (pending.current) return
      pending.current = true
      setBusy(true)
      setError(null)
      try {
        await fn()
      } catch (e) {
        setError(e)
      } finally {
        pending.current = false
        setBusy(false)
      }
    },
    setError,
  }
}
function Password({
  label = 'Password',
  name = 'password',
  error,
  newPassword = false,
}: {
  label?: string
  name?: string
  error?: string
  newPassword?: boolean
}) {
  const [shown, setShown] = useState(false)
  return (
    <div className="password-field">
      <Field
        label={label}
        name={name}
        type={shown ? 'text' : 'password'}
        autoComplete={newPassword ? 'new-password' : 'current-password'}
        required
        minLength={newPassword ? 8 : undefined}
        maxLength={newPassword ? 72 : 1024}
        error={error}
      />
      <button
        type="button"
        className="reveal-password"
        onClick={() => setShown(!shown)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
      >
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  )
}
function Heading({
  kicker,
  title,
  children,
}: {
  kicker: string
  title: string
  children: React.ReactNode
}) {
  return (
    <header className="auth-heading">
      <span className="eyebrow">{kicker}</span>
      <h2>{title}</h2>
      <p>{children}</p>
    </header>
  )
}
function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return new FormData(event.currentTarget)
}
function passwordCheck(password: string, confirmation: string) {
  if (new TextEncoder().encode(password).length > 72)
    throw new ApiError(422, 'Please check your password.', {
      password: 'Use no more than 72 UTF-8 bytes.',
    })
  if (password !== confirmation)
    throw new ApiError(422, 'Please check your password.', {
      password_confirmation: 'Your passwords do not match.',
    })
}
export function Login() {
  const state = useAuth(),
    submit = useSubmission(),
    navigate = useNavigate(),
    location = useLocation()
  const [remember, setRemember] = useState(false)
  const target = safeReturn((location.state as { from?: string } | null)?.from)
  if (state.status === 'authenticated') return <Navigate to={target} replace />
  return (
    <>
      <Heading kicker="WELCOME TO YOUR WORKSPACE" title="Good to see you again.">
        Sign in to pick up where you left off.
      </Heading>
      {state.notice && <Alert tone="info">{state.notice}</Alert>}
      <ErrorMessage error={submit.error} />
      <form
        onSubmit={(e) => {
          const data = formValues(e)
          void submit.run(async () => {
            await api.login(String(data.get('email')), String(data.get('password')), remember)
            navigate(target, { replace: true })
          })
        }}
      >
        <Field
          label="Email address"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="you@company.com"
          required
          maxLength={255}
          error={submit.fields.email}
        />
        <div className="password-label-link">
          <Link to="/forgot-password">Forgot password?</Link>
        </div>
        <Password error={submit.fields.password} />
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />{' '}
          Keep me signed in for this tab
        </label>
        <button className="button primary full" disabled={submit.busy}>
          {submit.busy ? (
            <Spinner />
          ) : (
            <>
              Sign in <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>
      <div className="auth-reassurance">
        <ShieldCheck size={17} />
        <span>A secure connection to your branch.</span>
      </div>
    </>
  )
}
export function ForgotPassword() {
  const submit = useSubmission(),
    [complete, setComplete] = useState(false)
  return (
    <>
      <Link className="back-link" to="/login">
        <ArrowLeft size={16} /> Back to sign in
      </Link>
      {complete ? (
        <>
          <span className="success-medallion">
            <MailCheck size={30} />
          </span>
          <Heading kicker="CHECK YOUR INBOX" title="A fresh start.">
            If your account is eligible, you’ll receive an email with instructions to reset your
            password.
          </Heading>
          <p className="muted text-sm">
            Check your spam folder too. You can contact your administrator if you need help.
          </p>
        </>
      ) : (
        <>
          <Heading kicker="ACCOUNT RECOVERY" title="Forgot your password?">
            It happens. Enter your email and we’ll help you get back in.
          </Heading>
          <ErrorMessage error={submit.error} />
          <form
            onSubmit={(e) => {
              const data = formValues(e)
              void submit.run(async () => {
                await api.request('/auth/forgot-password', {
                  method: 'POST',
                  auth: false,
                  body: { email: data.get('email') },
                })
                setComplete(true)
              })
            }}
          >
            <Field
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@company.com"
              maxLength={255}
              error={submit.fields.email}
            />
            <button className="button primary full" disabled={submit.busy}>
              {submit.busy ? (
                <Spinner />
              ) : (
                <>
                  Send reset instructions <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
        </>
      )}
    </>
  )
}
export function ResetPassword() {
  const [search] = useSearchParams(),
    [token] = useState(() => search.get('token') ?? ''),
    submit = useSubmission(),
    [complete, setComplete] = useState(false)
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [token])
  if (!token)
    return (
      <>
        <Heading kicker="PASSWORD RESET" title="You’ll need a reset link.">
          Request a new email to reset your password securely.
        </Heading>
        <Link to="/forgot-password" className="button primary full">
          Request a reset link
        </Link>
      </>
    )
  return (
    <>
      <Heading
        kicker="PASSWORD RESET"
        title={complete ? 'You’re ready to sign in.' : 'Choose a new password.'}
      >
        {complete
          ? 'Your password has been changed. Sign in again with your new password.'
          : 'A fresh password for your next connection.'}
      </Heading>
      {complete ? (
        <Link to="/login" className="button primary full">
          Back to sign in <ArrowRight size={18} />
        </Link>
      ) : (
        <>
          <ErrorMessage error={submit.error} />
          <form
            onSubmit={(e) => {
              const data = formValues(e)
              void submit.run(async () => {
                const password = String(data.get('password')),
                  confirmation = String(data.get('password_confirmation'))
                passwordCheck(password, confirmation)
                await api.request('/auth/reset-password', {
                  auth: false,
                  method: 'POST',
                  body: { token, password, password_confirmation: confirmation },
                })
                setComplete(true)
                window.history.replaceState(null, '', window.location.pathname)
              })
            }}
          >
            <Password newPassword error={submit.fields.password} />
            <Password
              newPassword
              name="password_confirmation"
              label="Confirm password"
              error={submit.fields.password_confirmation}
            />
            <button className="button primary full" disabled={submit.busy}>
              {submit.busy ? <Spinner /> : 'Reset password'}
            </button>
          </form>
          <Link to="/forgot-password" className="back-link">
            Need a new reset link?
          </Link>
        </>
      )}
    </>
  )
}
