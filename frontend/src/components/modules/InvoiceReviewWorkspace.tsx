import React from 'react'
import { ArrowLeft, CheckCircle2, Download, RotateCcw, Trash2, XCircle } from 'lucide-react'
import { INVOICE_REVIEW_STATUSES, REVIEW_STATUSES } from '../../lib/api'
import { parseOptionalNumber } from '../../lib/format'
import type {
  EditableLineItem,
  Invoice,
  InvoiceActivityEntry,
  LineItem,
} from '../../types/api'
import { ConfirmModal } from '../ui/ConfirmModal'
import { RiskGauge } from '../ui/RiskGauge'
import { StatusBadge } from '../ui/StatusBadge'

type InvoiceUpdatePayload = {
  vendor_name: string | null
  invoice_number: string | null
  invoice_date: string | null
  due_date: string | null
  currency: string
  vendor_address: string | null
  subtotal: number | null
  tax_amount: number | null
  cgst_amount: number | null
  sgst_amount: number | null
  igst_amount: number | null
  tax_rate: number | null
  discount_amount: number | null
  total_amount: number | null
  gstin: string | null
  notes: string | null
  review_status: string
  line_items: {
    description: string | null
    quantity: number | null
    unit_price: number | null
    amount: number | null
    tax_rate: number | null
    tax_amount: number | null
    item_order: number
  }[]
}

type InvoiceReviewWorkspaceProps = {
  invoice: Invoice
  busy: boolean
  sourceFileUrl: string | null
  sourceFileError: string
  activityEntries: InvoiceActivityEntry[]
  activityLoading: boolean
  activityError: string
  onBackToQueue: () => void
  onDownloadFile: (invoice: Invoice) => void
  onSaveInvoice: (invoiceId: number, payload: InvoiceUpdatePayload) => Promise<void>
  onDecideInvoice: (invoice: Invoice, decision: 'approved' | 'rejected', reviewNote: string) => Promise<void>
  onRetryExtraction: (invoice: Invoice) => Promise<void>
  onDeleteInvoice: (invoice: Invoice) => Promise<void>
  onUpdateFindingReview: (invoiceId: number, findingId: number, reviewStatus: string) => Promise<void>
}

function toStringNum(value: number | null | undefined): string {
  return value == null ? '' : String(value)
}

function toEditableLineItems(items: LineItem[]): EditableLineItem[] {
  return items.map((item, idx) => ({
    key: item.id ? `item-${item.id}` : `new-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    id: item.id,
    description: item.description ?? '',
    quantity: toStringNum(item.quantity),
    unit_price: toStringNum(item.unit_price),
    amount: toStringNum(item.amount),
    tax_rate: toStringNum(item.tax_rate),
    tax_amount: toStringNum(item.tax_amount),
  }))
}

export function InvoiceReviewWorkspace({
  invoice,
  busy,
  sourceFileUrl,
  sourceFileError,
  activityEntries,
  activityLoading,
  activityError,
  onBackToQueue,
  onDownloadFile,
  onSaveInvoice,
  onDecideInvoice,
  onRetryExtraction,
  onDeleteInvoice,
  onUpdateFindingReview,
}: InvoiceReviewWorkspaceProps) {
  const [vendorName, setVendorName] = React.useState(invoice.vendor_name ?? '')
  const [invoiceNumber, setInvoiceNumber] = React.useState(invoice.invoice_number ?? '')
  const [invoiceDate, setInvoiceDate] = React.useState(invoice.invoice_date ?? '')
  const [dueDate, setDueDate] = React.useState(invoice.due_date ?? '')
  const [currency, setCurrency] = React.useState(invoice.currency || 'INR')
  const [gstin, setGstin] = React.useState(invoice.gstin ?? '')
  const [vendorAddress, setVendorAddress] = React.useState(invoice.vendor_address ?? '')
  const [subtotal, setSubtotal] = React.useState(toStringNum(invoice.subtotal))
  const [taxAmount, setTaxAmount] = React.useState(toStringNum(invoice.tax_amount))
  const [cgstAmount, setCgstAmount] = React.useState(toStringNum(invoice.cgst_amount))
  const [sgstAmount, setSgstAmount] = React.useState(toStringNum(invoice.sgst_amount))
  const [igstAmount, setIgstAmount] = React.useState(toStringNum(invoice.igst_amount))
  const [taxRate, setTaxRate] = React.useState(toStringNum(invoice.tax_rate))
  const [discountAmount, setDiscountAmount] = React.useState(toStringNum(invoice.discount_amount))
  const [totalAmount, setTotalAmount] = React.useState(toStringNum(invoice.total_amount))
  const [reviewStatus, setReviewStatus] = React.useState(invoice.review_status)
  const [notes, setNotes] = React.useState(invoice.notes ?? '')
  const [lineItems, setLineItems] = React.useState<EditableLineItem[]>(() => toEditableLineItems(invoice.line_items))
  const [reviewNote, setReviewNote] = React.useState('')
  const [validationError, setValidationError] = React.useState('')
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false)

  React.useEffect(() => {
    setVendorName(invoice.vendor_name ?? '')
    setInvoiceNumber(invoice.invoice_number ?? '')
    setInvoiceDate(invoice.invoice_date ?? '')
    setDueDate(invoice.due_date ?? '')
    setCurrency(invoice.currency || 'INR')
    setGstin(invoice.gstin ?? '')
    setVendorAddress(invoice.vendor_address ?? '')
    setSubtotal(toStringNum(invoice.subtotal))
    setTaxAmount(toStringNum(invoice.tax_amount))
    setCgstAmount(toStringNum(invoice.cgst_amount))
    setSgstAmount(toStringNum(invoice.sgst_amount))
    setIgstAmount(toStringNum(invoice.igst_amount))
    setTaxRate(toStringNum(invoice.tax_rate))
    setDiscountAmount(toStringNum(invoice.discount_amount))
    setTotalAmount(toStringNum(invoice.total_amount))
    setReviewStatus(invoice.review_status)
    setNotes(invoice.notes ?? '')
    setLineItems(toEditableLineItems(invoice.line_items))
    setValidationError('')
  }, [invoice])

  function updateLineItem(index: number, patch: Partial<EditableLineItem>) {
    setLineItems((current) =>
      current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    )
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setValidationError('')

    const parsedSubtotal = parseOptionalNumber(subtotal)
    const parsedTax = parseOptionalNumber(taxAmount)
    const parsedCgst = parseOptionalNumber(cgstAmount)
    const parsedSgst = parseOptionalNumber(sgstAmount)
    const parsedIgst = parseOptionalNumber(igstAmount)
    const parsedTaxRate = parseOptionalNumber(taxRate)
    const parsedDiscount = parseOptionalNumber(discountAmount)
    const parsedTotal = parseOptionalNumber(totalAmount)

    if (
      !parsedSubtotal.valid ||
      !parsedTax.valid ||
      !parsedCgst.valid ||
      !parsedSgst.valid ||
      !parsedIgst.valid ||
      !parsedTaxRate.valid ||
      !parsedDiscount.valid ||
      !parsedTotal.valid
    ) {
      setValidationError('Invoice amounts must be valid numbers or left blank.')
      return
    }

    const parsedLines: InvoiceUpdatePayload['line_items'] = []
    for (let i = 0; i < lineItems.length; i++) {
      const row = lineItems[i]
      const q = parseOptionalNumber(row.quantity)
      const up = parseOptionalNumber(row.unit_price)
      const amt = parseOptionalNumber(row.amount)
      const tr = parseOptionalNumber(row.tax_rate)
      const ta = parseOptionalNumber(row.tax_amount)
      if (!q.valid || !up.valid || !amt.valid || !tr.valid || !ta.valid) {
        setValidationError(`Line item #${i + 1} contains an invalid number.`)
        return
      }
      parsedLines.push({
        description: row.description.trim() || null,
        quantity: q.value,
        unit_price: up.value,
        amount: amt.value,
        tax_rate: tr.value,
        tax_amount: ta.value,
        item_order: i,
      })
    }

    await onSaveInvoice(invoice.id, {
      vendor_name: vendorName.trim() || null,
      invoice_number: invoiceNumber.trim() || null,
      invoice_date: invoiceDate.trim() || null,
      due_date: dueDate.trim() || null,
      currency: currency.trim() || 'INR',
      vendor_address: vendorAddress.trim() || null,
      subtotal: parsedSubtotal.value,
      tax_amount: parsedTax.value,
      cgst_amount: parsedCgst.value,
      sgst_amount: parsedSgst.value,
      igst_amount: parsedIgst.value,
      tax_rate: parsedTaxRate.value,
      discount_amount: parsedDiscount.value,
      total_amount: parsedTotal.value,
      gstin: gstin.trim() || null,
      notes: notes.trim() || null,
      review_status: reviewStatus,
      line_items: parsedLines,
    })
  }

  return (
    <section className="surface-card" id="review-detail" aria-labelledby="review-detail-title" style={{ display: 'grid', gap: '20px' }}>
      <div className="section-heading" style={{ marginBottom: 0 }}>
        <div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ marginBottom: '8px', paddingLeft: '4px' }}
            onClick={onBackToQueue}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Back to review queue
          </button>
          <p className="eyebrow">
            Extraction {invoice.processing_status} · confidence {invoice.extraction_confidence}
            {invoice.extraction_method ? ` · ${invoice.extraction_method}` : ''}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
            <h2 id="review-detail-title">Review invoice #{invoice.id}</h2>
            <StatusBadge value={invoice.review_status} />
          </div>
          <p className="muted">
            {invoice.original_filename} · {invoice.file_type} · attempt {invoice.processing_attempts}
          </p>
        </div>

        <div className="section-actions">
          <button
            className="btn btn-primary btn-sm"
            type="button"
            disabled={busy || invoice.review_status === 'approved'}
            onClick={() => void onDecideInvoice(invoice, 'approved', reviewNote)}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            Approve
          </button>
          <button
            className="btn btn-danger btn-sm"
            type="button"
            disabled={busy || invoice.review_status === 'rejected'}
            onClick={() => void onDecideInvoice(invoice, 'rejected', reviewNote)}
          >
            <XCircle size={15} aria-hidden="true" />
            Reject
          </button>
          {invoice.processing_status === 'failed' && (
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={busy}
              onClick={() => void onRetryExtraction(invoice)}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Retry extraction
            </button>
          )}
          <button
            className="btn btn-danger btn-sm"
            type="button"
            disabled={busy}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            <Trash2 size={15} aria-hidden="true" />
            Delete
          </button>
        </div>
      </div>

      {invoice.processing_error && (
        <div className="alert alert-error" role="alert">
          <span>Extraction needs attention: {invoice.processing_error}</span>
        </div>
      )}

      <label className="field">
        <span className="field-label">Decision note (optional — recorded on Approve / Reject)</span>
        <textarea
          className="textarea"
          style={{ minHeight: '60px' }}
          value={reviewNote}
          maxLength={2000}
          rows={2}
          placeholder="Document the reason for approving or rejecting this invoice…"
          onChange={(event) => setReviewNote(event.currentTarget.value)}
        />
      </label>

      <section className="risk-card" aria-label="Explainable risk assessment">
        <RiskGauge score={invoice.risk_analysis.score} />
        <div style={{ flex: 1, minWidth: '240px', display: 'grid', gap: '8px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <div>
              <p className="eyebrow" style={{ marginBottom: '2px' }}>DETERMINISTIC RISK SIGNAL</p>
              <h3 style={{ margin: 0, fontSize: '1.05rem' }}>{invoice.risk_analysis.category}</h3>
            </div>
            <span className="badge badge-neutral">
              AI provider: {invoice.risk_analysis.provider_status.replaceAll('_', ' ')}
            </span>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>{invoice.risk_analysis.explanation}</p>
          {invoice.risk_analysis.factors.length > 0 ? (
            <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '0.84rem' }}>
              {invoice.risk_analysis.factors.map((factor, idx) => (
                <li key={`${factor.finding_type}-${idx}`}>
                  <strong>{factor.title}:</strong> {factor.description}{' '}
                  <span className="muted">
                    ({factor.contribution} pts · {Math.round(factor.confidence_score * 100)}% rule confidence · {factor.recommended_action})
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
              No stored rule findings. Always verify totals against the source document.
            </p>
          )}
        </div>
      </section>

      <div className="review-workspace">
        <aside className="source-viewer-card" aria-label="Source document preview">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ display: 'block', fontSize: '0.92rem' }}>Original document</strong>
              <small className="muted" style={{ overflowWrap: 'anywhere' }}>{invoice.original_filename}</small>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onDownloadFile(invoice)}
            >
              <Download size={14} aria-hidden="true" />
              Download
            </button>
          </div>

          <div className="document-stage">
            {sourceFileError ? (
              <p className="muted" role="alert" style={{ padding: '20px', textAlign: 'center' }}>
                Source document could not be loaded: {sourceFileError}
              </p>
            ) : !sourceFileUrl ? (
              <p className="muted" role="status">Loading protected source document…</p>
            ) : invoice.file_type.toLowerCase() === '.pdf' ? (
              <iframe
                src={sourceFileUrl}
                title={`Source document: ${invoice.original_filename}`}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <img
                src={sourceFileUrl}
                alt={`Source invoice ${invoice.original_filename}`}
                loading="lazy"
              />
            )}
          </div>
        </aside>

        <form className="editor-grid" onSubmit={(e) => void handleSubmit(e)}>
          <div className="field-wide sub-card" style={{ padding: '12px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span className="badge badge-info">Confidence: {invoice.extraction_confidence}</span>
            <span className="muted" style={{ fontSize: '0.82rem' }}>
              Verify extracted fields below, clear or correct values, then save to rerun deterministic checks.
            </span>
          </div>

          {validationError && (
            <div className="alert alert-error field-wide" role="alert">
              <span>{validationError}</span>
            </div>
          )}

          <label className="field">
            <span className="field-label">Vendor</span>
            <input className="input" value={vendorName} maxLength={255} onChange={(e) => setVendorName(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Invoice number</span>
            <input className="input mono" value={invoiceNumber} maxLength={100} onChange={(e) => setInvoiceNumber(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Invoice date</span>
            <input className="input" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Due date</span>
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Currency</span>
            <input className="input mono" value={currency} maxLength={10} onChange={(e) => setCurrency(e.currentTarget.value.toUpperCase())} />
          </label>
          <label className="field">
            <span className="field-label">GSTIN</span>
            <input className="input mono" value={gstin} maxLength={15} onChange={(e) => setGstin(e.currentTarget.value.toUpperCase())} />
          </label>
          <label className="field field-wide">
            <span className="field-label">Vendor address</span>
            <input className="input" value={vendorAddress} maxLength={5000} onChange={(e) => setVendorAddress(e.currentTarget.value)} />
          </label>

          <label className="field">
            <span className="field-label">Subtotal</span>
            <input className="input mono" type="number" step="0.0001" value={subtotal} onChange={(e) => setSubtotal(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Tax amount</span>
            <input className="input mono" type="number" step="0.0001" value={taxAmount} onChange={(e) => setTaxAmount(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Total amount</span>
            <input className="input mono" type="number" step="0.0001" value={totalAmount} onChange={(e) => setTotalAmount(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">CGST</span>
            <input className="input mono" type="number" step="0.0001" value={cgstAmount} onChange={(e) => setCgstAmount(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">SGST</span>
            <input className="input mono" type="number" step="0.0001" value={sgstAmount} onChange={(e) => setSgstAmount(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">IGST</span>
            <input className="input mono" type="number" step="0.0001" value={igstAmount} onChange={(e) => setIgstAmount(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Tax rate (%)</span>
            <input className="input mono" type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(e) => setTaxRate(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Discount</span>
            <input className="input mono" type="number" min="0" step="0.0001" value={discountAmount} onChange={(e) => setDiscountAmount(e.currentTarget.value)} />
          </label>
          <label className="field">
            <span className="field-label">Review status</span>
            <select className="select" value={reviewStatus} onChange={(e) => setReviewStatus(e.currentTarget.value)}>
              {INVOICE_REVIEW_STATUSES.map((status) => (
                <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
              ))}
            </select>
          </label>
          <label className="field field-wide">
            <span className="field-label">Notes</span>
            <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
          </label>

          <div className="field-wide" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '16px', display: 'grid', gap: '10px' }}>
            <div className="section-heading" style={{ marginBottom: '4px' }}>
              <h3>Line items</h3>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={() =>
                  setLineItems((items) => [
                    ...items,
                    {
                      key: `new-${Date.now()}-${items.length}`,
                      description: '',
                      quantity: '',
                      unit_price: '',
                      amount: '',
                      tax_rate: '',
                      tax_amount: '',
                    },
                  ])
                }
              >
                + Add line item
              </button>
            </div>

            {lineItems.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                No line items were extracted. Add them if they appear on the source invoice.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: '10px', minWidth: 0 }}>
                {lineItems.map((item, index) => (
                  <div className="invoice-line-card" key={item.key}>
                    <div className="invoice-line-top">
                      <label className="field">
                        <span className="field-label">Item #{index + 1} description</span>
                        <input
                          className="input"
                          value={item.description}
                          maxLength={500}
                          placeholder="Line item description"
                          onChange={(e) => updateLineItem(index, { description: e.currentTarget.value })}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--status-danger-text)' }}
                        aria-label={`Remove line item ${index + 1}`}
                        onClick={() => setLineItems((items) => items.filter((_, idx) => idx !== index))}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="invoice-line-nums">
                      <label className="field">
                        <span className="field-label">Qty</span>
                        <input
                          aria-label={`Line item ${index + 1} quantity`}
                          className="input mono"
                          type="number"
                          min="0"
                          step="0.000001"
                          value={item.quantity}
                          onChange={(e) => updateLineItem(index, { quantity: e.currentTarget.value })}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Unit price</span>
                        <input
                          aria-label={`Line item ${index + 1} unit price`}
                          className="input mono"
                          type="number"
                          min="0"
                          step="0.0001"
                          value={item.unit_price}
                          onChange={(e) => updateLineItem(index, { unit_price: e.currentTarget.value })}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Amount</span>
                        <input
                          aria-label={`Line item ${index + 1} amount`}
                          className="input mono"
                          type="number"
                          min="0"
                          step="0.0001"
                          value={item.amount}
                          onChange={(e) => updateLineItem(index, { amount: e.currentTarget.value })}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Tax %</span>
                        <input
                          aria-label={`Line item ${index + 1} tax rate`}
                          className="input mono"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={item.tax_rate}
                          onChange={(e) => updateLineItem(index, { tax_rate: e.currentTarget.value })}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Line tax</span>
                        <input
                          aria-label={`Line item ${index + 1} tax amount`}
                          className="input mono"
                          type="number"
                          min="0"
                          step="0.0001"
                          value={item.tax_amount}
                          onChange={(e) => updateLineItem(index, { tax_amount: e.currentTarget.value })}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="field-wide" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '6px' }}>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Saving corrections…' : 'Save corrections & rerun checks'}
            </button>
          </div>
        </form>
      </div>

      <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '18px' }}>
        <h3 style={{ margin: '0 0 12px' }}>Audit findings ({invoice.findings.length})</h3>
        {invoice.findings.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No findings recorded for this invoice.</p>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            {invoice.findings.map((finding) => (
              <article key={finding.id} className="sub-card" style={{ display: 'grid', gap: '8px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                    <StatusBadge value={finding.severity} />
                    <strong>{finding.title}</strong>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem' }}>
                    <span className="muted">Review state</span>
                    <select
                      className="select"
                      style={{ minHeight: '34px', width: '150px', padding: '4px 8px', fontSize: '0.82rem' }}
                      value={finding.review_status}
                      disabled={busy}
                      onChange={(event) => void onUpdateFindingReview(invoice.id, finding.id, event.currentTarget.value)}
                    >
                      {REVIEW_STATUSES.map((status) => (
                        <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem' }}>{finding.description}</p>
                <p style={{ margin: 0, fontSize: '0.84rem' }}>
                  <strong>Suggested action:</strong> {finding.suggested_action}
                </p>
                {finding.affected_fields?.length ? (
                  <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
                    Fields: {finding.affected_fields.join(', ')}
                  </p>
                ) : null}
                {finding.evidence && (
                  <details style={{ marginTop: '4px' }}>
                    <summary className="link-btn" style={{ paddingLeft: 0 }}>Inspect evidence JSON</summary>
                    <pre
                      className="mono"
                      style={{
                        marginTop: '8px',
                        padding: '12px',
                        borderRadius: '8px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.78rem',
                        overflowX: 'auto',
                      }}
                    >
                      {JSON.stringify(finding.evidence, null, 2)}
                    </pre>
                  </details>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      <section style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '18px' }} aria-labelledby="activity-history-title">
        <h3 id="activity-history-title" style={{ margin: '0 0 12px' }}>Activity history</h3>
        {activityError ? (
          <div className="alert alert-error" role="alert">Activity history could not be loaded: {activityError}</div>
        ) : activityLoading ? (
          <p className="muted" role="status">Loading invoice activity…</p>
        ) : activityEntries.length === 0 ? (
          <p className="muted">No activity was recorded for this invoice yet.</p>
        ) : (
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '10px' }}>
            {activityEntries.map((entry) => (
              <li
                key={entry.id}
                style={{
                  borderLeft: '2px solid var(--accent-champagne)',
                  paddingLeft: '12px',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '6px' }}>
                  <strong style={{ fontSize: '0.88rem' }}>{entry.summary}</strong>
                  <time className="muted" style={{ fontSize: '0.78rem' }} dateTime={entry.created_at}>
                    {new Date(entry.created_at).toLocaleString()}
                  </time>
                </div>
                {entry.changed_fields.length > 0 && (
                  <p className="muted" style={{ margin: '3px 0 0', fontSize: '0.8rem' }}>
                    Updated: {entry.changed_fields.map((f) => f.replaceAll('_', ' ')).join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {invoice.raw_extracted_text && (
        <details style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '14px' }}>
          <summary className="link-btn" style={{ paddingLeft: 0 }}>Show raw extracted source text</summary>
          <pre
            className="mono"
            style={{
              marginTop: '10px',
              padding: '14px',
              borderRadius: '10px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.78rem',
              maxHeight: '260px',
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
            }}
          >
            {invoice.raw_extracted_text}
          </pre>
        </details>
      )}

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete invoice record?"
        message={`This permanently removes ${invoice.original_filename}, its extracted line items, findings, and stored document file.`}
        confirmLabel="Delete invoice"
        busy={busy}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false)
          void onDeleteInvoice(invoice)
        }}
      />
    </section>
  )
}
