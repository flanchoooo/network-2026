import { useRef } from 'react'
import { NavLink, Outlet, useLocation, Link } from 'react-router-dom'
import {
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  Building2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Users,
  X,
  ClipboardList,
  UserRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../services/auth'
import { api } from '../services/api'
import { useCapabilities } from '../services/workspace'
import { roleName } from '../services/types'
import { Brand } from '../components/Brand'
export function WorkspaceLayout() {
  const { user } = useAuth()
  const drawer = useRef<HTMLDialogElement>(null),
    logout = useRef<HTMLDialogElement>(null)
  const location = useLocation()
  const capabilities = useCapabilities(user!)
  if (!user) return null
  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  const title = location.pathname.endsWith('/settings')
    ? 'Appearance'
    : location.pathname.endsWith('/account')
      ? 'My account'
      : ((
          {
            send: 'Send money',
            cashout: 'Cash-out',
            transactions: 'Transactions',
            transfers: 'Transaction details',
            expenses: 'Expenses',
            users: 'Team members',
            catalog: 'Configuration',
            reports: 'Reports',
            audit: 'Audit trail',
            reversals: 'Reversals',
            'operation-settings': 'Operation settings',
            'transfer-lookup': 'Find payout',
          } as Record<string, string>
        )[location.pathname.split('/')[2]] ?? 'Overview')
  const destinations: Record<string, string> = {
    'Send money': 'send',
    'Cash-out': 'cashout',
    Transactions: 'transactions',
    Expenses: 'expenses',
    'Team members': 'users',
    Configuration: 'catalog/branches',
    Reports: 'reports',
    'Audit trail': 'audit',
    'Operation settings': 'operation-settings',
    Reversals: 'reversals',
  }
  const navigationLink = (title: string, Icon: LucideIcon) => (
    <li key={title}>
      <NavLink className="nav-item" to={'/app/' + destinations[title]}>
        <Icon size={19} />
        <span>{title}</span>
      </NavLink>
    </li>
  )
  const links = (mobile = false) => (
    <>
      <div className="sidebar-brand">
        <Brand />
        {mobile && (
          <button
            className="icon-button"
            aria-label="Close navigation"
            onClick={() => drawer.current?.close()}
          >
            <X size={20} />
          </button>
        )}
      </div>
      <div className="workspace-label">
        <span className="workspace-monogram">N</span>
        <span>
          Branch workspace<small>Network Connection</small>
        </span>
        <ChevronDown size={14} />
      </div>
      <nav
        aria-label={mobile ? 'Mobile navigation' : 'Main navigation'}
        onClick={() => {
          if (mobile) drawer.current?.close()
        }}
      >
        <span className="nav-label">WORKSPACE</span>
        <ul>
          <li>
            <NavLink className="nav-item" to="/app" end>
              <LayoutDashboard size={19} />
              <span>Overview</span>
              <span className="active-dot" />
            </NavLink>
          </li>
        </ul>
        {user.role !== 'reports' && (
          <>
            <span className="nav-label">OPERATIONS</span>
            <ul>
              {capabilities.data?.can_send_money && navigationLink('Send money', ArrowUpRight)}
              {capabilities.data?.can_cash_out && navigationLink('Cash-out', Banknote)}
              {navigationLink('Transactions', ArrowLeftRight)}
              {(['super_admin', 'admin'].includes(user.role) ||
                (user.role === 'teller' && !!user.branch_id)) &&
                navigationLink('Expenses', ReceiptText)}
            </ul>
          </>
        )}
        {(user.permissions.includes('users.manage') ||
          user.permissions.includes('reports.read') ||
          user.permissions.includes('audit.read')) && (
          <>
            <span className="nav-label">MANAGEMENT</span>
            <ul>
              {user.permissions.includes('users.manage') && navigationLink('Team members', Users)}
              {user.role === 'super_admin' && navigationLink('Configuration', Building2)}
              {user.permissions.includes('flags.manage') &&
                navigationLink('Operation settings', Settings2)}
              {user.role === 'super_admin' && navigationLink('Reversals', ArrowLeftRight)}
              {user.permissions.includes('reports.read') &&
                ['admin', 'super_admin', 'reports'].includes(user.role) &&
                navigationLink('Reports', FileBarChart2)}
              {user.permissions.includes('audit.read') &&
                navigationLink('Audit trail', ClipboardList)}
            </ul>
          </>
        )}
        <span className="nav-label">PERSONAL</span>
        <ul>
          <li>
            <NavLink className="nav-item" to="/app/account">
              <UserRound size={19} />
              <span>My account</span>
            </NavLink>
          </li>
          <li>
            <NavLink className="nav-item" to="/app/settings">
              <Settings2 size={19} />
              <span>Appearance</span>
            </NavLink>
          </li>
        </ul>
      </nav>
      <div className="sidebar-bottom">
        <div className="help-note">
          <span className="help-icon">
            <CircleHelp size={19} />
          </span>
          <strong>Need a hand?</strong>
          <p>Your administrator can help with access and branch settings.</p>
        </div>
        <button
          className="sidebar-profile"
          onClick={() => logout.current?.showModal()}
          aria-label="Sign out of your account"
        >
          <span className="avatar">{initials}</span>
          <span>
            <strong>{user.name}</strong>
            <small>{roleName[user.role]}</small>
          </span>
          <LogOut size={17} />
        </button>
      </div>
    </>
  )
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="desktop-sidebar">{links()}</aside>
      <dialog
        className="mobile-drawer"
        ref={drawer}
        onClick={(e) => {
          if (e.target === e.currentTarget) drawer.current?.close()
        }}
        aria-label="Navigation"
      >
        <div className="mobile-drawer-inner">{links(true)}</div>
      </dialog>
      <div className="workspace-body">
        <header className="workspace-header">
          <div className="header-left">
            <button
              className="icon-button menu-button"
              aria-label="Open navigation"
              onClick={() => drawer.current?.showModal()}
            >
              <Menu size={22} />
            </button>
            <span className="breadcrumb">
              Workspace <ChevronRight size={14} />
              <strong>{title}</strong>
            </span>
          </div>
          <div className="header-right">
            <span className="branch-chip">
              <Building2 size={15} />
              {capabilities.data?.branch?.name ??
                (capabilities.isPending ? 'Loading branch…' : 'No branch assigned')}
            </span>
            <span className="header-divider" />
            <Link className="header-profile" to="/app/account" aria-label="View my account">
              <span className="avatar small">{initials}</span>
              <span>
                <strong>{user.name}</strong>
                <small>{roleName[user.role]}</small>
              </span>
              <ChevronDown size={14} />
            </Link>
          </div>
        </header>
        <main className="workspace-content" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
        <footer className="workspace-footer">
          <span>© {new Date().getFullYear()} Network Connection</span>
          <span>
            <ShieldCheck size={13} /> Your workspace. Securely connected.
          </span>
        </footer>
      </div>
      <dialog ref={logout} className="confirm-dialog" aria-labelledby="logout-title">
        <div className="dialog-icon">
          <LogOut size={23} />
        </div>
        <h2 id="logout-title">Sign out of your workspace?</h2>
        <p>You’ll need to sign in again to continue.</p>
        <div className="dialog-actions">
          <button className="button secondary" autoFocus onClick={() => logout.current?.close()}>
            Stay signed in
          </button>
          <button
            className="button primary"
            onClick={() => {
              logout.current?.close()
              void api.logout()
            }}
          >
            Sign out
          </button>
        </div>
      </dialog>
    </div>
  )
}
