import React from 'react'
import { FileSpreadsheet, GitCompare, Pencil, Plus, Trash2 } from 'lucide-react'
import { formatPoComparisonRow } from '../../lib/poComparison'
import { formatCurrency, formatDate, parseRequiredNumber } from '../../lib/format'
import type {
  EditablePOLineItem,
  Invoice,
  PurchaseOrder,
  PurchaseOrderComparison,
  WorkspaceSettings,
} from '../../types/api'
import { ConfirmModal } from '../ui/ConfirmModal'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from '../ui/StatusBadge'

export type PurchaseOrderSavePayload = {
  po_number: string
  vendor_name: string
  currency: string
  order_date: string
  expected_delivery_date: string | null
  tax_rate: number
  status: PurchaseOrder['status']
  line_items: { description: string; quantity: number; unit_price: number }[]
}

type PurchaseOrdersModuleProps = {
  purchaseOrders: PurchaseOrder[]
  invoices: Invoice[]
  settings: WorkspaceSettings | null
  loading: boolean
  saving: boolean
  error: string
  comparison: PurchaseOrderComparison | null
  onSavePurchaseOrder: (editingId: number | null, payload: PurchaseOrderSavePayload) => Promise<boolean>
  onDeletePurchaseOrder: (order: PurchaseOrder) => Promise<void>
  onComparePurchaseOrder: (order: PurchaseOrder, invoiceId: string) => Promise<void>
}

function makeEmptyPOLine(): EditablePOLineItem {
  return {
    key: `po-line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    description: '',
    quantity: '1',
    unit_price: '',
  }
}

export function PurchaseOrdersModule({
  purchaseOrders,
  invoices,
  settings,
  loading,
  saving,
  error,
  comparison,
  onSavePurchaseOrder,
  onDeletePurchaseOrder,
  onComparePurchaseOrder,
}: PurchaseOrdersModuleProps) {
  const defaultCurrency = settings?.default_currency || 'INR'
  const [editingId, setEditingId] = React.useState<number | null>(null)
  const [poNumber, setPoNumber] = React.useState('')
  const [poVendor, setPoVendor] = React.useState('')
  const [poCurrency, setPoCurrency] = React.useState(defaultCurrency)
  const [poOrderDate, setPoOrderDate] = React.useState('')
  const [poExpectedDate, setPoExpectedDate] = React.useState('')
  const [poTaxRate, setPoTaxRate] = React.useState('0')
  const [poStatus, setPoStatus] = React.useState<PurchaseOrder['status']>('open')
  const [poLines, setPoLines] = React.useState<EditablePOLineItem[]>([makeEmptyPOLine()])
  const [formValidationError, setFormValidationError] = React.useState('')
  const [compareInvoiceByPo, setCompareInvoiceByPo] = React.useState<Record<number, string>>({})
  const [deleteTarget, setDeleteTarget] = React.useState<PurchaseOrder | null>(null)

  React.useEffect(() => {
    if (!editingId && !poCurrency) {
      setPoCurrency(defaultCurrency)
    }
  }, [defaultCurrency, editingId, poCurrency])

  function resetForm() {
    setEditingId(null)
    setPoNumber('')
    setPoVendor('')
    setPoCurrency(defaultCurrency)
    setPoOrderDate('')
    setPoExpectedDate('')
    setPoTaxRate('0')
    setPoStatus('open')
    setPoLines([makeEmptyPOLine()])
    setFormValidationError('')
  }

  function startEdit(order: PurchaseOrder) {
    setEditingId(order.id)
    setPoNumber(order.po_number)
    setPoVendor(order.vendor_name)
    setPoCurrency(order.currency)
    setPoOrderDate(order.order_date ?? '')
    setPoExpectedDate(order.expected_delivery_date ?? '')
    setPoTaxRate(String(order.tax_rate))
    setPoStatus(order.status)
    setPoLines(
      order.line_items.map((item, idx) => ({
        key: item.id ? `po-item-${item.id}` : `po-edit-${idx}`,
        description: item.description,
        quantity: String(item.quantity),
        unit_price: String(item.unit_price),
      })),
    )
    setFormValidationError('')
    document.getElementById('purchase-order-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function updateLine(index: number, patch: Partial<EditablePOLineItem>) {
    setPoLines((current) => current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)))
  }

  const previewTotals = React.useMemo(() => {
    let subtotal = 0
    for (const line of poLines) {
      const q = Number(line.quantity)
      const p = Number(line.unit_price)
      if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p >= 0) {
        subtotal += q * p
      }
    }
    const taxRateNum = Number(poTaxRate)
    const validTaxRate = Number.isFinite(taxRateNum) && taxRateNum >= 0 && taxRateNum <= 100 ? taxRateNum : 0
    const taxAmount = (subtotal * validTaxRate) / 100
    return {
      subtotal,
      taxAmount,
      total: subtotal + taxAmount,
    }
  }, [poLines, poTaxRate])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormValidationError('')

    const cleanPoNumber = poNumber.trim()
    const cleanVendor = poVendor.trim()
    const cleanCurrency = poCurrency.trim().toUpperCase()
    if (!cleanPoNumber || !cleanVendor) {
      setFormValidationError('PO number and vendor name are required.')
      return
    }
    if (!/^[A-Z]{3}$/.test(cleanCurrency)) {
      setFormValidationError('Currency must be a 3-letter ISO code (e.g. INR, USD, EUR).')
      return
    }
    if (!poOrderDate) {
      setFormValidationError('Order date is required.')
      return
    }

    const parsedTax = poTaxRate.trim() === '' ? { value: 0, valid: true } : parseRequiredNumber(poTaxRate)
    if (!parsedTax.valid || parsedTax.value < 0 || parsedTax.value > 100) {
      setFormValidationError('Tax rate must be between 0 and 100.')
      return
    }

    const parsedLines: PurchaseOrderSavePayload['line_items'] = []
    for (let i = 0; i < poLines.length; i++) {
      const item = poLines[i]
      if (!item.description.trim()) {
        setFormValidationError(`Line item #${i + 1} requires a description.`)
        return
      }
      const qty = parseRequiredNumber(item.quantity)
      if (!qty.valid || qty.value <= 0) {
        setFormValidationError(`Line item #${i + 1} quantity must be greater than 0.`)
        return
      }
      const price = item.unit_price.trim() === '' ? { value: 0, valid: true } : parseRequiredNumber(item.unit_price)
      if (!price.valid || price.value < 0) {
        setFormValidationError(`Line item #${i + 1} unit price must be 0 or greater.`)
        return
      }
      parsedLines.push({
        description: item.description.trim(),
        quantity: qty.value,
        unit_price: price.value,
      })
    }

    const ok = await onSavePurchaseOrder(editingId, {
      po_number: cleanPoNumber,
      vendor_name: cleanVendor,
      currency: cleanCurrency,
      order_date: poOrderDate,
      expected_delivery_date: poExpectedDate || null,
      tax_rate: parsedTax.value,
      status: poStatus,
      line_items: parsedLines,
    })
    if (ok) resetForm()
  }

  const vendorSuggestions = React.useMemo(
    () => Array.from(new Set(invoices.map((inv) => inv.vendor_name).filter((v): v is string => Boolean(v)))),
    [invoices],
  )

  return (
    <div className="module-page">
      <section className="surface-card" id="purchase-order-form" aria-labelledby="po-form-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">WORKSPACE PURCHASE ORDERS</p>
            <h2 id="po-form-title">
              {editingId ? `Edit purchase order #${editingId}` : 'Create purchase order'}
            </h2>
            <p className="muted">
              Record expected line items, quantities, and tax rates to compare against incoming invoices.
            </p>
          </div>
          <span className="badge badge-neutral">{purchaseOrders.length} saved</span>
        </div>

        {(error || formValidationError) && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{formValidationError || error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: '20px' }}>
          <div className="po-form-grid">
            <label className="field">
              <span className="field-label">PO number</span>
              <input
                className="input mono"
                value={poNumber}
                maxLength={100}
                placeholder="PO-2026-001"
                required
                onChange={(e) => setPoNumber(e.currentTarget.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Vendor</span>
              <input
                className="input"
                list="invoice-vendors-list"
                value={poVendor}
                maxLength={255}
                placeholder="Vendor name"
                required
                onChange={(e) => setPoVendor(e.currentTarget.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Currency</span>
              <input
                className="input mono"
                value={poCurrency}
                maxLength={3}
                minLength={3}
                pattern="[A-Za-z]{3}"
                required
                onChange={(e) => setPoCurrency(e.currentTarget.value.toUpperCase())}
              />
            </label>
            <label className="field">
              <span className="field-label">Order date</span>
              <input
                className="input"
                type="date"
                value={poOrderDate}
                required
                onChange={(e) => setPoOrderDate(e.currentTarget.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Expected delivery</span>
              <input
                className="input"
                type="date"
                value={poExpectedDate}
                onChange={(e) => setPoExpectedDate(e.currentTarget.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Tax rate (%)</span>
              <input
                className="input mono"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={poTaxRate}
                onChange={(e) => setPoTaxRate(e.currentTarget.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Status</span>
              <select
                className="select"
                value={poStatus}
                onChange={(e) => setPoStatus(e.currentTarget.value as PurchaseOrder['status'])}
              >
                <option value="open">Open</option>
                <option value="fulfilled">Fulfilled</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>

          <datalist id="invoice-vendors-list">
            {vendorSuggestions.map((vendor) => (
              <option key={vendor} value={vendor} />
            ))}
          </datalist>

          <div className="sub-card" style={{ display: 'grid', gap: '12px' }}>
            <div className="section-heading" style={{ marginBottom: 0 }}>
              <h3>Line items</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPoLines((current) => [...current, makeEmptyPOLine()])}
              >
                <Plus size={14} aria-hidden="true" />
                Add line item
              </button>
            </div>

            <div>
              <div className="po-lines-header" aria-hidden="true">
                <span>Description</span>
                <span>Quantity</span>
                <span>Unit price</span>
                <span style={{ textAlign: 'right', paddingRight: '6px' }}>Line total</span>
                <span>Action</span>
              </div>
              {poLines.map((item, index) => {
                const q = Number(item.quantity)
                const p = Number(item.unit_price)
                const lineTotal =
                  Number.isFinite(q) && q > 0 && Number.isFinite(p) && p >= 0 ? q * p : 0
                return (
                  <div className="po-line-row" key={item.key}>
                    <div>
                      <span className="line-item-mobile-label">Description</span>
                      <input
                        aria-label={`PO line item ${index + 1} description`}
                        className="input"
                        value={item.description}
                        maxLength={500}
                        placeholder="Item or service description"
                        required
                        onChange={(e) => updateLine(index, { description: e.currentTarget.value })}
                      />
                    </div>
                    <div>
                      <span className="line-item-mobile-label">Quantity</span>
                      <input
                        aria-label={`PO line item ${index + 1} quantity`}
                        className="input mono"
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={item.quantity}
                        required
                        onChange={(e) => updateLine(index, { quantity: e.currentTarget.value })}
                      />
                    </div>
                    <div>
                      <span className="line-item-mobile-label">Unit price</span>
                      <input
                        aria-label={`PO line item ${index + 1} unit price`}
                        className="input mono"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={item.unit_price}
                        onChange={(e) => updateLine(index, { unit_price: e.currentTarget.value })}
                      />
                    </div>
                    <div className="po-line-amount">
                      <span className="line-item-mobile-label">Line total</span>
                      {formatCurrency(lineTotal, /^[A-Z]{3}$/.test(poCurrency.trim()) ? poCurrency.trim() : 'INR')}
                    </div>
                    <div>
                      <button
                        type="button"
                        className="link-btn link-btn-danger"
                        disabled={poLines.length === 1}
                        aria-label={`Remove line item ${index + 1}`}
                        onClick={() => setPoLines((current) => current.filter((_, idx) => idx !== index))}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="po-summary-strip">
            <div className="po-summary-totals">
              <span>
                <span className="muted">Subtotal: </span>
                <strong className="mono">
                  {formatCurrency(previewTotals.subtotal, /^[A-Z]{3}$/.test(poCurrency) ? poCurrency : 'INR')}
                </strong>
              </span>
              <span>
                <span className="muted">Tax ({poTaxRate || '0'}%): </span>
                <strong className="mono">
                  {formatCurrency(previewTotals.taxAmount, /^[A-Z]{3}$/.test(poCurrency) ? poCurrency : 'INR')}
                </strong>
              </span>
              <span>
                <span className="muted">Estimated total: </span>
                <strong className="mono">
                  {formatCurrency(previewTotals.total, /^[A-Z]{3}$/.test(poCurrency) ? poCurrency : 'INR')}
                </strong>
              </span>
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {editingId && (
                <button type="button" className="btn btn-secondary" onClick={resetForm}>
                  Cancel edit
                </button>
              )}
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create purchase order'}
              </button>
            </div>
          </div>
        </form>
      </section>

      {comparison && (
        <section className="surface-card" role="status" aria-labelledby="po-comparison-title" style={{ borderLeft: '4px solid var(--accent-champagne)' }}>
          <div className="section-heading">
            <div>
              <p className="eyebrow">PO COMPARISON RESULT</p>
              <h2 id="po-comparison-title">
                {comparison.po_number} vs Invoice #{comparison.invoice_id}
              </h2>
              <p className="muted">
                The comparison and any mismatch findings are saved with the invoice review history.
              </p>
            </div>
          </div>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Comparison check</th>
                  <th>Details</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {comparison.comparison_result.map((result, idx) => {
                  const row = formatPoComparisonRow(result)
                  return (
                    <tr key={`${row.checkLabel}-${idx}`}>
                      <td style={{ textTransform: 'capitalize' }}><strong>{row.checkLabel}</strong></td>
                      <td className="mono" style={{ fontSize: '0.82rem' }}>{row.details}</td>
                      <td>
                        <StatusBadge value={row.outcomeLabel} tone={row.tone} label={row.outcomeLabel} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="surface-card" aria-labelledby="saved-pos-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">SAVED PURCHASE ORDERS</p>
            <h2 id="saved-pos-heading">Purchase order ledger</h2>
          </div>
        </div>

        {loading ? (
          <div className="skeleton" style={{ height: '180px' }} />
        ) : purchaseOrders.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet size={20} />}
            title="No purchase orders saved yet"
            description="Create a purchase order above to validate vendor invoices against expected line items and totals."
          />
        ) : (
          <div className="po-cards-grid">
            {purchaseOrders.map((order) => {
              const selectedInvoiceForPo = compareInvoiceByPo[order.id] ?? ''
              return (
                <article className="sub-card" key={order.id} style={{ display: 'grid', gap: '14px', alignContent: 'start' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <strong className="mono" style={{ fontSize: '1.02rem' }}>{order.po_number}</strong>
                        <StatusBadge value={order.status} />
                      </div>
                      <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                        {order.vendor_name} · <strong className="mono">{formatCurrency(order.total_amount, order.currency)}</strong>
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startEdit(order)}
                      >
                        <Pencil size={13} aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => setDeleteTarget(order)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </div>

                  <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                    Ordered: {order.order_date ? formatDate(order.order_date, settings?.date_format ?? 'YYYY-MM-DD') : 'Not set'}
                    {' · '}Expected delivery: {order.expected_delivery_date ? formatDate(order.expected_delivery_date, settings?.date_format ?? 'YYYY-MM-DD') : 'Not set'}
                    <br />
                    Subtotal {formatCurrency(order.subtotal, order.currency)} · Tax {formatCurrency(order.tax_amount, order.currency)} ({order.tax_rate}%)
                  </p>

                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th className="cell-right">Qty × Price</th>
                          <th className="cell-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {order.line_items.map((item) => (
                          <tr key={item.id ?? item.item_order}>
                            <td>{item.description}</td>
                            <td className="cell-right mono">
                              {item.quantity} × {formatCurrency(item.unit_price, order.currency)}
                            </td>
                            <td className="cell-right mono">
                              <strong>{formatCurrency(item.amount, order.currency)}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="po-compare-bar">
                    <label className="field">
                      <span className="field-label">Compare with invoice</span>
                      <select
                        className="select"
                        value={selectedInvoiceForPo}
                        onChange={(e) => {
                          const val = e.currentTarget.value
                          setCompareInvoiceByPo((prev) => ({ ...prev, [order.id]: val }))
                        }}
                      >
                        <option value="">Select an invoice</option>
                        {invoices.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            #{inv.id} · {inv.vendor_name || 'Unknown vendor'} · {inv.invoice_number || 'No number'}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={saving || invoices.length === 0 || !selectedInvoiceForPo}
                      onClick={() => void onComparePurchaseOrder(order, selectedInvoiceForPo)}
                    >
                      <GitCompare size={15} aria-hidden="true" />
                      Compare
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete purchase order?"
        message={deleteTarget ? `Delete purchase order ${deleteTarget.po_number}? This action cannot be undone.` : ''}
        confirmLabel="Delete purchase order"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          const target = deleteTarget
          setDeleteTarget(null)
          if (target) {
            if (editingId === target.id) resetForm()
            void onDeletePurchaseOrder(target)
          }
        }}
      />
    </div>
  )
}
