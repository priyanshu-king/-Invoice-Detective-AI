export type FormattedPoComparisonRow = {
  checkLabel: string
  details: string
  tone: 'success' | 'danger' | 'warning' | 'neutral'
  outcomeLabel: string
}

export function formatPoComparisonRow(result: Record<string, unknown>): FormattedPoComparisonRow {
  const field = String(result.field ?? 'Comparison')
  const isLineItem = field.startsWith('line_item_')

  if (isLineItem) {
    const poDesc = String(result.po_description ?? 'Line item')
    if (result.status === 'not_found_on_invoice') {
      return {
        checkLabel: poDesc,
        details: 'Not matched to an invoice line item',
        tone: 'warning',
        outcomeLabel: 'Not found',
      }
    }

    const matches = (result.matches ?? {}) as Record<string, { po?: number; invoice?: number; match?: boolean }>
    const qty = matches.quantity
    const price = matches.unit_price
    const allMatched = [qty?.match, price?.match].every((m) => m !== false)
    const summaryParts: string[] = []
    if (qty) summaryParts.push(`Qty: PO ${qty.po ?? '—'} vs Inv ${qty.invoice ?? '—'}`)
    if (price) summaryParts.push(`Unit price: PO ${price.po ?? '—'} vs Inv ${price.invoice ?? '—'}`)

    return {
      checkLabel: poDesc,
      details: summaryParts.join(' · ') || 'Matched',
      tone: allMatched ? 'success' : 'danger',
      outcomeLabel: allMatched ? 'Matched' : 'Discrepancy',
    }
  }

  const label = field.replaceAll('_', ' ')
  const isMatch = typeof result.match === 'boolean' ? result.match : null
  const details =
    result.po_value !== undefined || result.invoice_value !== undefined
      ? `PO: ${String(result.po_value ?? '—')} · Invoice: ${String(result.invoice_value ?? '—')}`
      : String(result.reason ?? result.status ?? 'Checked')

  if (isMatch !== null) {
    return {
      checkLabel: label,
      details,
      tone: isMatch ? 'success' : 'danger',
      outcomeLabel: isMatch ? 'Matched' : 'Discrepancy',
    }
  }

  return {
    checkLabel: label,
    details,
    tone: 'neutral',
    outcomeLabel: String(result.status ?? 'Info').replaceAll('_', ' '),
  }
}
