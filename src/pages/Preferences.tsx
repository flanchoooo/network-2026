import {
  Monitor,
  Moon,
  Sun,
  Check,
  Palette,
  ShieldCheck,
  Building2,
  Mail,
  UserRound,
  ArrowRight,
} from 'lucide-react'
import { useAuth } from '../services/auth'
import { useCapabilities } from '../services/workspace'
import { useTheme } from '../services/theme'
import { roleName } from '../services/types'
import { Link } from 'react-router-dom'
import { ErrorMessage } from '../components/UI'
export function Preferences() {
  const { theme, setTheme } = useTheme()
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow">MAKE YOURSELF AT HOME</span>
          <h1>Your workspace, your way.</h1>
          <p>A little more you. Choose how your workspace looks.</p>
        </div>
        <span className="heading-icon">
          <Palette size={24} />
        </span>
      </div>
      <section className="panel preferences-panel">
        <header className="panel-header">
          <div>
            <h2>Appearance</h2>
            <p>Your preferences are saved on this device.</p>
          </div>
        </header>
        <div className="preferences-body">
          <fieldset>
            <legend>Color mode</legend>
            <p>Choose a lighter canvas or a quieter dark view.</p>
            <div className="theme-options">
              {(
                [
                  { value: 'light', name: 'Light', icon: Sun },
                  { value: 'dark', name: 'Dark', icon: Moon },
                  { value: 'system', name: 'System', icon: Monitor },
                ] as const
              ).map((item) => (
                <label
                  key={item.value}
                  className={`theme-option ${theme.mode === item.value ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={item.value}
                    checked={theme.mode === item.value}
                    onChange={() => setTheme({ ...theme, mode: item.value })}
                  />
                  <div className={`theme-miniature ${item.value}`} aria-hidden="true">
                    <span className="mini-sidebar" />
                    <span className="mini-main">
                      <span />
                      <i />
                      <i />
                    </span>
                  </div>
                  <span>
                    <item.icon size={17} />
                    {item.name}
                    {theme.mode === item.value && <Check size={16} />}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Accent color</legend>
            <p>A considered touch of color, throughout your workspace.</p>
            <div className="accent-options">
              {(
                [
                  { value: 'green', name: 'Forest green' },
                  { value: 'teal', name: 'Deep teal' },
                  { value: 'blue', name: 'Slate blue' },
                ] as const
              ).map((item) => (
                <label
                  key={item.value}
                  className={`accent-option ${theme.accent === item.value ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="accent"
                    checked={theme.accent === item.value}
                    onChange={() => setTheme({ ...theme, accent: item.value })}
                  />
                  <span className={`accent-swatch ${item.value}`}>
                    {theme.accent === item.value && <Check size={15} />}
                  </span>
                  {item.name}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>
    </div>
  )
}
export function Account() {
  const { user } = useAuth()
  const caps = useCapabilities(user!)
  if (!user) return null
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR NETWORK CONNECTION</span>
          <h1>My account.</h1>
          <p>Your details, branch, and workspace access.</p>
        </div>
        <span className="heading-icon">
          <UserRound size={24} />
        </span>
      </div>
      <div className="account-grid">
        <section className="panel">
          <header className="panel-header">
            <div>
              <h2>Personal information</h2>
              <p>Managed by your branch administrator</p>
            </div>
            <UserRound size={19} />
          </header>
          <dl className="account-details">
            <div>
              <dt>Full name</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>
                <Mail size={14} /> Email address
              </dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{roleName[user.role]}</dd>
            </div>
            <div>
              <dt>Account status</dt>
              <dd>
                <span className="status-pill">
                  <span />
                  Active
                </span>
              </dd>
            </div>
            <div>
              <dt>
                <Building2 size={14} /> Assigned branch
              </dt>
              <dd>{caps.data?.branch?.name ?? (caps.isPending ? 'Loading…' : 'Not assigned')}</dd>
            </div>
          </dl>
          <ErrorMessage error={caps.error} />
        </section>
        <aside>
          <section className="panel security-note">
            <ShieldCheck size={26} />
            <h2>Access that stays up to date.</h2>
            <p>
              Your permissions are managed by an administrator. If your responsibilities or branch
              change, your workspace will reflect your updated access.
            </p>
            <Link to="/app/settings" className="text-button">
              Personalize your workspace <ArrowRight size={15} />
            </Link>
          </section>
          <div className="permissions-note">
            <h3>Assigned permissions</h3>
            {user.permissions.length ? (
              <div className="permission-tags">
                {user.permissions.map((p) => (
                  <span key={p}>
                    {(
                      {
                        'users.manage': 'Team management',
                        'flags.manage': 'Operation settings',
                        'reports.read': 'Reporting',
                        'audit.read': 'Audit history',
                        'monitoring.read': 'Monitoring',
                        'docs.read': 'API documentation',
                      } as Record<string, string>
                    )[p] ?? p}
                  </span>
                ))}
              </div>
            ) : (
              <p>Your role and operation permissions determine your access.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
