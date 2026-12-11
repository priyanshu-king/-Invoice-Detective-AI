import type { CurrencyValue } from '../types/api'

export function formatCurrency(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString()}`
  }
}

export function formatINR(amount: number): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `₹${amount.toLocaleString('en-IN')}`
  }
}

export function formatCurrencyBreakdown(values: CurrencyValue[] | undefined): string {
  if (!values?.length) return 'No totals yet'
  return values.map(({ currency, amount }) => formatCurrency(amount, currency)).join(' · ')
}

export function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  return new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' })
    .format(new Date(year, monthNumber - 1, 1))
}

export function formatDate(value: string, format: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) return value
  const [, year, month, day] = match
  if (format === 'DD/MM/YYYY') return `${day}/${month}/${year}`
  if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`
  return `${year}-${month}-${day}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const value = bytes / 1024 ** exponent
  return `${value.toFixed(exponent === 0 ? 0 : 2)} ${units[exponent]}`
}

export function formatStatusLabel(status: string): string {
  return status.replaceAll('_', ' ')
}

export function parseOptionalNumber(raw: string): { value: number | null; valid: boolean } {
  const trimmed = raw.trim()
  if (trimmed === '') return { value: null, valid: true }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return { value: null, valid: false }
  return { value: parsed, valid: true }
}

export function parseRequiredNumber(raw: string): { value: number; valid: boolean } {
  const trimmed = raw.trim()
  if (trimmed === '') return { value: 0, valid: false }
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return { value: 0, valid: false }
  return { value: parsed, valid: true }
}
