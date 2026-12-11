import React from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  CopyCheck,
  FileText,
  IndianRupee,
  UploadCloud,
} from 'lucide-react'
import { formatCurrency, formatCurrencyBreakdown, formatDate } from '../../lib/format'
import type { AppRoute, Dashboard, DuplicateDetection, Invoice, UserProfile, WorkspaceSettings } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { HeroIllustration3D } from '../ui/HeroIllustration3D'
import { RiskGauge } from '../ui/RiskGauge'
import { StatusBadge } from '../ui/StatusBadge'

const OverviewCharts = React.lazy(() => import('./OverviewCharts'))

type OverviewModuleProps = {
  dashboard: Dashboard | null
  loading: boolean
  profile: UserProfile | null
  settings: WorkspaceSettings | null
  reviewQueueInvoices: Invoice[]
  duplicateDetections: DuplicateDetection[]
  onNavigate: (route: AppRoute) => void
  onOpenInvoice: (invoice: Invoice) => void
}

const STATUS_BAR_META = [
  { key: 'needs_review', label: 'Needs review', color: 'var(--accent-champagne)' },
  { key: 'reviewed', label: 'Reviewed', color: 'var(--status-info-text)' },
  { key: 'resolved', label: 'Resolved', color: 'var(--accent-primary)' },
  { key: 'approved', label: 'Approved', color: 'var(--status-success-text)' },
  { key: 'rejected', label: 'Rejected', color: 'var(--status-danger-text)' },
]

export function OverviewModule({
  dashboard,
  loading,
  profile,
  settings,
  reviewQueueInvoices,
  duplicateDetections,
  onNavigate,
  onOpenInvoice,
}: OverviewModuleProps) {
  const needsReview = dashboard?.invoices_by_status?.needs_review ?? reviewQueueInvoices.length
  const currentDate = new Date()
  const currentDateIso = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')}`
  const currentDateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(currentDate)

  const priorityQueue = React.useMemo(
    () =>
      [...reviewQueueInvoices]
        .sort((a, b) => (b.risk_analysis?.score ?? 0) - (a.risk_analysis?.score ?? 0))
        .slice(0, 5),
    [reviewQueueInvoices],
  )

  const statusTotal = STATUS_BAR_META.reduce(
    (sum, item) => sum + (dashboard?.invoices_by_status?.[item.key] ?? 0),
    0,
  )

  return (
    <div className="module-page">
      <section className="hero-banner" aria-label="Workspace control center">
        <div className="hero-banner-copy">
          <p className="eyebrow">FINANCE CONTROL CENTER · {profile?.workspaceName ?? 'Workspace'}</p>
          <h2>
            Make every invoice <em>earn its place.</em>
          </h2>
          <p>
            A structured audit layer for source extraction, arithmetic verification, duplicate checks, and human sign-off.
          </p>
          <div className="hero-banner-meta">
            <a
              className="btn btn-primary"
              href="#upload"
              onClick={(e) => {
                e.preventDefault()
                onNavigate('upload')
              }}
            >
              <UploadCloud size={16} aria-hidden="true" />
              Upload invoice
            </a>
            <a
              className="btn btn-secondary"
              href="#review"
              onClick={(e) => {
                e.preventDefault()
                onNavigate('review')
              }}
            >
              Review queue ({needsReview})
            </a>
            <time className="muted" style={{ fontSize: '0.82rem' }} dateTime={currentDateIso}>
              {currentDateLabel}
            </time>
          </div>
        </div>
        <HeroIllustration3D
          variant="compact"
          totalInvoices={dashboard?.total_invoices ?? 0}
          pendingReviews={needsReview}
        />
      </section>

      <section className="kpi-grid" aria-label="Financial KPIs">
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Invoices processed</span>
            <span className="kpi-icon"><FileText size={16} aria-hidden="true" /></span>
          </div>
          <strong className="kpi-value">{dashboard?.total_invoices ?? '—'}</strong>
          <span className="kpi-foot">Saved in this workspace</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total invoice value</span>
            <span className="kpi-icon"><IndianRupee size={16} aria-hidden="true" /></span>
          </div>
          <strong className="kpi-value kpi-value-currency">
            {dashboard ? formatCurrencyBreakdown(dashboard.invoice_value_by_currency) : '—'}
          </strong>
          <span className="kpi-foot">Summed per currency</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Pending reviews</span>
            <span className="kpi-icon"><ClipboardList size={16} aria-hidden="true" /></span>
          </div>
          <strong className="kpi-value">{dashboard ? needsReview : '—'}</strong>
          <span className="kpi-foot">Awaiting human decision</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Audit findings</span>
            <span className="kpi-icon"><AlertTriangle size={16} aria-hidden="true" /></span>
          </div>
          <strong className="kpi-value">{dashboard?.total_findings ?? '—'}</strong>
          <span className="kpi-foot">Signals for review, not fraud verdicts</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Duplicates detected</span>
            <span className="kpi-icon"><CopyCheck size={16} aria-hidden="true" /></span>
          </div>
          <strong className="kpi-value">{duplicateDetections.length}</strong>
          <span className="kpi-foot">
            Flagged value: {dashboard ? formatCurrencyBreakdown(dashboard.potential_duplicate_value_by_currency) : '—'}
          </span>
        </article>
      </section>

      {dashboard ? (
        <React.Suspense
          fallback={
            <section className="analytics-grid">
              <div className="surface-card"><div className="skeleton" style={{ height: '240px' }} /></div>
              <div className="surface-card"><div className="skeleton" style={{ height: '240px' }} /></div>
            </section>
          }
        >
          <OverviewCharts dashboard={dashboard} />
        </React.Suspense>
      ) : loading ? (
        <section className="analytics-grid">
          <div className="surface-card"><div className="skeleton" style={{ height: '240px' }} /></div>
          <div className="surface-card"><div className="skeleton" style={{ height: '240px' }} /></div>
        </section>
      ) : null}

      <section className="overview-split" aria-label="Workflow distribution and review priority">
        <article className="surface-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">WORKFLOW STATE</p>
              <h2>Review status distribution</h2>
            </div>
            <span className="badge badge-neutral">{statusTotal} records</span>
          </div>

          {statusTotal === 0 ? (
            <EmptyState
              title="No workflow records yet"
              description="Upload your first invoice to start tracking review statuses across the workspace."
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('upload')}>
                  Upload invoice
                </button>
              }
            />
          ) : (
            <div className="status-bars">
              {STATUS_BAR_META.map((item) => {
                const count = dashboard?.invoices_by_status?.[item.key] ?? 0
                const pct = statusTotal ? (count / statusTotal) * 100 : 0
                return (
                  <div className="status-bar-row" key={item.key}>
                    <div className="status-bar-meta">
                      <span>{item.label}</span>
                      <strong className="tabular">{count}</strong>
                    </div>
                    <div className="status-bar-track" aria-hidden="true">
                      <span
                        className="status-bar-fill"
                        style={{ width: `${pct}%`, background: item.color }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </article>

        <article className="surface-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PRIORITY OVERVIEW</p>
              <h2>Highest-risk pending reviews</h2>
            </div>
            <a
              className="link-btn"
              href="#review"
              onClick={(e) => {
                e.preventDefault()
                onNavigate('review')
              }}
            >
              Open queue <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>

          {priorityQueue.length === 0 ? (
            <EmptyState
              title="Review queue is clear"
              description="No invoices currently require human review in this workspace."
            />
          ) : (
            <div style={{ display: 'grid', gap: '10px' }}>
              {priorityQueue.map((invoice) => (
                <div
                  key={invoice.id}
                  className="sub-card"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '12px 14px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, flex: '1 1 200px' }}>
                    <RiskGauge score={invoice.risk_analysis?.score ?? 0} size={50} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {invoice.vendor_name ?? 'Unknown vendor'}
                      </strong>
                      <span className="muted" style={{ fontSize: '0.78rem' }}>
                        {invoice.invoice_number ?? invoice.original_filename} ·{' '}
                        {invoice.total_amount == null
                          ? 'Amount pending'
                          : formatCurrency(invoice.total_amount, invoice.currency)}{' '}
                        · {invoice.findings.length} findings
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenInvoice(invoice)}
                  >
                    Review
                  </button>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="surface-card" aria-labelledby="recent-activity-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">LATEST RECORDS</p>
            <h2 id="recent-activity-heading">Recent activity</h2>
          </div>
          <a
            className="link-btn"
            href="#invoices"
            onClick={(e) => {
              e.preventDefault()
              onNavigate('invoices')
            }}
          >
            View all history <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>

        {loading && !dashboard ? (
          <div className="skeleton" style={{ height: '160px' }} />
        ) : !dashboard?.recent_invoices.length ? (
          <EmptyState
            icon={<FileText size={20} />}
            title="No invoices uploaded yet"
            description="Upload a PDF, PNG, or JPEG invoice to inspect extracted line items and audit findings."
            action={
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('upload')}>
                Upload first invoice
              </button>
            }
          />
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Invoice #</th>
                  <th className="cell-right">Amount</th>
                  <th>Uploaded</th>
                  <th>Review status</th>
                  <th className="cell-right"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {dashboard.recent_invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td><strong>{invoice.vendor_name ?? 'Unknown vendor'}</strong></td>
                    <td className="mono">{invoice.invoice_number ?? '—'}</td>
                    <td className="cell-right mono">
                      {invoice.total_amount == null
                        ? 'Not extracted'
                        : formatCurrency(invoice.total_amount, invoice.currency)}
                    </td>
                    <td>{formatDate(invoice.uploaded_at, settings?.date_format ?? 'YYYY-MM-DD')}</td>
                    <td><StatusBadge value={invoice.review_status} /></td>
                    <td className="cell-right">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenInvoice(invoice)}
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
