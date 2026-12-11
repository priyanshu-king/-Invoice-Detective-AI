import React from 'react'
import { FileText, Search } from 'lucide-react'
import { INVOICE_REVIEW_STATUSES } from '../../lib/api'
import { formatCurrency, formatDate } from '../../lib/format'
import type { AppRoute, Dashboard, Invoice, WorkspaceSettings } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from '../ui/StatusBadge'

type InvoiceHistoryModuleProps = {
  invoices: Invoice[]
  invoiceTotal: number
  dashboard: Dashboard | null
  settings: WorkspaceSettings | null
  selectedId: number | null
  loading: boolean
  loadingMore: boolean
  error: string
  searchText: string
  search: string
  reviewStatusFilter: string
  onSearchTextChange: (value: string) => void
  onSubmitSearch: () => void
  onFilterStatusChange: (status: string) => void
  onClearFilters: () => void
  onLoadMore: () => void
  onOpenInvoice: (invoice: Invoice) => void
  onNavigate: (route: AppRoute) => void
}

export function InvoiceHistoryModule({
  invoices,
  invoiceTotal,
  dashboard,
  settings,
  selectedId,
  loading,
  loadingMore,
  error,
  searchText,
  search,
  reviewStatusFilter,
  onSearchTextChange,
  onSubmitSearch,
  onFilterStatusChange,
  onClearFilters,
  onLoadMore,
  onOpenInvoice,
  onNavigate,
}: InvoiceHistoryModuleProps) {
  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmitSearch()
  }

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="history-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">WORKSPACE ARCHIVE</p>
            <h2 id="history-heading">Invoice history</h2>
            <p className="muted">
              Search, filter, and inspect every processed invoice record in your workspace.
            </p>
          </div>
          {dashboard && (
            <span className="badge badge-neutral">
              {invoiceTotal} invoices · {dashboard.total_findings} findings
            </span>
          )}
        </div>

        <form className="filter-bar" onSubmit={handleFormSubmit} style={{ marginBottom: '18px' }}>
          <label className="field">
            <span className="field-label">Search invoices</span>
            <input
              className="input"
              type="search"
              value={searchText}
              placeholder="Vendor, invoice number, or filename"
              onChange={(event) => onSearchTextChange(event.currentTarget.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Review status</span>
            <select
              className="select"
              value={reviewStatusFilter}
              onChange={(event) => onFilterStatusChange(event.currentTarget.value)}
            >
              <option value="">All statuses</option>
              {INVOICE_REVIEW_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <div className="filter-actions">
            <button className="btn btn-primary" type="submit">
              <Search size={15} aria-hidden="true" />
              Search
            </button>
            <button className="btn btn-secondary" type="button" onClick={onClearFilters}>
              Clear
            </button>
          </div>
        </form>

        {loading ? (
          <div className="skeleton" style={{ height: '220px' }} />
        ) : error ? (
          <div className="alert alert-error" role="alert">
            <span>Invoice history could not be loaded: {error}</span>
          </div>
        ) : invoices.length === 0 ? (
          <EmptyState
            icon={<FileText size={20} />}
            title={search || reviewStatusFilter ? 'No matching invoices' : 'No invoices recorded yet'}
            description={
              search || reviewStatusFilter
                ? 'Try clearing your search or choosing a different review status.'
                : 'Upload your first invoice to begin building your audit history.'
            }
            action={
              search || reviewStatusFilter ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={onClearFilters}>
                  Reset filters
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('upload')}>
                  Upload invoice
                </button>
              )
            }
          />
        ) : (
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vendor</th>
                  <th>Invoice #</th>
                  <th>Date</th>
                  <th className="cell-right">Total</th>
                  <th>Review status</th>
                  <th>Processing</th>
                  <th className="cell-right">Risk</th>
                  <th className="cell-right">Findings</th>
                  <th className="cell-right"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className={selectedId === invoice.id ? 'selected-row' : undefined}>
                    <td><strong>{invoice.vendor_name ?? 'Unknown vendor'}</strong></td>
                    <td className="mono">{invoice.invoice_number ?? '—'}</td>
                    <td>{invoice.invoice_date ? formatDate(invoice.invoice_date, settings?.date_format ?? 'YYYY-MM-DD') : '—'}</td>
                    <td className="cell-right mono">
                      {invoice.total_amount == null ? '—' : formatCurrency(invoice.total_amount, invoice.currency)}
                    </td>
                    <td><StatusBadge value={invoice.review_status} /></td>
                    <td><StatusBadge value={invoice.processing_status} /></td>
                    <td className="cell-right mono">{invoice.risk_analysis?.score ?? 0}/100</td>
                    <td className="cell-right tabular">{invoice.findings.length}</td>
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

        {!loading && !error && invoices.length < invoiceTotal && (
          <div style={{ marginTop: '16px' }}>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={onLoadMore}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading older invoices…' : `Load older invoices (${invoices.length} of ${invoiceTotal})`}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
