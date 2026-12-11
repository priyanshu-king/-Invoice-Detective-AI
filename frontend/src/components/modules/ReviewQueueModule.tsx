import React from 'react'
import { ClipboardCheck } from 'lucide-react'
import { formatCurrency } from '../../lib/format'
import type { AppRoute, Invoice, InvoiceActivityEntry } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { RiskGauge } from '../ui/RiskGauge'
import { StatusBadge } from '../ui/StatusBadge'
import { InvoiceReviewWorkspace } from './InvoiceReviewWorkspace'

type ReviewQueueModuleProps = {
  invoices: Invoice[]
  total: number
  loading: boolean
  error: string
  selectedInvoice: Invoice | null
  busy: boolean
  sourceFileUrl: string | null
  sourceFileError: string
  activityEntries: InvoiceActivityEntry[]
  activityLoading: boolean
  activityError: string
  onSelectInvoice: (invoice: Invoice | null) => void
  onDownloadFile: (invoice: Invoice) => void
  onSaveInvoice: (invoiceId: number, payload: Parameters<typeof InvoiceReviewWorkspace>[0]['onSaveInvoice'] extends (id: number, p: infer P) => Promise<void> ? P : never) => Promise<void>
  onDecideInvoice: (invoice: Invoice, decision: 'approved' | 'rejected', reviewNote: string) => Promise<void>
  onRetryExtraction: (invoice: Invoice) => Promise<void>
  onDeleteInvoice: (invoice: Invoice) => Promise<void>
  onUpdateFindingReview: (invoiceId: number, findingId: number, reviewStatus: string) => Promise<void>
  onNavigate: (route: AppRoute) => void
}

export function ReviewQueueModule({
  invoices,
  total,
  loading,
  error,
  selectedInvoice,
  busy,
  sourceFileUrl,
  sourceFileError,
  activityEntries,
  activityLoading,
  activityError,
  onSelectInvoice,
  onDownloadFile,
  onSaveInvoice,
  onDecideInvoice,
  onRetryExtraction,
  onDeleteInvoice,
  onUpdateFindingReview,
  onNavigate,
}: ReviewQueueModuleProps) {
  const sortedQueue = React.useMemo(
    () => [...invoices].sort((a, b) => (b.risk_analysis?.score ?? 0) - (a.risk_analysis?.score ?? 0)),
    [invoices],
  )

  return (
    <div className="module-page">
      {selectedInvoice ? (
        <InvoiceReviewWorkspace
          key={selectedInvoice.id}
          invoice={selectedInvoice}
          busy={busy}
          sourceFileUrl={sourceFileUrl}
          sourceFileError={sourceFileError}
          activityEntries={activityEntries}
          activityLoading={activityLoading}
          activityError={activityError}
          onBackToQueue={() => onSelectInvoice(null)}
          onDownloadFile={onDownloadFile}
          onSaveInvoice={onSaveInvoice}
          onDecideInvoice={onDecideInvoice}
          onRetryExtraction={onRetryExtraction}
          onDeleteInvoice={onDeleteInvoice}
          onUpdateFindingReview={onUpdateFindingReview}
        />
      ) : (
        <section className="surface-card" aria-labelledby="review-queue-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">HUMAN VERIFICATION</p>
              <h2 id="review-queue-heading">Review queue</h2>
              <p className="muted">
                Invoices ordered by deterministic risk score so high-priority discrepancies are reviewed first.
              </p>
            </div>
            <span className="badge badge-warning">{total} awaiting review</span>
          </div>

          {error ? (
            <div className="alert alert-error" role="alert">
              <span>Review queue could not be loaded: {error}</span>
            </div>
          ) : loading && sortedQueue.length === 0 ? (
            <div className="skeleton" style={{ height: '180px' }} />
          ) : sortedQueue.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck size={20} />}
              title="All caught up"
              description="No invoices currently have a pending review status. Upload a new invoice or inspect Invoice History."
              action={
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('upload')}>
                    Upload invoice
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('invoices')}>
                    View invoice history
                  </button>
                </div>
              }
            />
          ) : (
            <div style={{ display: 'grid', gap: '12px' }}>
              {sortedQueue.map((invoice) => (
                <article
                  key={invoice.id}
                  className="sub-card"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '16px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0 }}>
                    <RiskGauge score={invoice.risk_analysis?.score ?? 0} size={56} />
                    <div style={{ minWidth: 0, display: 'grid', gap: '4px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontSize: '0.96rem' }}>{invoice.vendor_name ?? 'Unknown vendor'}</strong>
                        <StatusBadge value={invoice.processing_status} />
                      </div>
                      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                        <span className="mono">{invoice.invoice_number ?? invoice.original_filename}</span>
                        {' · '}
                        <span className="mono">
                          {invoice.total_amount == null
                            ? 'Amount not extracted'
                            : formatCurrency(invoice.total_amount, invoice.currency)}
                        </span>
                        {' · '}
                        {invoice.findings.length} audit findings
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    aria-label={`Review ${invoice.invoice_number ?? invoice.original_filename}`}
                    onClick={() => onSelectInvoice(invoice)}
                  >
                    Open review
                  </button>
                </article>
              ))}
              {total > sortedQueue.length && (
                <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
                  Showing the first {sortedQueue.length} of {total} invoices awaiting review.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
