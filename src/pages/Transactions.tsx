import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../services/api'
import { PopShare } from '../components/PopShare'
import { useAuth } from '../services/auth'
import { useCapabilities } from '../services/workspace'
import {
  IdempotentOperation,
  options,
  params,
  rows,
  text,
  dayInstant,
} from '../services/operations'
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
  formBody,
  useAction,
  useResource,
} from '../components/Workflow'
import type { Spec } from '../components/Workflow'
const moneyKeys = [
  'reference',
  'status',
  'sender_name',
  'sender_phone',
  'receiver_name',
  'receiver_phone',
  'source_currency_code',
  'source_amount',
  'destination_currency_code',
  'destination_amount',
  'fees',
  'fx_rate_applied',
  'sender_branch_name',
  'payout_branch_name',
  'created_at',
]
const people: Spec[] = [
  { key: 'sender_name', required: true },
  { key: 'sender_phone', name: 'Sender phone (UAE)', required: true, maxLength: 50 },
  { key: 'sender_national_id', required: true, maxLength: 100 },
  { key: 'receiver_name', required: true },
  { key: 'receiver_phone', required: true, maxLength: 50 },
  { key: 'receiver_national_id', required: true, maxLength: 100 },
  { key: 'source_of_funds', required: true },
  { key: 'gender', required: true, maxLength: 20 },
]
export function SendMoney() {
  const choices = useResource<Row>('/operations/send/options'),
    action = useAction(),
    navigate = useNavigate(),
    operation = useRef(new IdempotentOperation()),
    [step, setStep] = useState(0),
    [body, setBody] = useState<Row>({}),
    [quote, setQuote] = useState<Row | null>(null),
    [sourceId, setSourceId] = useState('')
  const sourceCode =
    rows(choices.data?.currencies).find((c) => c.id === sourceId)?.code ?? 'source currency'
  const amount: Spec[] = [
    {
      key: 'source_currency_id',
      required: true,
      options: options(choices.data?.currencies).filter((o) =>
        rows(choices.data?.currencies).some((c) => c.id === o.id && c.status === 'active'),
      ),
    },
    {
      key: 'destination_currency_id',
      required: true,
      options: options(choices.data?.currencies).filter((o) =>
        rows(choices.data?.currencies).some((c) => c.id === o.id && c.status === 'active'),
      ),
    },
    { key: 'source_amount', type: 'number', required: true, min: '.01', step: '.01' },
    {
      key: 'fees',
      name: `Transaction fee override (${sourceCode})`,
      type: 'number',
      min: '0',
      step: '.01',
    },
  ]
  return (
    <Page
      title="Send money"
      description="Customer details, a live quote, then a confirmed transfer."
    >
      <div className="step-strip">
        {['Customer details', 'Amount & currency', 'Review & confirm'].map((s, i) => (
          <span className={step === i ? 'current' : ''} key={s}>
            {i + 1}. {s}
          </span>
        ))}
      </div>
      <Feedback action={action} />
      <QueryState query={choices}>
        <Panel
          title={
            step === 0
              ? 'Who is sending and receiving?'
              : step === 1
                ? 'How much are you sending?'
                : 'Review your transfer'
          }
        >
          {step < 2 ? (
            <form
              key={step}
              onChange={(e) => {
                if (step === 1)
                  setSourceId(String(new FormData(e.currentTarget).get('source_currency_id') ?? ''))
              }}
              onSubmit={(e) => {
                const values = formBody(e, step === 0 ? people : amount),
                  next = { ...body, ...values }
                setBody(next)
                if (step === 0) setStep(1)
                else
                  void action.run(async () => {
                    setQuote(
                      await api.request<Row>('/operations/send/preview', {
                        method: 'POST',
                        body: next,
                      }),
                    )
                    setStep(2)
                  })
              }}
            >
              <FormFields spec={step === 0 ? people : amount} data={body} errors={action.fields} />
              {step === 1 && (
                <p className="workflow-hint">
                  Fees are charged in {String(sourceCode)}. Leave the override blank for the
                  standard fee, or enter an amount, including 0, to override it.
                </p>
              )}
              <div className="toolbar">
                {step === 1 && (
                  <button type="button" className="button secondary" onClick={() => setStep(0)}>
                    Back
                  </button>
                )}
                <Submit busy={action.busy}>{step === 0 ? 'Continue' : 'Get live quote'}</Submit>
              </div>
            </form>
          ) : (
            <>
              <Details
                data={{
                  ...body,
                  fee_currency: sourceCode,
                  source_currency: options(choices.data?.currencies).find(
                    (c) => c.id === body.source_currency_id,
                  )?.code,
                  destination_currency: options(choices.data?.currencies).find(
                    (c) => c.id === body.destination_currency_id,
                  )?.code,
                }}
                keys={people
                  .map((f) => f.key)
                  .concat(['source_currency', 'destination_currency', 'fee_currency'])}
              />
              <Details
                data={quote ?? {}}
                keys={[
                  'source_amount',
                  'destination_amount',
                  'rounded_destination_amount',
                  'fees',
                  'effective_rate',
                  'quoted_at',
                ]}
              />
              <p className="workflow-hint">
                The payout uses the backend’s rounded destination amount. Rates and fees are
                recalculated at confirmation; the final summary is authoritative.
              </p>
              <div className="toolbar">
                <button
                  className="button secondary"
                  onClick={() => {
                    setQuote(null)
                    setStep(1)
                  }}
                >
                  Edit transfer
                </button>
                <Confirm
                  label="Confirm transfer"
                  title="Create this transfer?"
                  busy={action.busy}
                  onConfirm={() =>
                    void action.run(async () => {
                      const result = await operation.current.send<Row>('/operations/send', body)
                      navigate(`/app/transfers/${result.id}/summary`)
                    })
                  }
                >
                  <Details
                    data={{ ...body, ...quote, fee_currency: sourceCode }}
                    keys={['source_amount', 'rounded_destination_amount', 'fees', 'fee_currency']}
                  />
                </Confirm>
              </div>
            </>
          )}
        </Panel>
      </QueryState>
    </Page>
  )
}
export function VerifyOperation({ reversal = false }: { reversal?: boolean }) {
  const action = useAction(),
    operation = useRef(new IdempotentOperation()),
    [body, setBody] = useState<Row>({}),
    [preview, setPreview] = useState<Row | null>(null),
    [result, setResult] = useState<Row | null>(null)
  const spec: Spec[] = [
    { key: 'cash_out_code', name: 'Six-digit payout code', required: true, maxLength: 6 },
    { key: reversal ? 'sender_phone' : 'receiver_phone', required: true, maxLength: 50 },
    ...(!reversal
      ? [
          {
            key: 'amount',
            name: 'Payout amount (blank for full balance)',
            type: 'number',
            min: '.01',
            step: '.01',
          },
        ]
      : []),
  ]
  const path = reversal ? '/admin/reversals' : '/operations/cashout'
  return (
    <Page
      title={reversal ? 'Reverse a transfer' : 'Cash-out'}
      description={
        reversal
          ? 'Verify sender details before reversing an eligible transfer. Existing payouts remain recorded.'
          : 'Verify the receiver and payout code before releasing funds.'
      }
    >
      <Feedback action={action} />
      {result ? (
        <Panel title={reversal ? 'Transfer reversed' : 'Payout recorded'}>
          <Details data={(result.transaction as Row) ?? result} keys={moneyKeys} />
          {!reversal && (
            <Details
              data={(result.payout as Row) ?? {}}
              keys={['id', 'amount_paid', 'remaining_balance', 'created_at']}
            />
          )}
          <Link
            className="button primary"
            to={`/app/transfers/${text((result.transaction as Row)?.id ?? result.id)}`}
          >
            View transaction
          </Link>
        </Panel>
      ) : (
        <Panel title={preview ? 'Review verified transfer' : 'Verification details'}>
          {preview ? (
            <>
              <Details
                data={preview}
                keys={[...moneyKeys, ...(reversal ? ['paid_amount'] : ['remaining_balance'])]}
              />
              {!reversal && (
                <p className="workflow-hint">
                  Requested payout: {body.amount ? text(body.amount) : 'Full remaining balance'}
                </p>
              )}
              <div className="toolbar">
                <button className="button secondary" onClick={() => setPreview(null)}>
                  Edit details
                </button>
                <Confirm
                  label={reversal ? 'Reverse transfer' : 'Confirm payout'}
                  title={reversal ? 'Reverse this transfer?' : 'Release this payout?'}
                  busy={action.busy}
                  onConfirm={() =>
                    void action.run(async () =>
                      setResult(await operation.current.send<Row>(path, body)),
                    )
                  }
                >
                  <Details
                    data={{
                      ...preview,
                      requested_payout: body.amount ?? preview.remaining_balance,
                    }}
                    keys={
                      reversal
                        ? ['reference', 'paid_amount']
                        : [
                            'reference',
                            'receiver_name',
                            'destination_currency_code',
                            'requested_payout',
                          ]
                    }
                  />
                </Confirm>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                const values = formBody(e, spec)
                setBody(values)
                void action.run(async () =>
                  setPreview(
                    await api.request<Row>(path + '/preview', { method: 'POST', body: values }),
                  ),
                )
              }}
            >
              <FormFields spec={spec} data={body} errors={action.fields} />
              <Submit busy={action.busy}>Verify details</Submit>
            </form>
          )}
        </Panel>
      )}
    </Page>
  )
}
export function TransactionList() {
  const [page, setPage] = useState(0),
    [filters, setFilters] = useState<Row>({}),
    query = useResource<ResultPage>('/transactions?' + params({ ...filters, page, size: 15 }))
  const spec: Spec[] = [
    { key: 'q', name: 'Reference' },
    { key: 'type', options: ['all', 'send', 'cashout'] },
    {
      key: 'status',
      options: ['INITIATED', 'FUNDED', 'AVAILABLE', 'PARTIALLY_PAID', 'PAID_OUT', 'REVERSED'],
    },
    { key: 'from', name: 'From date (UTC)', type: 'date' },
    { key: 'to', name: 'To date (UTC)', type: 'date' },
  ]
  return (
    <Page
      title="Transactions"
      description="Your authorized sends and payouts. Dates use UTC; times display in Harare."
      actions={
        <Link className="button secondary" to="/app/transfer-lookup">
          Find payout by transaction ID
        </Link>
      }
    >
      <Panel title="Filter activity">
        <form
          onSubmit={(e) => {
            const body = formBody(e, spec)
            setPage(0)
            setFilters({
              ...body,
              from: dayInstant(String(body.from ?? '')),
              to: dayInstant(String(body.to ?? ''), true),
            })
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
            columns={['reference', 'type', 'amount', 'currency_id', 'status', 'time']}
            link={(r) => `/app/transfers/${r.transaction_id}`}
          />
        </QueryState>
        <Pagination data={query.data} page={page} setPage={setPage} />
      </section>
    </Page>
  )
}
export function TransferLookup() {
  const navigate = useNavigate()
  return (
    <Page
      title="Find a payout"
      description="Open an assigned payout using its transaction ID. Branch access is checked by the server."
    >
      <Panel title="Transaction ID">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const id = String(new FormData(e.currentTarget).get('id'))
            if (/^\d+$/.test(id)) navigate(`/app/transfers/${id}?payout=1`)
          }}
        >
          <FormFields spec={[{ key: 'id', required: true, type: 'number', min: '1', step: '1' }]} />
          <Submit busy={false}>Find transaction</Submit>
        </form>
      </Panel>
    </Page>
  )
}
export function TransferDetail({ summary = false }: { summary?: boolean }) {
  const { id } = useParams(),
    { user } = useAuth(),
    caps = useCapabilities(user!),
    payoutMode = new URLSearchParams(location.search).has('payout'),
    query = useResource<Row>(
      summary
        ? `/operations/send/${id}/summary`
        : payoutMode
          ? `/teller/transactions/${id}`
          : `/transactions/${id}`,
    ),
    action = useAction(),
    operation = useRef(new IdempotentOperation()),
    [amount, setAmount] = useState(''),
    [receipt, setReceipt] = useState<Row | null>(null)
  const data = query.data ?? {}
  const canPay =
    !summary &&
    caps.data?.can_cash_out &&
    ['teller', 'super_admin'].includes(user!.role) &&
    (user!.role === 'super_admin' || caps.data?.branch?.id === data.payout_branch_id) &&
    ['AVAILABLE', 'PARTIALLY_PAID'].includes(String(data.status))
  return (
    <Page
      title={summary ? 'Transfer summary' : 'Transaction details'}
      description="Authoritative amounts, status and payout history."
      actions={
        <Link className="button secondary" to="/app/transactions">
          Back to transactions
        </Link>
      }
    >
      <Feedback action={action} />
      <QueryState query={query}>
        <Panel title={text(data.reference)}>
          <Details
            data={{ ...data, fee_currency: data.source_currency_code }}
            keys={
              summary
                ? [...moneyKeys, 'fee_currency', 'payout_code']
                : [...moneyKeys, 'fee_currency']
            }
          />
          {summary && Boolean(data.payout_code) && (
            <PopShare
              key={id}
              id={id!}
              reference={text(data.reference)}
              code={text(data.payout_code)}
            />
          )}
          {summary && (
            <Download path={`/operations/send/${id}/summary.pdf`} types={['application/pdf']}>
              Download summary PDF
            </Download>
          )}
          {!summary && (
            <>
              <h3 className="subheading">Payouts</h3>
              <Table
                data={rows(data.payouts)}
                columns={['id', 'amount_paid', 'remaining_balance', 'created_at']}
              />
              {['teller', 'super_admin'].includes(user!.role) &&
                rows(data.payouts).map((p) => (
                  <div className="toolbar" key={text(p.id)}>
                    <span>Receipt #{text(p.id)}</span>
                    <Download
                      path={`/teller/transactions/${id}/receipt.pdf?payout=${p.id}`}
                      types={['application/pdf']}
                    >
                      Download receipt
                    </Download>
                  </div>
                ))}
            </>
          )}
          {canPay && (
            <div className="payout-box">
              <h3>Record a payout</h3>
              <p className="workflow-hint">
                Remaining balance: {text(data.remaining_balance)}. Confirm the receiver’s identity
                before releasing funds.
              </p>
              <label className="field">
                <span>Amount</span>
                <input
                  type="number"
                  min=".01"
                  step=".01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <Confirm
                label="Review payout"
                title={`Pay out ${amount}?`}
                busy={action.busy || !amount}
                onConfirm={() =>
                  void action.run(async () => {
                    const result = await operation.current.send<Row>(
                      `/teller/transactions/${id}/payout`,
                      { amount },
                    )
                    setReceipt(result.payout as Row)
                    setAmount('')
                  }, 'Payout recorded.')
                }
              />
            </div>
          )}
          {receipt && (
            <Download
              path={`/teller/transactions/${id}/receipt.pdf?payout=${receipt.id}`}
              types={['application/pdf']}
            >
              Download new receipt PDF
            </Download>
          )}
        </Panel>
      </QueryState>
    </Page>
  )
}
