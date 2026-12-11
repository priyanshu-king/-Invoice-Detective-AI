import React from 'react'
import { BarChart3, Download, Printer } from 'lucide-react'
import { INVOICE_REVIEW_STATUSES } from '../../lib/api'
import { formatCurrency, formatDate } from '../../lib/format'
import type { ReportData, WorkspaceSettings } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from '../ui/StatusBadge'

type ReportsModuleProps = {
  reportData: ReportData | null
  settings: WorkspaceSettings | null
  loading: boolean
  error: string
  reportType: string
  dateFrom: string
  dateTo: string
  vendor: string
  currency: string
  reviewStatus: string
  onSetReportType: (val: string) => void
  onSetDateFrom: (val: string) => void
  onSetDateTo: (val: string) => void
  onSetVendor: (val: string) => void
  onSetCurrency: (val: string) => void
  onSetReviewStatus: (val: string) => void
  onGenerate: (event: React.FormEvent<HTMLFormElement>) => void
  onDownloadCsv: () => void
}

export function ReportsModule({
  reportData,
  settings,
  loading,
  error,
  reportType,
  dateFrom,
  dateTo,
  vendor,
  currency,
  reviewStatus,
  onSetReportType,
  onSetDateFrom,
  onSetDateFrom: _unused,
  onSetDateTo,
  onSetVendor,
  onSetCurrency,
  onSetReviewStatus,
  onGenerate,
  onDownloadCsv,
}: ReportsModuleProps) {
  void _unused
  const reportRows = React.useMemo(
    () =>
      (reportData?.items ?? []).filter((item) => {
        if (reportType === 'duplicate_detection') return item.duplicate_matches > 0
        if (reportType === 'due_dates') return Boolean(item.due_date)
        return true
      }),
    [reportData, reportType],
  )

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="reports-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">WORKSPACE REPORTS</p>
            <h2 id="reports-heading">Reports &amp; exports</h2>
            <p className="muted">
              Build filtered audit previews from saved invoices, download sanitized CSVs, or print cleanly to PDF.
            </p>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{error}</span>
          </div>
        )}

        <form className="sub-card report-filter-grid no-print" onSubmit={onGenerate} style={{ marginBottom: '16px' }}>
          <label className="field">
            <span className="field-label">Report type</span>
            <select className="select" value={reportType} onChange={(e) => onSetReportType(e.currentTarget.value)}>
              <option value="invoice_summary">Invoice summary</option>
              <option value="monthly_audit">Monthly audit</option>
              <option value="duplicate_detection">Duplicate report</option>
              <option value="vendor_spending">Vendor spending</option>
              <option value="due_dates">Due-date report</option>
              <option value="review_status">Review status</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">From date</span>
            <input className="input" type="date" value={dateFrom} onChange={(e) => onSetDateFrom(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">To date</span>
            <input className="input" type="date" value={dateTo} onChange={(e) => onSetDateTo(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Vendor</span>
            <input className="input" value={vendor} placeholder="Any vendor" maxLength={255} onChange={(e) => onSetVendor(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Currency</span>
            <input
              className="input mono"
              value={currency}
              placeholder="e.g. INR"
              maxLength={3}
              pattern="[A-Za-z]{3}"
              onChange={(e) => onSetCurrency(e.currentTarget.value.toUpperCase())}
            />
          </label>
          <label className="field">
            <span className="field-label">Review status</span>
            <select className="select" value={reviewStatus} onChange={(e) => onSetReviewStatus(e.currentTarget.value)}>
              <option value="">All statuses</option>
              {INVOICE_REVIEW_STATUSES.map((status) => (
                <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? 'Generating…' : 'Generate report'}
          </button>
        </form>

        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '20px' }}>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={!reportData || loading}
            onClick={onDownloadCsv}
          >
            <Download size={15} aria-hidden="true" />
            Download filtered CSV
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            disabled={!reportData || loading}
            onClick={() => window.print()}
          >
            <Printer size={15} aria-hidden="true" />
            Print / Save as PDF
          </button>
          <span className="muted" style={{ fontSize: '0.8rem' }}>
            Payment status is not stored, so due-date reports do not indicate whether an invoice is unpaid.
          </span>
        </div>

        {loading && !reportData ? (
          <div className="skeleton" style={{ height: '200px' }} />
        ) : !reportData ? (
          <EmptyState
            icon={<BarChart3 size={20} />}
            title="Report preview unavailable"
            description="Adjust filters above and click Generate report to preview workspace data."
          />
        ) : (
          <div style={{ display: 'grid', gap: '16px' }}>
            <div className="vendor-metrics-grid">
              <article className="sub-card">
                <span className="muted" style={{ fontSize: '0.76rem' }}>Invoices matched</span>
                <strong className="mono" style={{ display: 'block', fontSize: '1.15rem', marginTop: '4px' }}>
                  {reportData.invoice_count}
                </strong>
              </article>
              <article className="sub-card">
                <span className="muted" style={{ fontSize: '0.76rem' }}>Audit findings</span>
                <strong className="mono" style={{ display: 'block', fontSize: '1.15rem', marginTop: '4px' }}>
                  {Object.values(reportData.findings_by_severity).reduce((sum, c) => sum + c, 0)}
                </strong>
              </article>
              <article className="sub-card">
                <span className="muted" style={{ fontSize: '0.76rem' }}>Potential duplicate matches</span>
                <strong className="mono" style={{ display: 'block', fontSize: '1.15rem', marginTop: '4px' }}>
                  {reportData.duplicate_matches}
                </strong>
              </article>
              {reportData.total_value_by_currency.map((val) => (
                <article className="sub-card" key={val.currency}>
                  <span className="muted" style={{ fontSize: '0.76rem' }}>Total value · {val.currency}</span>
                  <strong className="mono" style={{ display: 'block', fontSize: '1.15rem', marginTop: '4px' }}>
                    {formatCurrency(val.amount, val.currency)}
                  </strong>
                </article>
              ))}
            </div>

            {reportType === 'monthly_audit' && (
              <div className="sub-card">
                <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem' }}>Monthly invoice volume</h3>
                {reportData.monthly_invoice_volume.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>No invoice dates match these filters.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '0.86rem' }}>
                    {reportData.monthly_invoice_volume.map((row) => (
                      <li key={row.month}><span className="mono">{row.month}</span>: <strong>{row.count}</strong></li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {reportType === 'vendor_spending' && (
              <div className="sub-card">
                <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem' }}>Vendor spending by currency</h3>
                {reportData.vendor_spending.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>No invoice totals match these filters.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '0.86rem' }}>
                    {reportData.vendor_spending.map((row) => (
                      <li key={`${row.vendor}-${row.currency}`}>
                        {row.vendor} ({row.currency}): <strong className="mono">{formatCurrency(row.amount, row.currency)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {reportType === 'review_status' && (
              <div className="sub-card">
                <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem' }}>Review status distribution</h3>
                {Object.keys(reportData.review_status_counts).length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>No invoices match these filters.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '0.86rem' }}>
                    {Object.entries(reportData.review_status_counts).map(([status, count]) => (
                      <li key={status}>{status.replaceAll('_', ' ')}: <strong>{count}</strong></li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {reportRows.length === 0 ? (
              <EmptyState
                title="No matching rows"
                description={
                  reportType === 'duplicate_detection'
                    ? 'No potential duplicate matches are recorded for these filters.'
                    : reportType === 'due_dates'
                      ? 'No invoices with due dates match these filters.'
                      : 'No invoices match the selected report filters.'
                }
              />
            ) : (
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Vendor</th>
                      <th>Invoice date</th>
                      <th>Due date</th>
                      <th className="cell-right">Amount</th>
                      <th>Status</th>
                      <th className="cell-right">Findings</th>
                      <th className="cell-right">Duplicates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportRows.map((item) => (
                      <tr key={item.id}>
                        <td className="mono">{item.invoice_number || `#${item.id}`}</td>
                        <td>{item.vendor_name || 'Not extracted'}</td>
                        <td>{item.invoice_date ? formatDate(item.invoice_date, settings?.date_format ?? 'YYYY-MM-DD') : '—'}</td>
                        <td>{item.due_date ? formatDate(item.due_date, settings?.date_format ?? 'YYYY-MM-DD') : '—'}</td>
                        <td className="cell-right mono">
                          {item.total_amount === null ? 'Not extracted' : formatCurrency(item.total_amount, item.currency)}
                        </td>
                        <td><StatusBadge value={item.review_status} /></td>
                        <td className="cell-right tabular">{item.finding_count}</td>
                        <td className="cell-right tabular">{item.duplicate_matches}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
