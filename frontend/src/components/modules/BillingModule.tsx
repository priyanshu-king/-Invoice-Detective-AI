import React from 'react'
import { AlertCircle, Check, CreditCard, RefreshCw, ShieldCheck } from 'lucide-react'
import { request } from '../../lib/api'
import { formatDate, formatINR } from '../../lib/format'
import type {
  BillingOrderResponse,
  BillingOverview,
  BillingPlan,
  BillingPlansResponse,
  UserProfile,
} from '../../types/api'

type RazorpayHandlerPayload = {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

type RazorpayOptions = {
  key: string
  amount: number
  currency: string
  name: string
  description: string
  order_id: string
  prefill?: { email?: string; name?: string }
  theme?: { color?: string }
  handler: (response: RazorpayHandlerPayload) => void
  modal?: { ondismiss?: () => void }
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void }
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (window.Razorpay) return Promise.resolve(true)
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-razorpay-checkout="true"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true })
      existing.addEventListener('error', () => resolve(false), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.dataset.razorpayCheckout = 'true'
    script.onload = () => resolve(Boolean(window.Razorpay))
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

type BillingModuleProps = {
  profile: UserProfile | null
  dateFormat: string
  onSubscriptionChanged?: () => void
}

export function BillingModule({ profile, dateFormat, onSubscriptionChanged }: BillingModuleProps) {
  const [plansData, setPlansData] = React.useState<BillingPlansResponse | null>(null)
  const [overview, setOverview] = React.useState<BillingOverview | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [billingCycle, setBillingCycle] = React.useState<'monthly' | 'yearly'>('yearly')
  const [busyPlan, setBusyPlan] = React.useState<string | null>(null)
  const [cancelModalOpen, setCancelModalOpen] = React.useState(false)
  const [cancelling, setCancelling] = React.useState(false)

  const loadBilling = React.useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [plansRes, subRes] = await Promise.all([
        request<BillingPlansResponse>('/billing/plans'),
        request<BillingOverview>('/billing/subscription'),
      ])
      setPlansData(plansRes)
      setOverview(subRes)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load billing information.')
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void loadBilling()
  }, [loadBilling])

  async function handleCheckout(plan: BillingPlan) {
    setError('')
    setNotice('')
    setBusyPlan(plan.code)
    try {
      const order = await request<BillingOrderResponse>('/billing/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_code: plan.code, billing_cycle: billingCycle }),
      })

      const loaded = await loadRazorpayScript()
      if (!loaded || !window.Razorpay) {
        setError('Unable to load Razorpay Checkout script. Please check your network connection and retry.')
        setBusyPlan(null)
        return
      }

      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: 'Invoice Detective',
        description: `${plan.name} (${order.billing_cycle})`,
        order_id: order.order_id,
        prefill: {
          email: profile?.email,
          name: profile?.workspaceName,
        },
        theme: { color: '#10b981' },
        handler: async (response) => {
          try {
            const verified = await request<{ verified: boolean; plan_code: string; status: string }>('/billing/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(response),
            })
            setNotice(`Payment verified. Subscription upgraded to ${verified.plan_code} (${verified.status}).`)
            await loadBilling()
            onSubscriptionChanged?.()
          } catch (verifyErr) {
            setError(verifyErr instanceof Error ? verifyErr.message : 'Payment signature verification failed.')
          } finally {
            setBusyPlan(null)
          }
        },
        modal: {
          ondismiss: () => {
            setBusyPlan(null)
          },
        },
      })
      rzp.open()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create Razorpay checkout order.')
      setBusyPlan(null)
    }
  }

  async function handleCancelSubscription() {
    setCancelling(true)
    setError('')
    setNotice('')
    try {
      await request<{ cancelled: boolean; status: string }>('/billing/cancel', { method: 'POST' })
      setCancelModalOpen(false)
      setNotice('Your subscription renewal has been cancelled.')
      await loadBilling()
      onSubscriptionChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel subscription.')
    } finally {
      setCancelling(false)
    }
  }

  const sub = overview?.subscription
  const usage = overview?.usage
  const usagePercent =
    usage && usage.monthly_invoice_limit > 0
      ? Math.min(100, Math.round((usage.invoices_this_month / usage.monthly_invoice_limit) * 100))
      : 0

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="billing-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">INR SUBSCRIPTION &amp; QUOTA</p>
            <h2 id="billing-heading">Billing &amp; Plans</h2>
            <p className="muted">
              Manage your workspace subscription in INR (₹), track monthly invoice volume, and review Razorpay payment receipts.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-info">
              <ShieldCheck size={13} aria-hidden="true" />
              Razorpay {plansData?.billing_mode === 'live' ? 'Live' : 'Test Mode'}
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadBilling()} disabled={loading}>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="alert alert-success" role="status" style={{ marginBottom: '16px' }}>
            <Check size={16} aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {overview && !overview.gateway_configured && (
          <div className="alert alert-info" role="status" style={{ marginBottom: '16px' }}>
            <span>
              Razorpay Test Mode API credentials are not configured on the backend environment yet. Paid plan checkout remains disabled until test keys are provided.
            </span>
          </div>
        )}

        {loading || !overview || !plansData ? (
          <div className="skeleton" style={{ height: '180px' }} />
        ) : (
          <div className="kpi-grid">
            <article className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Current Plan</span>
                <CreditCard size={16} className="muted" aria-hidden="true" />
              </div>
              <div className="kpi-value">{sub?.plan_name}</div>
              <div className="kpi-foot">
                <span className="badge badge-success">{sub?.status}</span> · {sub?.billing_cycle}
              </div>
            </article>

            <article className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Monthly Invoice Usage</span>
              </div>
              <div className="kpi-value">
                {usage?.invoices_this_month} / {usage?.monthly_invoice_limit}
              </div>
              <div style={{ marginTop: '8px', height: '6px', borderRadius: '999px', background: 'var(--border-subtle)', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${usagePercent}%`,
                    height: '100%',
                    background: usagePercent >= 90 ? '#f59e0b' : '#10b981',
                    transition: 'width 200ms ease',
                  }}
                />
              </div>
              <div className="kpi-foot">{usagePercent}% of monthly allowance</div>
            </article>

            <article className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Member Seats</span>
              </div>
              <div className="kpi-value">
                {usage?.max_members} {usage?.max_members === 1 ? 'seat' : 'seats'}
              </div>
              <div className="kpi-foot">
                {sub?.current_period_end
                  ? `Period ends ${formatDate(sub.current_period_end, dateFormat)}`
                  : 'Free tier has no expiry'}
              </div>
            </article>
          </div>
        )}

        {sub && sub.plan_code !== 'free' && sub.status === 'active' && (
          <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => setCancelModalOpen(true)}>
              Cancel Paid Subscription
            </button>
          </div>
        )}
      </section>

      {plansData && (
        <section className="surface-card" aria-labelledby="plans-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">CHOOSE A PLAN</p>
              <h2 id="plans-heading">Workspace Plans (INR ₹)</h2>
              <p className="muted">Paid features activate only after server-verified Razorpay payment confirmation.</p>
            </div>
            <div style={{ display: 'flex', gap: '6px' }} role="group" aria-label="Billing cycle">
              <button
                type="button"
                className={`btn btn-sm ${billingCycle === 'monthly' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setBillingCycle('monthly')}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`btn btn-sm ${billingCycle === 'yearly' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setBillingCycle('yearly')}
              >
                Yearly (Save 20%)
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {plansData.plans.map((plan) => {
              const isCurrent = sub?.plan_code === plan.code && sub?.status === 'active'
              const price = billingCycle === 'yearly' ? plan.yearly_price_inr : plan.monthly_price_inr
              return (
                <article
                  key={plan.code}
                  style={{
                    border: isCurrent ? '1px solid rgba(16, 185, 129, 0.5)' : '1px solid var(--border-subtle)',
                    borderRadius: '14px',
                    padding: '18px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '14px',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div style={{ display: 'grid', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{plan.name}</strong>
                      {isCurrent && <span className="badge badge-success">Active</span>}
                    </div>
                    <div style={{ fontSize: '1.55rem', fontWeight: 700 }}>
                      {formatINR(price)}
                      <span className="muted" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
                        {' '}/ {plan.code === 'free' ? 'forever' : billingCycle === 'yearly' ? 'year' : 'month'}
                      </span>
                    </div>
                    <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>{plan.description}</p>
                    <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '0.82rem' }}>
                      <li>{plan.monthly_invoice_limit} invoices / month</li>
                      <li>Up to {plan.max_members} workspace member(s)</li>
                      {plan.features.map((feat) => (
                        <li key={feat}>{feat}</li>
                      ))}
                    </ul>
                  </div>

                  {plan.code === 'free' ? (
                    <button type="button" className="btn btn-secondary btn-sm" disabled>
                      {isCurrent ? 'Current Free Plan' : 'Included Base Tier'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={isCurrent || busyPlan === plan.code || !overview.gateway_configured}
                      title={
                        !overview.gateway_configured
                          ? 'Configure Razorpay Test Mode keys on the server to enable checkout'
                          : undefined
                      }
                      onClick={() => void handleCheckout(plan)}
                    >
                      {busyPlan === plan.code
                        ? 'Opening Checkout…'
                        : isCurrent
                          ? 'Active Plan'
                          : !overview.gateway_configured
                            ? `Checkout Disabled (${formatINR(price)})`
                            : `Pay ${formatINR(price)} (Test)`}
                    </button>
                  )}
                </article>
              )
            })}
          </div>
        </section>
      )}

      <section className="surface-card" aria-labelledby="billing-history-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">TRANSACTIONS &amp; REFUNDS</p>
            <h2 id="billing-history-heading">Payment History (INR)</h2>
          </div>
        </div>

        {!overview?.transactions?.length ? (
          <p className="muted" style={{ margin: 0 }}>
            No payment transactions recorded for this workspace yet.
          </p>
        ) : (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Plan</th>
                  <th>Order ID</th>
                  <th>Payment ID</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {overview.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td>{tx.created_at ? formatDate(tx.created_at, dateFormat) : '—'}</td>
                    <td>{tx.plan_code} ({tx.billing_cycle})</td>
                    <td className="mono">{tx.razorpay_order_id ?? '—'}</td>
                    <td className="mono">{tx.razorpay_payment_id ?? '—'}</td>
                    <td className="mono">{formatINR(tx.amount_paise / 100)}</td>
                    <td>
                      <span className={`badge ${tx.status === 'captured' ? 'badge-success' : tx.status === 'failed' ? 'badge-danger' : 'badge-neutral'}`}>
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {Boolean(overview?.refunds?.length) && (
          <div style={{ marginTop: '20px' }}>
            <h3 style={{ marginBottom: '10px', fontSize: '0.96rem' }}>Refund Records</h3>
            <div className="table-container">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Refund ID</th>
                    <th>Amount</th>
                    <th>Reason</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {overview!.refunds.map((ref) => (
                    <tr key={ref.id}>
                      <td>{ref.created_at ? formatDate(ref.created_at, dateFormat) : '—'}</td>
                      <td className="mono">{ref.razorpay_refund_id ?? '—'}</td>
                      <td className="mono">{formatINR(ref.amount_paise / 100)}</td>
                      <td>{ref.reason ?? '—'}</td>
                      <td><span className="badge badge-info">{ref.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {cancelModalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !cancelling) setCancelModalOpen(false)
          }}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-sub-title">
            <h3 id="cancel-sub-title">Cancel subscription?</h3>
            <p>
              Cancelling stops future renewals immediately and updates your subscription record in billing history.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setCancelModalOpen(false)} disabled={cancelling}>
                Keep Subscription
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void handleCancelSubscription()} disabled={cancelling}>
                {cancelling ? 'Cancelling…' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
