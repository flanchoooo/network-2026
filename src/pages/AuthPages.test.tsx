import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ForgotPassword, ResetPassword, Login } from './AuthPages'
import { api, ApiError } from '../services/api'
vi.mock('../services/auth', () => ({ useAuth: () => ({ status: 'guest', user: null }) }))
const renderPage = (element: React.ReactNode, url = '/') =>
  render(<MemoryRouter initialEntries={[url]}>{element}</MemoryRouter>)
describe('account forms', () => {
  it('offers sign-in and recovery without public registration', () => {
    renderPage(<Login />)
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible()
    expect(
      screen.queryByRole('link', { name: /create.*account|register/i }),
    ).not.toBeInTheDocument()
    expect(document.querySelector('a[href="/register"]')).toBeNull()
  })
  it('keeps password recovery confirmation generic', async () => {
    vi.spyOn(api, 'request').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderPage(<ForgotPassword />)
    await user.type(screen.getByLabelText('Email address'), 'unknown@example.invalid')
    await user.click(screen.getByRole('button', { name: 'Send reset instructions' }))
    expect(await screen.findByText(/If your account is eligible/)).toBeVisible()
  })
  it('requires a reset token before accepting a new password', () => {
    renderPage(<ResetPassword />)
    expect(screen.getByRole('link', { name: 'Request a reset link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    )
    expect(screen.queryByLabelText('Password', { exact: true })).not.toBeInTheDocument()
  })
  it('shows backend field validation and preserves a useful general error', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new ApiError(422, 'Check your details', { email: 'Use a valid work email' }),
    )
    const user = userEvent.setup()
    renderPage(<Login />)
    await user.type(screen.getByLabelText('Email address'), 'synthetic@example.invalid')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'synthetic-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Use a valid work email')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent('Check your details')
  })
  it('does not submit twice while sign-in is pending', async () => {
    vi.spyOn(api, 'login').mockImplementation(() => new Promise(() => {}))
    const user = userEvent.setup()
    renderPage(<Login />)
    await user.type(screen.getByLabelText('Email address'), 'synthetic@example.invalid')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'synthetic-password')
    const button = screen.getByRole('button', { name: 'Sign in' })
    await user.dblClick(button)
    expect(api.login).toHaveBeenCalledTimes(1)
    expect(button).toBeDisabled()
  })
  it('submits the captured reset token and confirmed password to the backend', async () => {
    const request = vi.spyOn(api, 'request').mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderPage(<ResetPassword />, '/reset-password?token=synthetic-single-use-token')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'synthetic-new-password')
    await user.type(screen.getByLabelText('Confirm password'), 'synthetic-new-password')
    await user.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(
      await screen.findByText(
        'Your password has been changed. Sign in again with your new password.',
      ),
    ).toBeVisible()
    expect(request).toHaveBeenCalledWith(
      '/auth/reset-password',
      expect.objectContaining({
        auth: false,
        body: {
          token: 'synthetic-single-use-token',
          password: 'synthetic-new-password',
          password_confirmation: 'synthetic-new-password',
        },
      }),
    )
  })
})
