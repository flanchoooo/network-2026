import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  ArrowLeftRight,
  Building2,
  CalendarDays,
  Check,
  Clock3,
  FileBarChart2,
  Globe2,
  RefreshCw,
  ShieldCheck,
  Users,
  WalletCards,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../services/auth'
import { useActivity, useCapabilities, useDashboard } from '../services/workspace'
import { Empty, ErrorMessage, Spinner } from '../components/UI'
import { roleName } from '../services/types'
const zone = 'Africa/Harare'
const count = (n: number | undefined) =>
  n === undefined ? '—' : new Intl.NumberFormat('en').format(n)
function Metric({
  label,
  value,
  description,
  icon,
}: {
  label: string
  value: string
  description: string
  icon: ReactNode
}) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon">{icon}</span>
      </div>
      <strong className="metric-value">{value}</strong>
      <span className="metric-caption">{description}</span>
    </article>
  )
}
export function Dashboard() {
  const { user } = useAuth()
  const dashboard = useDashboard(user!),
    activity = useActivity(user!),
    capabilities = useCapabilities(user!)
  if (!user) return null
  const data = dashboard.data,
    isTeller = user.role === 'teller',
    hour = Number(
      new Intl.DateTimeFormat('en', { hour: 'numeric', hour12: false, timeZone: zone }).format(
        new Date(),
      ),
    ),
    greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const first = user.name.split(' ')[0]
  const today = new Intl.DateTimeFormat('en', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: zone,
  }).format(new Date())
  const dayCount = data?.by_currency?.reduce((sum, c) => sum + c.sent_count, 0),
    cashCount = data?.by_currency?.reduce((sum, c) => sum + c.received_count, 0)
  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR WORKSPACE, AT A GLANCE</span>
          <h1>
            {greeting}, {first}
            <span className="greeting-dot">.</span>
          </h1>
          <p>Here’s what’s happening across your {isTeller ? 'day' : 'network'}.</p>
        </div>
        <div className="date-chip">
          <CalendarDays size={16} />
          {today}
        </div>
      </div>
      <section className="welcome-banner">
        <div className="banner-copy">
          <span className="banner-kicker">
            <span /> CONNECTED TO YOUR WORKSPACE
          </span>
          <h2>
            Every connection
            <br />
            starts with your team.
          </h2>
          <p>
            {isTeller
              ? 'Your daily activity and branch access, in one place.'
              : 'A clear view of your branches, your people, and your network.'}
          </p>
          <Link className="banner-link" to="/app/account">
            View your account <ArrowRight size={16} />
          </Link>
        </div>
        <div className="banner-art" aria-hidden="true">
          <div className="banner-orbit outer" />
          <div className="banner-orbit inner" />
          <div className="banner-art-icon">
            <Globe2 size={69} strokeWidth={0.8} />
          </div>
          <span className="banner-node first">
            <Building2 size={19} />
          </span>
          <span className="banner-node second">
            <ArrowLeftRight size={19} />
          </span>
          <span className="banner-spark" />
        </div>
        <div className="banner-tag">
          <ShieldCheck size={14} /> {roleName[user.role]} access
        </div>
      </section>
      <div className="section-intro">
        <h2>{isTeller ? 'Today at a glance' : 'Network at a glance'}</h2>
        <button
          className="text-button"
          disabled={dashboard.isFetching || activity.isFetching}
          onClick={() => {
            void dashboard.refetch()
            if (user.role !== 'reports') void activity.refetch()
          }}
        >
          <RefreshCw size={14} className={dashboard.isFetching ? 'spin' : ''} /> Refresh
        </button>
      </div>
      <ErrorMessage error={dashboard.error} />
      <div className="metrics-grid">
        {isTeller ? (
          <>
            <Metric
              label="Transfers today"
              value={count(dayCount)}
              description="Sent by you · UTC day"
              icon={<ArrowUpRight size={19} />}
            />
            <Metric
              label="Cash-outs today"
              value={count(cashCount)}
              description="Paid out by you · UTC day"
              icon={<ArrowDownLeft size={19} />}
            />
            <Metric
              label="Currencies today"
              value={count(data?.by_currency?.length)}
              description="Your activity, separated by currency"
              icon={<WalletCards size={19} />}
            />
          </>
        ) : (
          <>
            <Metric
              label="Recorded transfers"
              value={count(data?.total_transactions)}
              description="Across all branches · All time"
              icon={<ArrowLeftRight size={19} />}
            />
            <Metric
              label="Active branches"
              value={count(data?.active_branches)}
              description="Branches across your network"
              icon={<Building2 size={19} />}
            />
            <Metric
              label="Active tellers"
              value={count(data?.active_tellers)}
              description="Your active, connected team"
              icon={<Users size={19} />}
            />
          </>
        )}
      </div>
      <div className="dashboard-grid">
        <section className="panel activity-panel">
          <header className="panel-header">
            <div>
              <h2>{isTeller ? 'Your activity' : 'Branch activity'}</h2>
              <p>
                {isTeller
                  ? 'Today’s totals by currency · UTC'
                  : 'Recorded transfers across your branches'}
              </p>
            </div>
            <span className="subtle-icon">
              {isTeller ? <WalletCards size={19} /> : <Building2 size={19} />}
            </span>
          </header>
          {dashboard.isPending && !(isTeller && !user.branch_id) ? (
            <div className="panel-loading" role="status">
              <Spinner /> Loading activity…
            </div>
          ) : dashboard.isError ? (
            <Empty title="Activity unavailable">Use Refresh to try again.</Empty>
          ) : isTeller ? (
            data?.by_currency?.length ? (
              <div className="currency-list">
                {data.by_currency.map((c) => (
                  <div className="currency-row" key={c.currency_id}>
                    <span className="currency-mark">{c.code.slice(0, 2)}</span>
                    <div className="currency-name">
                      <strong>{c.code}</strong>
                      <span>
                        {c.sent_count} sent · {c.received_count} received
                      </span>
                    </div>
                    <div className="currency-amounts">
                      <strong>
                        {c.sent_total}
                        <small> sent</small>
                      </strong>
                      <span>{c.received_total} received</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                title={user.branch_id ? 'A fresh start to your day' : 'A branch makes it yours'}
                icon={<ArrowLeftRight size={24} />}
              >
                {user.branch_id
                  ? 'Your transfers and cash-outs will appear here once you start working.'
                  : 'Ask an administrator to assign your branch before you start transacting.'}
              </Empty>
            )
          ) : data?.branches_performance?.length ? (
            <div className="branch-list">
              {data.branches_performance.slice(0, 6).map((b, i) => (
                <div className="branch-row" key={b.sender_branch_id ?? 'unassigned'}>
                  <span className="branch-rank">{String(i + 1).padStart(2, '0')}</span>
                  <div className="branch-row-content">
                    <div>
                      <strong>{b.branch ?? 'Unassigned branch'}</strong>
                      <span>{count(b.transactions)} transfers</span>
                    </div>
                    <div className="performance-track">
                      <span
                        style={{
                          width: `${Math.min(100, (b.transactions / Math.max(1, data.total_transactions ?? 1)) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="Your network is ready" icon={<Building2 size={24} />}>
              Branch activity will appear here as your team starts transacting.
            </Empty>
          )}
        </section>
        <aside className="panel access-panel">
          <header className="panel-header">
            <div>
              <h2>Your workspace</h2>
              <p>Account and access overview</p>
            </div>
            <ShieldCheck size={19} />
          </header>
          <div className="branch-identity">
            <span className="branch-identity-icon">
              <Building2 size={23} />
            </span>
            <strong>
              {capabilities.data?.branch?.name ??
                (capabilities.isPending ? 'Loading your branch…' : 'Branch not assigned')}
            </strong>
            <span>
              {capabilities.data?.branch?.code ?? 'Contact your administrator for branch access'}
            </span>
          </div>
          <ErrorMessage error={capabilities.error} />
          <div className="access-list">
            <div>
              <span>Account status</span>
              <span className="status-pill">
                <span />
                Active
              </span>
            </div>
            <div>
              <span>Workspace role</span>
              <strong>{roleName[user.role]}</strong>
            </div>
            {user.role !== 'reports' && (
              <>
                <div>
                  <span>Send permission</span>
                  <span className={capabilities.data?.can_send_money ? 'access-yes' : 'muted'}>
                    {capabilities.isPending ? (
                      'Checking…'
                    ) : capabilities.data?.can_send_money ? (
                      <>
                        <Check size={13} /> Enabled
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </span>
                </div>
                <div>
                  <span>Cash-out permission</span>
                  <span className={capabilities.data?.can_cash_out ? 'access-yes' : 'muted'}>
                    {capabilities.isPending ? (
                      'Checking…'
                    ) : capabilities.data?.can_cash_out ? (
                      <>
                        <Check size={13} /> Enabled
                      </>
                    ) : (
                      'Unavailable'
                    )}
                  </span>
                </div>
              </>
            )}
          </div>
          <Link className="button secondary full" to="/app/account">
            My account <ArrowRight size={15} />
          </Link>
        </aside>
      </div>
      {user.role !== 'reports' && (
        <section className="panel recent-panel">
          <header className="panel-header">
            <div>
              <h2>Recent activity</h2>
              <p>
                {isTeller
                  ? 'Your latest sends and cash-outs'
                  : 'Latest sends and cash-outs across the network'}{' '}
                · Last 24 hours
              </p>
            </div>
            <span className="panel-tag">
              <Clock3 size={13} /> Harare time
            </span>
          </header>
          <ErrorMessage error={activity.error} />
          {activity.isPending ? (
            <div className="panel-loading" role="status">
              <Spinner /> Loading recent activity…
            </div>
          ) : activity.isError ? (
            <Empty title="Activity unavailable">Use Refresh to try again.</Empty>
          ) : activity.data?.items.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Activity</th>
                    <th>Destination amount</th>
                    <th>Status</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.data.items.map((a) => (
                    <tr key={`${a.type}-${a.transaction_id}-${a.payout_id ?? ''}`}>
                      <td className="reference-cell">
                        <Link to={`/app/transfers/${a.transaction_id}`}>{a.reference}</Link>
                      </td>
                      <td>
                        <span className={`activity-type ${a.type}`}>
                          <span>
                            {a.type === 'send' ? (
                              <ArrowUpRight size={14} />
                            ) : (
                              <ArrowDownLeft size={14} />
                            )}
                          </span>
                          {a.type === 'send' ? 'Money sent' : 'Cash-out'}
                        </span>
                      </td>
                      <td className="amount-cell">
                        {a.amount}
                        <small>
                          {a.currency_id ? `Currency #${a.currency_id}` : 'Legacy currency'}
                        </small>
                      </td>
                      <td>
                        <span className={`transaction-status ${a.status.toLowerCase()}`}>
                          {a.status.toLowerCase().replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td className="muted">
                        {new Intl.DateTimeFormat('en', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: zone,
                        }).format(new Date(a.time))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No recent activity" icon={<FileBarChart2 size={24} />}>
              When a transaction is recorded, you’ll see it here. Nothing to catch up on just yet.
            </Empty>
          )}
        </section>
      )}
    </div>
  )
}
