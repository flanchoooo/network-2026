import { useState } from 'react'
import { params, rows, dayInstant, text } from '../services/operations'
import type { Row, ResultPage } from '../services/operations'
import {
  Download,
  FormFields,
  Page,
  Panel,
  Pagination,
  QueryState,
  Submit,
  Table,
  formBody,
  useResource,
} from '../components/Workflow'
import type { Spec } from '../components/Workflow'
const reports: Record<string, { name: string; columns: string[] }> = {
  transactions: {
    name: 'Transactions',
    columns: [
      'reference',
      'sender_name',
      'receiver_name',
      'source_currency',
      'source_amount',
      'destination_currency',
      'destination_amount',
      'fees',
      'status',
      'created_at',
    ],
  },
  rbz: {
    name: 'RBZ report',
    columns: [
      'sender_name',
      'sender_phone',
      'receiver_name',
      'receiver_phone',
      'source_currency',
      'source_amount',
      'destination_currency',
      'destination_amount',
      'source_of_funds',
      'gender',
      'district_branch',
      'created_at',
    ],
  },
  'teller-summaries': { name: 'Teller summaries', columns: ['teller', 'branch', 'pair', 'rate'] },
  revenues: { name: 'Revenue', columns: ['pair', 'rate', 'tx_count', 'total_fees'] },
  expenses: { name: 'Expenses', columns: ['ym', 'currency', 'count', 'total'] },
}
export function Reports() {
  const [kind, setKind] = useState('transactions'),
    [filters, setFilters] = useState<Row>({}),
    [page, setPage] = useState(0),
    base = `/admin/reports/${kind}`,
    query = useResource<ResultPage>(base + '?' + params({ ...filters, page, size: 15 }))
  const spec: Spec[] = [
    { key: 'from', name: 'From date (UTC)', type: 'date' },
    { key: 'to', name: 'To date (UTC)', type: 'date' },
    ...(kind === 'transactions'
      ? [
          {
            key: 'status',
            options: ['INITIATED', 'FUNDED', 'AVAILABLE', 'PARTIALLY_PAID', 'PAID_OUT', 'REVERSED'],
          },
        ]
      : []),
  ]
  const totals = query.data?.totals ?? {}
  return (
    <Page
      title="Reports"
      description="Server-filtered reports. Amounts retain their original decimal precision."
      actions={
        <Download path={base + '?' + params({ ...filters, format: 'csv' })} types={['text/csv']}>
          Download CSV
        </Download>
      }
    >
      <div className="tabs">
        {Object.entries(reports).map(([key, r]) => (
          <button
            key={key}
            className={kind === key ? 'selected' : ''}
            onClick={() => {
              setKind(key)
              setFilters({})
              setPage(0)
            }}
          >
            {r.name}
          </button>
        ))}
      </div>
      <Panel title="Report period">
        <form
          key={kind}
          onSubmit={(e) => {
            setFilters(formBody(e, spec))
            setPage(0)
          }}
        >
          <FormFields spec={spec} />
          <Submit busy={false}>Apply filters</Submit>
        </form>
      </Panel>
      <section className="panel">
        <header className="panel-header">
          <div>
            <h2>{reports[kind].name}</h2>
            <p>Times shown in Harare · exports use UTC</p>
          </div>
        </header>
        <QueryState query={query}>
          <Table data={query.data?.items ?? []} columns={reports[kind].columns} />
        </QueryState>
        <Pagination data={query.data} page={page} setPage={setPage} />
      </section>
      {kind === 'teller-summaries' ? (
        <>
          <Panel title="Sent totals by teller and destination currency">
            <Table
              data={rows(totals.sends_by_currency)}
              columns={['teller_id', 'currency_id', 'total_sent']}
            />
          </Panel>
          <Panel title="Cash-out totals by teller and destination currency">
            <Table
              data={rows(totals.cashouts_by_currency)}
              columns={['teller_id', 'currency_id', 'total_cashout']}
            />
            <p className="workflow-hint">
              The CSV retains the backend’s legacy aggregate columns, which can mix currencies. Use
              these currency-separated totals when assessing balances.
            </p>
          </Panel>
        </>
      ) : (
        <Panel title="Totals by currency">
          <Table
            data={rows(totals.by_currency)}
            columns={
              kind === 'transactions' || kind === 'rbz'
                ? [
                    'source_currency_id',
                    'destination_currency_id',
                    'count',
                    'total_source',
                    'total_destination',
                    'total_fees',
                  ]
                : kind === 'revenues'
                  ? ['source_currency_id', 'total_fees']
                  : ['currency_id', 'total']
            }
          />
        </Panel>
      )}
    </Page>
  )
}
export function Audit() {
  const [filters, setFilters] = useState<Row>({}),
    [page, setPage] = useState(0),
    query = useResource<ResultPage>('/audit-events?' + params({ ...filters, page, size: 15 }))
  const spec: Spec[] = [
    { key: 'actor_id', name: 'Actor ID' },
    { key: 'action' },
    { key: 'entity_type' },
    { key: 'entity_id' },
    { key: 'outcome', options: ['SUCCESS', 'FAILURE'] },
    { key: 'from', name: 'From date (UTC)', type: 'date' },
    { key: 'to', name: 'To date (UTC)', type: 'date' },
  ]
  return (
    <Page
      title="Audit trail"
      description="Read-only, append-only activity. Sensitive changes are redacted by the backend."
    >
      <Panel title="Search audit events">
        <form
          onSubmit={(e) => {
            const body = formBody(e, spec)
            setFilters({
              ...body,
              from: dayInstant(String(body.from ?? '')),
              to: dayInstant(String(body.to ?? ''), true),
            })
            setPage(0)
          }}
        >
          <FormFields spec={spec} />
          <Submit busy={false}>Search events</Submit>
        </form>
      </Panel>
      <QueryState query={query}>
        <div className="audit-list">
          {query.data?.items.map((event) => (
            <section className="panel audit-event" key={text(event.id)}>
              <header className="panel-header">
                <h2>{text(event.action)}</h2>
                <span className="status-pill">{text(event.outcome)}</span>
              </header>
              <Table
                data={[event]}
                columns={['occurred_at', 'actor_id', 'entity_type', 'entity_id', 'correlation_id']}
              />
              <details>
                <summary>Changed fields and redacted values</summary>
                <pre>
                  {JSON.stringify(
                    { fields: event.changed_fields, changes: event.redacted_changes },
                    null,
                    2,
                  )}
                </pre>
              </details>
            </section>
          ))}
        </div>
        {!query.data?.items.length && (
          <section className="panel">
            <Table data={[]} columns={[]} />
          </section>
        )}
      </QueryState>
      <Pagination data={query.data} page={page} setPage={setPage} />
    </Page>
  )
}
