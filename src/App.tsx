import { Component } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './services/auth'
import { AuthLayout } from './layouts/AuthLayout'
import { WorkspaceLayout } from './layouts/WorkspaceLayout'
import { ForgotPassword, Login, ResetPassword } from './pages/AuthPages'
import { Dashboard } from './pages/Dashboard'
import { Account, Preferences } from './pages/Preferences'
import { allowed } from './services/access'
import type { Area } from './services/access'
import { useCapabilities } from './services/workspace'
import {
  SendMoney,
  VerifyOperation,
  TransactionList,
  TransferLookup,
  TransferDetail,
} from './pages/Transactions'
import { Expenses, ExpenseDetail } from './pages/Expenses'
import {
  Users,
  UserEditor,
  CatalogList,
  CatalogEditor,
  OperationSettings,
} from './pages/Administration'
import { Reports, Audit } from './pages/Reports'
import { LoadingScreen, NotFound } from './components/UI'
function Protected() {
  const state = useAuth(),
    location = useLocation()
  if (state.status === 'initializing') return <LoadingScreen />
  if (state.status === 'guest')
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return <Outlet />
}
function Gate({ area }: { area: Area }) {
  const { user } = useAuth()
  const caps = useCapabilities(user!)
  if ((area === 'send' || area === 'cashout') && caps.isPending) return <LoadingScreen />
  return user && allowed(area, user, caps.data) ? (
    <Outlet />
  ) : (
    <div className="standalone">
      <h1>Access unavailable</h1>
      <p>Your current account, branch or operation settings do not allow this page.</p>
      <a className="button secondary" href="/app">
        Back to overview
      </a>
    </div>
  )
}
function Public() {
  const state = useAuth()
  return state.status === 'initializing' ? <LoadingScreen /> : <Outlet />
}
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="standalone">
        <h1>Something interrupted your workspace.</h1>
        <p>Please reload the page to reconnect.</p>
        <button className="button primary" onClick={() => window.location.reload()}>
          Reload workspace
        </button>
      </div>
    ) : (
      this.props.children
    )
  }
}
export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route element={<Public />}>
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>
          </Route>
          <Route element={<Protected />}>
            <Route path="/app" element={<WorkspaceLayout />}>
              <Route index element={<Dashboard />} />
              <Route element={<Gate area="send" />}>
                <Route path="send" element={<SendMoney />} />
                <Route path="transfers/:id/summary" element={<TransferDetail summary />} />
              </Route>
              <Route element={<Gate area="cashout" />}>
                <Route path="cashout" element={<VerifyOperation />} />
              </Route>
              <Route element={<Gate area="transactions" />}>
                <Route path="transactions" element={<TransactionList />} />
                <Route path="transfer-lookup" element={<TransferLookup />} />
                <Route path="transfers/:id" element={<TransferDetail />} />
              </Route>
              <Route element={<Gate area="reversal" />}>
                <Route path="reversals" element={<VerifyOperation reversal />} />
              </Route>
              <Route element={<Gate area="request-expense" />}>
                <Route path="expenses/new" element={<ExpenseDetail />} />
              </Route>
              <Route element={<Gate area="expenses" />}>
                <Route path="expenses" element={<Expenses />} />
                <Route path="expenses/:id" element={<ExpenseDetail />} />
              </Route>
              <Route element={<Gate area="users" />}>
                <Route path="users" element={<Users />} />
                <Route path="users/:id" element={<UserEditor />} />
              </Route>
              <Route element={<Gate area="catalog" />}>
                <Route path="catalog/:kind" element={<CatalogList />} />
                <Route path="catalog/:kind/:id" element={<CatalogEditor />} />
              </Route>
              <Route element={<Gate area="flags" />}>
                <Route path="operation-settings" element={<OperationSettings />} />
              </Route>
              <Route element={<Gate area="reports" />}>
                <Route path="reports" element={<Reports />} />
              </Route>
              <Route element={<Gate area="audit" />}>
                <Route path="audit" element={<Audit />} />
              </Route>
              <Route path="account" element={<Account />} />
              <Route path="settings" element={<Preferences />} />
            </Route>
          </Route>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  )
}
