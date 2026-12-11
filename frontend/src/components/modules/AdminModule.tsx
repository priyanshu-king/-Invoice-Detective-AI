import React from 'react'
import { Database, RefreshCw, ShieldAlert } from 'lucide-react'
import { request } from '../../lib/api'
import { formatDate, formatINR } from '../../lib/format'
import type {
  AdminCustomer,
  AdminOverview,
  AdminPaymentsResponse,
  AuditLogEntry,
  ContactEnquiry,
  EmailLogEntry,
} from '../../types/api'

type AdminTab = 'overview' | 'customers' | 'payments' | 'enquiries' | 'logs'

type AdminModuleProps = {
  dateFormat: string
}

export function AdminModule({ dateFormat }: AdminModuleProps) {
  const [tab, setTab] = React.useState<AdminTab>('overview')
  const [overview, setOverview] = React.useState<AdminOverview | null>(null)
  const [customers, setCustomers] = React.useState<AdminCustomer[]>([])
  const [payments, setPayments] = React.useState<AdminPaymentsResponse | null>(null)
  const [enquiries, setEnquiries] = React.useState<ContactEnquiry[]>([])
  const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>([])
  const [emailLogs, setEmailLogs] = React.useState<EmailLogEntry[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [busyAction, setBusyAction] = React.useState(false)

  const loadAll = React.useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [ov, cust, pay, enq, aud, em] = await Promise.all([
        request<AdminOverview>('/admin/overview'),
        request<AdminCustomer[]>('/admin/customers'),
        request<AdminPaymentsResponse>('/admin/payments'),
        request<ContactEnquiry[]>('/admin/enquiries'),
        request<AuditLogEntry[]>('/admin/audit-logs'),
        request<EmailLogEntry[]>('/admin/email-logs'),
      ])
      setOverview(ov)
      setCustomers(Array.isArray(cust) ? cust : [])
      setPayments(pay)
      setEnquiries(Array.isArray(enq) ? enq : [])
      setAuditLogs(Array.isArray(aud) ? aud : [])
      setEmailLogs(Array.isArray(em) ? em : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load owner admin console.')
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void loadAll()
  }, [loadAll])

  async function triggerBackup() {
    setBusyAction(true)
    setNotice('')
    setError('')
    try {
      const res = await request<{ created: boolean; backup_file: string | null }>('/admin/backups', { method: 'POST' })
      setNotice(res.created ? `Database snapshot saved: ${res.backup_file}` : 'Backup skipped (non-file database engine).')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup creation failed.')
    } finally {
      setBusyAction(false)
    }
  }

  async function updateSubscription(workspaceId: number, planCode: string, billingCycle: string, status: string) {
    setBusyAction(true)
    setNotice('')
    setError('')
    try {
      await request(`/admin/subscriptions/${workspaceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan_code: planCode, billing_cycle: billingCycle, status }),
      })
      setNotice(`Updated workspace #${workspaceId} subscription to ${planCode} (${status}).`)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Subscription update failed.')
    } finally {
      setBusyAction(false)
    }
  }

  async function updateEnquiryStatus(enquiryId: number, status: 'open' | 'in_progress' | 'resolved' | 'closed') {
    setBusyAction(true)
    setNotice('')
    setError('')
    try {
      await request(`/admin/enquiries/${enquiryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      setNotice(`Enquiry #${enquiryId} marked ${status}.`)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enquiry update failed.')
    } finally {
      setBusyAction(false)
    }
  }

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="admin-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">OWNER-ONLY CONSOLE</p>
            <h2 id="admin-heading">Platform Admin</h2>
            <p className="muted">
              Manage customers, workspaces, INR subscriptions, Razorpay transactions, support enquiries, audit logs, and backups.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void triggerBackup()} disabled={busyAction}>
              <Database size={14} aria-hidden="true" />
              Create Backup
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void loadAll()} disabled={loading}>
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }} role="tablist">
          {(['overview', 'customers', 'payments', 'enquiries', 'logs'] as AdminTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`btn btn-sm ${tab === t ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab(t)}
            >
              {t === 'overview'
                ? 'Overview'
                : t === 'customers'
                  ? `Customers (${customers.length})`
                  : t === 'payments'
                    ? `Payments (${payments?.transactions.length ?? 0})`
                    : t === 'enquiries'
                      ? `Enquiries (${enquiries.length})`
                      : 'Audit & Email Logs'}
            </button>
          ))}
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <ShieldAlert size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="alert alert-success" role="status" style={{ marginBottom: '16px' }}>
            <span>{notice}</span>
          </div>
        )}

        {loading && !overview ? (
          <div className="skeleton" style={{ height: '220px' }} />
        ) : (
          <>
            {tab === 'overview' && overview && (
              <div className="kpi-grid">
                <article className="kpi-card">
                  <div className="kpi-top"><span className="kpi-label">Total Revenue (INR)</span></div>
                  <div className="kpi-value">{formatINR(overview.captured_revenue_inr)}</div>
                  <div className="kpi-foot">{overview.active_paid_subscriptions} active paid subscriptions</div>
                </article>
                <article className="kpi-card">
                  <div className="kpi-top"><span className="kpi-label">Customers &amp; Workspaces</span></div>
                  <div className="kpi-value">{overview.total_users} / {overview.total_workspaces}</div>
                  <div className="kpi-foot">{overview.total_invoices} total invoices processed</div>
                </article>
                <article className="kpi-card">
                  <div className="kpi-top"><span className="kpi-label">Failed Payments / Refunds</span></div>
                  <div className="kpi-value">{overview.failed_payments_count} failed</div>
                  <div className="kpi-foot">{formatINR(overview.refunded_inr)} refunded ({overview.refunds_count})</div>
                </article>
                <article className="kpi-card">
                  <div className="kpi-top"><span className="kpi-label">Open Enquiries</span></div>
                  <div className="kpi-value">{overview.open_enquiries}</div>
                  <div className="kpi-foot">Open &amp; in-progress messages</div>
                </article>
              </div>
            )}

            {tab === 'customers' && (
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Workspace</th>
                      <th>Verified</th>
                      <th>Invoices</th>
                      <th>Plan</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customers.map((c) => (
                      <tr key={c.user_id}>
                        <td>
                          <div>{c.email}</div>
                          <small className="muted">{c.role}{c.is_platform_admin ? ' · admin' : ''}</small>
                        </td>
                        <td>#{c.workspace_id} · {c.workspace_name}</td>
                        <td>
                          <span className={`badge ${c.email_verified ? 'badge-success' : 'badge-warning'}`}>
                            {c.email_verified ? 'Verified' : 'Unverified'}
                          </span>
                        </td>
                        <td className="mono">{c.invoice_count}</td>
                        <td>
                          <select
                            className="select"
                            aria-label={`Plan for ${c.workspace_name}`}
                            value={c.plan_code}
                            disabled={busyAction}
                            onChange={(e) => void updateSubscription(c.workspace_id, e.currentTarget.value, c.billing_cycle, c.subscription_status)}
                          >
                            <option value="free">free</option>
                            <option value="starter">starter</option>
                            <option value="finance_team">finance_team</option>
                            <option value="business">business</option>
                          </select>
                        </td>
                        <td>
                          <select
                            className="select"
                            aria-label={`Subscription status for ${c.workspace_name}`}
                            value={c.subscription_status}
                            disabled={busyAction}
                            onChange={(e) => void updateSubscription(c.workspace_id, c.plan_code, c.billing_cycle, e.currentTarget.value)}
                          >
                            <option value="active">active</option>
                            <option value="past_due">past_due</option>
                            <option value="cancelled">cancelled</option>
                            <option value="refunded">refunded</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'payments' && payments && (
              <div style={{ display: 'grid', gap: '20px' }}>
                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Workspace</th>
                        <th>Order / Payment</th>
                        <th>Amount (INR)</th>
                        <th>Mode</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.transactions.length === 0 ? (
                        <tr><td colSpan={6} className="muted">No payments recorded yet.</td></tr>
                      ) : payments.transactions.map((p) => (
                        <tr key={p.id}>
                          <td>{p.created_at ? formatDate(p.created_at, dateFormat) : '—'}</td>
                          <td className="mono">#{p.workspace_id}</td>
                          <td className="mono">{p.razorpay_order_id ?? '—'} / {p.razorpay_payment_id ?? '—'}</td>
                          <td className="mono">{formatINR(p.amount_paise / 100)}</td>
                          <td>{p.gateway_mode}</td>
                          <td><span className="badge badge-neutral">{p.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {payments.refunds.length > 0 && (
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Refund ID</th>
                          <th>Workspace</th>
                          <th>Amount (INR)</th>
                          <th>Reason</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payments.refunds.map((r) => (
                          <tr key={r.id}>
                            <td className="mono">{r.razorpay_refund_id ?? '—'}</td>
                            <td className="mono">#{r.workspace_id}</td>
                            <td className="mono">{formatINR(r.amount_paise / 100)}</td>
                            <td>{r.reason ?? '—'}</td>
                            <td><span className="badge badge-info">{r.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'enquiries' && (
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>From</th>
                      <th>Category</th>
                      <th>Subject &amp; Message</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enquiries.length === 0 ? (
                      <tr><td colSpan={4} className="muted">No contact or support enquiries yet.</td></tr>
                    ) : enquiries.map((eq) => (
                      <tr key={eq.id}>
                        <td>
                          <strong>{eq.name ?? 'User'}</strong>
                          <div className="muted">{eq.email ?? '—'}</div>
                          {eq.company && <small className="muted">{eq.company}</small>}
                        </td>
                        <td><span className="badge badge-neutral">{eq.category}</span></td>
                        <td>
                          <strong>{eq.subject}</strong>
                          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>{eq.message}</p>
                        </td>
                        <td>
                          <select
                            className="select"
                            aria-label={`Status for enquiry ${eq.id}`}
                            value={eq.status}
                            disabled={busyAction}
                            onChange={(e) => void updateEnquiryStatus(eq.id, e.currentTarget.value as 'open' | 'in_progress' | 'resolved' | 'closed')}
                          >
                            <option value="open">open</option>
                            <option value="in_progress">in_progress</option>
                            <option value="resolved">resolved</option>
                            <option value="closed">closed</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'logs' && (
              <div style={{ display: 'grid', gap: '20px' }}>
                <div>
                  <h3 style={{ marginBottom: '8px', fontSize: '0.96rem' }}>Recent Security &amp; Audit Events</h3>
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Time</th>
                          <th>User</th>
                          <th>Action</th>
                          <th>Resource</th>
                          <th>IP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="mono">{log.created_at ?? '—'}</td>
                            <td>{log.actor_email ?? 'system'}</td>
                            <td className="mono">{log.action}</td>
                            <td className="mono">{log.resource_type ?? ''} {log.resource_id ?? ''}</td>
                            <td className="mono">{log.ip_address ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 style={{ marginBottom: '8px', fontSize: '0.96rem' }}>Transactional Email Delivery Log</h3>
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Time</th>
                          <th>Recipient</th>
                          <th>Template</th>
                          <th>Subject</th>
                          <th>Provider / Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {emailLogs.map((em) => (
                          <tr key={em.id}>
                            <td className="mono">{em.created_at ?? '—'}</td>
                            <td>{em.recipient_email}</td>
                            <td className="mono">{em.template_name}</td>
                            <td>{em.subject}</td>
                            <td>{em.provider} · <span className="badge badge-neutral">{em.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
