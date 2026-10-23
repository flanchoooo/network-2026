import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ApiError } from '../services/api'
import { useAuth } from '../services/auth'
import { options, params, rows, text } from '../services/operations'
import type { Row, ResultPage } from '../services/operations'
import {
  Confirm,
  Details,
  Download,
  Feedback,
  FormFields,
  Page,
  Panel,
  Pagination,
  QueryState,
  Submit,
  Table,
  Timeline,
  formBody,
  useAction,
  useResource,
} from '../components/Workflow'
import type { Spec } from '../components/Workflow'
const statuses = [
  'DRAFT',
  'RETURNED',
  'SUBMITTED',
  'REJECTED_ADMIN',
  'APPROVED_ADMIN',
  'ACQUITTAL_PENDING',
  'RETURNED_FINAL',
  'SUBMITTED_FINAL',
  'APPROVED_FINAL',
  'REJECTED_FINAL',
]
const fileTypes = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]
export function Expenses() {
  const { user } = useAuth(),
    requester = user!.role === 'teller' || user!.role === 'super_admin',
    [queue, setQueue] = useState(requester ? 'mine' : 'pending'),
    [page, setPage] = useState(0),
    [filters, setFilters] = useState<Row>({})
  const query = useResource<ResultPage>(
    (queue === 'mine' ? '/expenses' : '/admin/expenses/' + queue) +
      '?' +
      params({ ...filters, page, size: 15 }),
  )
  const queues = requester ? ['mine'] : []
  if (['admin', 'super_admin'].includes(user!.role)) queues.push('pending', 'acquittals')
  if (user!.role === 'super_admin') queues.push('final')
  const spec: Spec[] = [
    ...(queue === 'mine' ? [{ key: 'status', options: statuses }] : []),
    { key: 'from', type: 'date', name: 'From date (UTC)' },
    { key: 'to', type: 'date', name: 'To date (UTC)' },
  ]
  return (
    <Page
      title="Expenses"
      description="Requests, approvals and acquittals, with a clear record of each decision."
      actions={
        requester && (
          <Link className="button primary" to="/app/expenses/new">
            New request
          </Link>
        )
      }
    >
      <div className="tabs" aria-label="Expense queues">
        {queues.map((q) => (
          <button
            className={queue === q ? 'selected' : ''}
            key={q}
            onClick={() => {
              setQueue(q)
              setPage(0)
              setFilters({})
            }}
          >
            {q === 'mine'
              ? 'My requests'
              : q === 'final'
                ? 'Final approval'
                : q === 'acquittals'
                  ? 'Acquittals'
                  : 'Pending approval'}
          </button>
        ))}
      </div>
      <Panel title="Filter requests">
        <form
          key={queue}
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
        <QueryState query={query}>
          <Table
            data={query.data?.items ?? []}
            columns={['item', 'amount', 'currency_id', 'status', 'needed_date', 'created_at']}
            link={(r) => `/app/expenses/${r.id}`}
          />
        </QueryState>
        <Pagination data={query.data} page={page} setPage={setPage} />
      </section>
    </Page>
  )
}
export function ExpenseDetail() {
  const { id = 'new' } = useParams(),
    isNew = id === 'new',
    { user } = useAuth(),
    navigate = useNavigate(),
    query = useResource<Row>(`/expenses/${id}`, !isNew),
    requester = ['teller', 'super_admin'].includes(user!.role),
    choices = useResource<Row>('/expenses/options', requester),
    action = useAction(),
    [editing, setEditing] = useState(isNew),
    [comment, setComment] = useState('')
  const data = query.data ?? {},
    owner = String(data.requester_id) === user!.id,
    editable = owner && ['DRAFT', 'RETURNED'].includes(String(data.status)),
    admin = ['admin', 'super_admin'].includes(user!.role),
    spec: Spec[] = [
      { key: 'item', required: true },
      { key: 'amount', type: 'number', min: '.01', step: '.01', required: true },
      { key: 'currency_id', options: options(choices.data?.currencies), required: true },
      { key: 'category', maxLength: 100 },
      { key: 'needed_date', type: 'date' },
      { key: 'notes', type: 'textarea' },
    ]
  const actions: string[] = []
  if (editable) actions.push('submit', 'cancel')
  if (admin && data.status === 'SUBMITTED') actions.push('approve', 'reject', 'return')
  if (
    admin &&
    ['APPROVED_ADMIN', 'ACQUITTAL_PENDING', 'RETURNED_FINAL'].includes(String(data.status))
  )
    actions.push('submit-final')
  if (user!.role === 'super_admin' && data.status === 'SUBMITTED_FINAL')
    actions.push('final-approve', 'final-reject', 'final-return')
  const uploadType = editable
    ? 'QUOTATION'
    : admin &&
        ['APPROVED_ADMIN', 'ACQUITTAL_PENDING', 'RETURNED_FINAL'].includes(String(data.status))
      ? 'RECEIPT'
      : null
  return (
    <Page
      title={isNew ? 'New expense request' : text(data.item ?? 'Expense request')}
      description="Amounts and decisions are recorded by the backend. Dates remain date-only values."
      actions={
        <Link className="button secondary" to="/app/expenses">
          Back to expenses
        </Link>
      }
    >
      <Feedback action={action} />
      {!isNew && (
        <QueryState query={query}>
          <Panel title="Request details">
            <Details
              data={data}
              keys={[
                'id',
                'item',
                'amount',
                'currency_id',
                'status',
                'category',
                'needed_date',
                'notes',
                'requester_id',
                'created_at',
              ]}
            />
            {editable && !editing && (
              <button className="button secondary" onClick={() => setEditing(true)}>
                Edit request
              </button>
            )}
          </Panel>
        </QueryState>
      )}
      {editing && (isNew || editable) && (
        <Panel title={isNew ? 'Request information' : 'Edit request'}>
          <QueryState query={choices}>
            <form
              key={String(data.version ?? 'new')}
              onSubmit={(e) => {
                const body = {
                  ...formBody(e, spec),
                  auto_final: false,
                  ...(!isNew ? { version: data.version } : {}),
                }
                void action.run(async () => {
                  const result = await api.request<Row>(isNew ? '/expenses' : `/expenses/${id}`, {
                    method: isNew ? 'POST' : 'PUT',
                    body,
                  })
                  setEditing(false)
                  if (isNew) navigate(`/app/expenses/${result.id}`)
                }, 'Request saved.')
              }}
            >
              <FormFields spec={spec} data={data} errors={action.fields} />
              <div className="toolbar">
                <Submit busy={action.busy} />
                {!isNew && (
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setEditing(false)}
                  >
                    Cancel editing
                  </button>
                )}
              </div>
            </form>
          </QueryState>
        </Panel>
      )}
      {!isNew && query.data && (
        <>
          <Panel title="Documents">
            <p className="workflow-hint">
              Quotations support the request. Receipts are required before submitting an acquittal
              for final approval.
            </p>
            {rows(data.attachments).map((a) => (
              <div className="attachment-row" key={text(a.id)}>
                <span>
                  <strong>{text(a.original_name)}</strong>
                  <small>
                    {text(a.type)} · {text(a.size)} bytes
                  </small>
                </span>
                <Download path={`/expenses/${id}/attachments/${a.id}/download`} types={fileTypes}>
                  Download
                </Download>
              </div>
            ))}
            {!rows(data.attachments).length && <p className="muted">No attachments yet.</p>}
            {uploadType && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = e.currentTarget
                  const input = new FormData(form)
                  void action.run(async () => {
                    const files = input.getAll('files') as File[]
                    if (
                      !files.length ||
                      files.length > 20 ||
                      files.some((f) => !f.size || f.size > 10 * 1024 * 1024)
                    )
                      throw new ApiError(
                        422,
                        'Select 1–20 nonempty files, each no larger than 10 MB.',
                      )
                    const body = new FormData()
                    files.forEach((f) => body.append('files', f))
                    await api.request(
                      `/expenses/${id}/attachments?type=${uploadType}&version=${data.version}`,
                      { method: 'POST', body },
                    )
                    form.reset()
                  }, 'Documents uploaded.')
                }}
              >
                <label className="field upload-field">
                  <span>
                    Add {uploadType === 'RECEIPT' ? 'receipts' : 'quotations'} · PDF, PNG, JPEG, DOC
                    or DOCX
                  </span>
                  <input
                    type="file"
                    name="files"
                    accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                    multiple
                    required
                  />
                </label>
                <Submit busy={action.busy}>Upload documents</Submit>
              </form>
            )}
          </Panel>
          {actions.length > 0 && (
            <Panel title="Next action">
              <label className="field">
                <span>Decision comment</span>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={2000}
                />
              </label>
              <div className="toolbar">
                {actions.map((a) => (
                  <Confirm
                    key={a}
                    label={a.replaceAll('-', ' ')}
                    title={`${a.replaceAll('-', ' ')} this request?`}
                    busy={action.busy}
                    onConfirm={() =>
                      void action.run(async () => {
                        await api.request(
                          `${['submit', 'cancel'].includes(a) ? '/expenses' : '/admin/expenses'}/${id}/${a}`,
                          {
                            method: 'POST',
                            body: { version: data.version, comment: comment || null },
                          },
                        )
                        if (a === 'cancel') navigate('/app/expenses')
                        setComment('')
                      }, 'Expense updated.')
                    }
                  />
                ))}
              </div>
            </Panel>
          )}
          <Panel title="Approval history">
            <Table
              data={rows(data.approvals)}
              columns={['level', 'action', 'acted_by', 'comment', 'created_at']}
            />
          </Panel>
          <Panel title="Audit history · Harare time">
            <Timeline data={data.audit_history} />
          </Panel>
        </>
      )}
    </Page>
  )
}
