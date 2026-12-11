import { ArrowRight, CopyCheck, X } from 'lucide-react'
import { formatCurrency } from '../../lib/format'
import type { DuplicateComparison, DuplicateDetection, Invoice } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from '../ui/StatusBadge'

type DuplicatesModuleProps = {
  detections: DuplicateDetection[]
  error: string
  comparison: DuplicateComparison | null
  comparisonLoadingId: number | null
  comparisonError: string
  onCompare: (detection: DuplicateDetection) => void
  onCloseComparison: () => void
  onOpenInvoice: (invoice: Invoice) => void
}

export function DuplicatesModule({
  detections,
  error,
  comparison,
  comparisonLoadingId,
  comparisonError,
  onCompare,
  onCloseComparison,
  onOpenInvoice,
}: DuplicatesModuleProps) {
  const comparisonRows = comparison
    ? [
        {
          label: 'Vendor',
          source: comparison.source?.vendor_name ?? 'Not persisted',
          matched: comparison.matched.vendor_name ?? 'Not extracted',
        },
        {
          label: 'Invoice number',
          source: comparison.source?.invoice_number ?? 'Not persisted',
          matched: comparison.matched.invoice_number ?? 'Not extracted',
        },
        {
          label: 'Invoice date',
          source: comparison.source?.invoice_date ?? 'Not persisted',
          matched: comparison.matched.invoice_date ?? 'Not extracted',
        },
        {
          label: 'Total amount',
          source: comparison.source
            ? comparison.source.total_amount == null
              ? 'Not extracted'
              : formatCurrency(comparison.source.total_amount, comparison.source.currency)
            : 'Upload not retained',
          matched:
            comparison.matched.total_amount == null
              ? 'Not extracted'
              : formatCurrency(comparison.matched.total_amount, comparison.matched.currency),
        },
        {
          label: 'Review status',
          source: comparison.source?.review_status.replaceAll('_', ' ') ?? 'Not persisted',
          matched: comparison.matched.review_status.replaceAll('_', ' '),
        },
      ]
    : []

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="duplicates-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">POTENTIAL MATCHES</p>
            <h2 id="duplicates-heading">Duplicate detection</h2>
            <p className="muted">
              Exact file hash rejections and matching invoice numbers or amounts flagged for side-by-side verification.
            </p>
          </div>
          <span className="badge badge-neutral">{detections.length} saved matches</span>
        </div>

        {error ? (
          <div className="alert alert-error" role="alert">
            <span>Duplicate matches could not be loaded: {error}</span>
          </div>
        ) : detections.length === 0 ? (
          <EmptyState
            icon={<CopyCheck size={20} />}
            title="No duplicate matches recorded"
            description="Uploading an identical file or an invoice sharing a vendor, invoice number, or amount creates a side-by-side record here."
          />
        ) : (
          <div style={{ display: 'grid', gap: '10px' }}>
            {detections.map((detection) => {
              const pct = Math.round(detection.confidence * 100)
              return (
                <article
                  key={detection.id}
                  className="sub-card"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '14px',
                  }}
                >
                  <div style={{ display: 'grid', gap: '6px', minWidth: '220px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <strong style={{ textTransform: 'capitalize' }}>
                        {detection.match_type.replaceAll('_', ' ')} match
                      </strong>
                      <StatusBadge value={pct >= 90 ? 'high' : 'medium'} />
                    </div>
                    <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                      {detection.source_invoice_id == null
                        ? 'Blocked upload attempt'
                        : `Invoice #${detection.source_invoice_id}`}{' '}
                      matches <strong className="mono">Invoice #{detection.matched_invoice_id}</strong> · {pct}% confidence
                    </p>
                  </div>

                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => onCompare(detection)}
                    disabled={comparisonLoadingId === detection.id}
                  >
                    {comparisonLoadingId === detection.id ? 'Loading comparison…' : 'Compare records'}
                  </button>
                </article>
              )
            })}
          </div>
        )}
      </section>

      {comparisonError && (
        <div className="alert alert-error" role="alert">
          <span>Comparison details could not be loaded: {comparisonError}</span>
        </div>
      )}

      {comparison && (
        <section className="surface-card" aria-labelledby="comparison-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">
                SIDE-BY-SIDE CHECK · {Math.round(comparison.detection.confidence * 100)}% MATCH
              </p>
              <h2 id="comparison-heading">Compare invoice details</h2>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCloseComparison}>
              <X size={15} aria-hidden="true" />
              Close comparison
            </button>
          </div>

          <div className="dup-compare-grid" style={{ marginBottom: '18px' }}>
            <article className="sub-card" style={{ display: 'grid', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span className="badge badge-info">Source A</span>
                <strong className="mono" style={{ fontSize: '0.85rem' }}>
                  {comparison.source ? `Invoice #${comparison.source.id}` : 'Upload attempt'}
                </strong>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                {comparison.source?.original_filename ?? 'Exact duplicate upload was rejected before persistence.'}
              </p>
              {comparison.source && (
                <div>
                  <button
                    type="button"
                    className="link-btn"
                    style={{ paddingLeft: 0 }}
                    onClick={() => comparison.source && onOpenInvoice(comparison.source)}
                  >
                    Review source invoice <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </article>

            <article className="sub-card" style={{ display: 'grid', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span className="badge badge-warning">Existing B</span>
                <strong className="mono" style={{ fontSize: '0.85rem' }}>
                  Invoice #{comparison.matched.id}
                </strong>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                {comparison.matched.original_filename}
              </p>
              <div>
                <button
                  type="button"
                  className="link-btn"
                  style={{ paddingLeft: 0 }}
                  onClick={() => onOpenInvoice(comparison.matched)}
                >
                  Review existing invoice <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice field</th>
                  <th>Source A</th>
                  <th>Existing record B</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr key={row.label}>
                    <td><strong>{row.label}</strong></td>
                    <td>{row.source}</td>
                    <td>{row.matched}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
