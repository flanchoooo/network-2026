import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../services/api'
import { useAuth } from '../services/auth'
import { options, params, text, label } from '../services/operations'
import type { Row, ResultPage } from '../services/operations'
import {
  Confirm,
  Details,
  Feedback,
  FormFields,
  Page,
  Panel,
  Pagination,
  QueryState,
  Submit,
  Table,
  formBody,
  useAction,
  useResource,
} from '../components/Workflow'
import type { Spec } from '../components/Workflow'
export function Users() {
  const [page, setPage] = useState(0),
    [filters, setFilters] = useState<Row>({}),
    query = useResource<ResultPage>('/users?' + params({ ...filters, page, size: 15 }))
  const spec: Spec[] = [
    { key: 'q', name: 'Search name or email' },
    { key: 'role', options: ['admin', 'super_admin', 'teller', 'reports'] },
    { key: 'status', options: ['active', 'suspended'] },
  ]
  return (
    <Page
      title="Team members"
      description="Manage account activation, branches and operation access."
      actions={
        <Link className="button primary" to="/app/users/new">
          Add team member
        </Link>
      }
    >
      <Panel title="Find a team member">
        <form
          onSubmit={(e) => {
            setFilters(formBody(e, spec))
            setPage(0)
          }}
        >
          <FormFields spec={spec} />
          <Submit busy={false}>Search</Submit>
        </form>
      </Panel>
      <section className="panel">
        <QueryState query={query}>
          <Table
            data={query.data?.items ?? []}
            columns={['name', 'email', 'role', 'status', 'branch_id']}
            link={(r) => `/app/users/${r.id}`}
          />
        </QueryState>
        <Pagination data={query.data} page={page} setPage={setPage} />
      </section>
    </Page>
  )
}
export function UserEditor() {
  const { id } = useParams(),
    isNew = id === 'new',
    { user } = useAuth(),
    isRoot = user!.role === 'super_admin',
    navigate = useNavigate(),
    query = useResource<Row>(`/users/${id}`, !isNew),
    choices = useResource<Row>('/users/options'),
    grants = useResource<Row>(`/users/${id}/permissions`, !isNew && isRoot),
    action = useAction(),
    [pending, setPending] = useState<Row | null>(null),
    [grantChanges, setGrantChanges] = useState<string[] | null>(null)
  const data = query.data ?? {},
    spec: Spec[] = [
      { key: 'name', required: true },
      { key: 'email', type: 'email', required: true },
      {
        key: 'password',
        name: isNew ? 'Initial password' : 'New password (leave blank to keep current)',
        type: 'password',
        required: isNew,
        maxLength: 72,
      },
      { key: 'branch_id', options: options(choices.data?.branches), required: true },
      { key: 'role', options: (choices.data?.roles as string[]) ?? [], required: true },
      { key: 'status', options: ['active', 'suspended'], required: true },
      { key: 'can_send_money', type: 'checkbox' },
      { key: 'can_cash_out', type: 'checkbox' },
    ]
  return (
    <Page
      title={isNew ? 'Add team member' : text(data.name ?? 'Team member')}
      description="Access changes take effect on backend requests immediately."
      actions={
        <Link className="button secondary" to="/app/users">
          Back to team
        </Link>
      }
    >
      <Feedback action={action} />
      <QueryState query={isNew ? choices : query}>
        <Panel title="Account information">
          <QueryState query={choices}>
            {pending ? (
              <>
                <Details
                  data={pending}
                  keys={[
                    'name',
                    'email',
                    'branch_id',
                    'role',
                    'status',
                    'can_send_money',
                    'can_cash_out',
                  ]}
                />
                <div className="toolbar">
                  <button className="button secondary" onClick={() => setPending(null)}>
                    Edit details
                  </button>
                  <Confirm
                    label="Save account"
                    title="Apply these account changes?"
                    busy={action.busy}
                    onConfirm={() =>
                      void action.run(async () => {
                        const result = await api.request<Row>(isNew ? '/users' : `/users/${id}`, {
                          method: isNew ? 'POST' : 'PUT',
                          body: pending,
                        })
                        setPending(null)
                        if (isNew) navigate(`/app/users/${result.id}`)
                        else await api.syncUser()
                      }, 'Account saved.')
                    }
                  />
                </div>
              </>
            ) : (
              <form
                key={text(data.version)}
                onSubmit={(e) => {
                  const body = formBody(e, spec)
                  if (!body.password) delete body.password
                  setPending({ ...body, ...(!isNew ? { version: data.version } : {}) })
                }}
              >
                <FormFields spec={spec} data={data} errors={action.fields} />
                <Submit busy={action.busy}>Review changes</Submit>
              </form>
            )}
          </QueryState>
        </Panel>
        {!isNew && (
          <Panel title="Effective permissions">
            <div className="permission-tags">
              {((data.permissions as string[]) ?? []).map((p) => (
                <span key={p}>{p}</span>
              ))}
            </div>
            <p className="workflow-hint">
              Includes inherited role permissions. Changing direct grants does not remove
              permissions inherited from a role.
            </p>
          </Panel>
        )}
        {!isNew && isRoot && (
          <Panel title="Direct permission grants">
            <QueryState query={grants}>
              <form
                key={text(grants.data?.version)}
                onSubmit={(e) => {
                  e.preventDefault()
                  setGrantChanges(new FormData(e.currentTarget).getAll('permissions').map(String))
                }}
              >
                <div className="check-grid">
                  {((choices.data?.permissions as string[]) ?? [])
                    .filter((p) =>
                      data.role === 'reports'
                        ? ['reports.read', 'audit.read', 'docs.read'].includes(p)
                        : data.role === 'teller'
                          ? !['users.manage', 'flags.manage'].includes(p)
                          : true,
                    )
                    .map((p) => (
                      <label className="checkbox-label" key={p}>
                        <input
                          type="checkbox"
                          name="permissions"
                          value={p}
                          defaultChecked={((grants.data?.permissions as string[]) ?? []).includes(
                            p,
                          )}
                        />
                        {p}
                      </label>
                    ))}
                </div>
                <Submit busy={action.busy}>Review direct grants</Submit>
              </form>
              {grantChanges && (
                <div className="review-box">
                  <p>Selected direct grants: {grantChanges.join(', ') || 'None'}</p>
                  <Confirm
                    label="Apply direct grants"
                    title="Replace direct permission assignments?"
                    busy={action.busy}
                    onConfirm={() =>
                      void action.run(async () => {
                        await api.request(`/users/${id}/permissions`, {
                          method: 'PUT',
                          body: { version: grants.data?.version, permissions: grantChanges },
                        })
                        setGrantChanges(null)
                        await api.syncUser()
                      }, 'Direct permissions updated.')
                    }
                  />
                </div>
              )}
            </QueryState>
          </Panel>
        )}
      </QueryState>
    </Page>
  )
}
const numeric = (key: string, required = false, step = '.01'): Spec => ({
  key,
  type: 'number',
  min: '0',
  step,
  required,
})
function catalogSpec(kind: string, currencies: unknown): Spec[] {
  const status: Spec = { key: 'status', options: ['active', 'inactive'], required: true }
  if (kind === 'branches')
    return [
      { key: 'name', required: true },
      { key: 'code', required: true, maxLength: 50 },
      { key: 'location', required: true },
      status,
    ]
  if (kind === 'currencies')
    return [
      { key: 'code', required: true, maxLength: 10 },
      { key: 'name', required: true },
      { key: 'symbol', maxLength: 10 },
      { ...numeric('decimals', true, '1'), min: '0' },
      status,
    ]
  const dates: Spec[] = [
    { key: 'effective_from', name: 'Effective from (UTC ISO timestamp)', required: true },
    { key: 'effective_to', name: 'Effective to (UTC ISO timestamp, optional)' },
  ]
  if (kind === 'fees')
    return [
      { key: 'name', required: true },
      numeric('percent'),
      numeric('fixed'),
      numeric('min'),
      ...dates,
      status,
    ]
  return [
    { key: 'source_currency_id', required: true, options: options(currencies) },
    { key: 'destination_currency_id', required: true, options: options(currencies) },
    { ...numeric('rate', true, '.00000001'), min: '.00000001' },
    numeric('margin'),
    numeric('min_destination_amount'),
    numeric('max_destination_amount'),
    ...dates,
  ]
}
export const catalogKinds = ['branches', 'currencies', 'fees', 'fx-rates']
export function CatalogList() {
  const { kind = 'branches' } = useParams(),
    [page, setPage] = useState(0),
    query = useResource<ResultPage>(`/${kind}?page=${page}&size=15`, catalogKinds.includes(kind))
  return (
    <Page
      title="Configuration"
      description="Versioned branch, currency, fee and exchange-rate management."
      actions={
        <Link className="button primary" to={`/app/catalog/${kind}/new`}>
          Add{' '}
          {kind === 'fx-rates'
            ? 'exchange rate'
            : ((
                { branches: 'branch', currencies: 'currency', fees: 'fee' } as Record<
                  string,
                  string
                >
              )[kind] ?? 'record')}
        </Link>
      }
    >
      <div className="tabs">
        {catalogKinds.map((k) => (
          <Link
            key={k}
            className={kind === k ? 'selected' : ''}
            to={`/app/catalog/${k}`}
            onClick={() => setPage(0)}
          >
            {label(k.replace('-', ' '))}
          </Link>
        ))}
      </div>
      <section className="panel">
        <QueryState query={query}>
          <Table
            data={query.data?.items ?? []}
            columns={
              kind === 'branches'
                ? ['name', 'code', 'location', 'status']
                : kind === 'currencies'
                  ? ['code', 'name', 'decimals', 'status']
                  : kind === 'fees'
                    ? ['name', 'percent', 'fixed', 'min', 'status']
                    : [
                        'source_currency_id',
                        'destination_currency_id',
                        'rate',
                        'margin',
                        'effective_from',
                        'effective_to',
                      ]
            }
            link={(r) => `/app/catalog/${kind}/${r.id}`}
          />
        </QueryState>
        <Pagination data={query.data} page={page} setPage={setPage} />
      </section>
    </Page>
  )
}
export function CatalogEditor() {
  const { kind = 'branches', id } = useParams(),
    isNew = id === 'new',
    navigate = useNavigate(),
    valid = catalogKinds.includes(kind),
    query = useResource<Row>(`/${kind}/${id}`, !isNew && valid),
    currency = useResource<ResultPage>('/currencies?size=100', kind === 'fx-rates'),
    branches = useResource<ResultPage>('/branches?size=100', kind === 'branches'),
    action = useAction(),
    [reassign, setReassign] = useState(''),
    [force, setForce] = useState(false),
    data = query.data ?? {},
    spec = catalogSpec(kind, currency.data?.items)
  const active = kind === 'fx-rates' ? !data.effective_to : data.status === 'active'
  return (
    <Page
      title={`${isNew ? 'Add' : 'Edit'} ${kind === 'fx-rates' ? 'exchange rate' : (({ branches: 'branch', currencies: 'currency', fees: 'fee' } as Record<string, string>)[kind] ?? 'record')}`}
      description="Changes are version checked. Existing financial history remains under backend integrity rules."
      actions={
        <Link className="button secondary" to={`/app/catalog/${kind}`}>
          Back to configuration
        </Link>
      }
    >
      <Feedback action={action} />
      {valid && (
        <QueryState query={isNew ? { isPending: false, error: null } : query}>
          <Panel title="Record information">
            {(kind === 'fees' || kind === 'fx-rates') && (
              <p className="workflow-hint">
                Enter timestamps with a timezone, for example 2026-10-15T00:00:00Z. Leave the end
                timestamp blank for an open interval.
              </p>
            )}
            <QueryState query={kind === 'fx-rates' ? currency : { isPending: false, error: null }}>
              <form
                key={text(data.version)}
                onSubmit={(e) => {
                  const body = formBody(e, spec)
                  if (kind === 'currencies') body.decimals = Number(body.decimals)
                  void action.run(async () => {
                    const saved = await api.request<Row>(isNew ? `/${kind}` : `/${kind}/${id}`, {
                      method: isNew ? 'POST' : 'PUT',
                      body: { ...body, ...(!isNew ? { version: data.version } : {}) },
                    })
                    if (isNew) navigate(`/app/catalog/${kind}/${saved.id}`)
                  }, 'Record saved.')
                }}
              >
                <FormFields
                  spec={spec}
                  data={isNew ? { status: 'active', decimals: 2 } : data}
                  errors={action.fields}
                />
                <Submit busy={action.busy} />
              </form>
            </QueryState>
          </Panel>
          {!isNew && (
            <Panel title="Record status">
              <div className="toolbar">
                <Confirm
                  label={active ? 'Deactivate' : 'Activate'}
                  title={`${active ? 'Deactivate' : 'Activate'} this record?`}
                  busy={action.busy}
                  onConfirm={() =>
                    void action.run(async () => {
                      await api.request(`/${kind}/${id}/${active ? 'deactivate' : 'activate'}`, {
                        method: 'PATCH',
                        body: { version: data.version },
                      })
                    }, 'Status updated.')
                  }
                />
              </div>
              <div className="danger-zone">
                <h3>Delete record</h3>
                <p className="workflow-hint">
                  Deletion is permanent. Prefer deactivation when preserving history is appropriate.
                  Database references may prevent deletion.
                </p>
                {kind === 'branches' && (
                  <label className="field">
                    <span>Reassign affected users and transactions</span>
                    <select value={reassign} onChange={(e) => setReassign(e.target.value)}>
                      <option value="">Leave affected records unassigned</option>
                      {branches.data?.items
                        .filter((b) => text(b.id) !== id)
                        .map((b) => (
                          <option key={text(b.id)} value={text(b.id)}>
                            {text(b.name)}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {kind === 'fx-rates' && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={force}
                      onChange={(e) => setForce(e.target.checked)}
                    />
                    Detach references from historical transactions if necessary
                  </label>
                )}
                <Confirm
                  label="Delete record"
                  title="Permanently delete this record?"
                  busy={action.busy}
                  onConfirm={() =>
                    void action.run(async () => {
                      await api.request(
                        `/${kind}/${id}?` +
                          params({ version: data.version, reassign_to: reassign, force }),
                        { method: 'DELETE' },
                      )
                      navigate(`/app/catalog/${kind}`)
                    })
                  }
                />
              </div>
            </Panel>
          )}
        </QueryState>
      )}
    </Page>
  )
}
export function OperationSettings() {
  const query = useResource<Row>('/feature-flags'),
    action = useAction(),
    [pending, setPending] = useState<Row | null>(null)
  const spec: Spec[] = [
    { key: 'send_enabled', name: 'Allow send-money operations', type: 'checkbox' },
    { key: 'cashout_enabled', name: 'Allow cash-out operations', type: 'checkbox' },
  ]
  return (
    <Page
      title="Operation settings"
      description="Global OFF blocks every role, including super administrators."
    >
      <Feedback action={action} />
      <QueryState query={query}>
        <Panel title="Global operation availability">
          <form
            key={text(query.data?.version)}
            onSubmit={(e) => setPending({ ...formBody(e, spec), version: query.data?.version })}
          >
            <FormFields spec={spec} data={query.data} />
            <Submit busy={action.busy}>Review changes</Submit>
          </form>
          {pending && (
            <div className="review-box">
              <Details data={pending} keys={['send_enabled', 'cashout_enabled']} />
              <Confirm
                label="Apply global settings"
                title="Change availability across the network?"
                busy={action.busy}
                onConfirm={() =>
                  void action.run(async () => {
                    await api.request('/feature-flags', { method: 'PUT', body: pending })
                    setPending(null)
                  }, 'Global settings updated.')
                }
              />
            </div>
          )}
        </Panel>
      </QueryState>
    </Page>
  )
}
