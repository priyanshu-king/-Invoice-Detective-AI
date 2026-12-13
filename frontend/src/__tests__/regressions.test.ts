import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatCurrency,
  formatCurrencyBreakdown,
  formatDate,
  parseOptionalNumber,
  parseRequiredNumber,
} from '../lib/format'
import { formatPoComparisonRow } from '../lib/poComparison'
import { extractErrorDetail, formatNetworkError, normalizeApiBase } from '../lib/api'
import { FOUNDER_PROFILE, sanitizeEmail, sanitizeExternalUrl } from '../config/founderProfile'
import {
  isAboutRoute,
  isPublicLandingHash,
  parseAuthHashMode,
  parseHashParam,
  parseHashRoute,
  parseHashToken,
  parsePublicLegalRoute,
} from '../lib/routing'

describe('Numeric input clearing and parsing regressions', () => {
  it('allows clearing optional numeric fields to null without snapping to 0', () => {
    expect(parseOptionalNumber('')).toEqual({ value: null, valid: true })
    expect(parseOptionalNumber('   ')).toEqual({ value: null, valid: true })
    expect(parseOptionalNumber('25000.50')).toEqual({ value: 25000.5, valid: true })
    expect(parseOptionalNumber('0')).toEqual({ value: 0, valid: true })
    expect(parseOptionalNumber('abc')).toEqual({ value: null, valid: false })
  })

  it('validates required numbers while letting users clear the field', () => {
    expect(parseRequiredNumber('')).toEqual({ value: 0, valid: false })
    expect(parseRequiredNumber('18')).toEqual({ value: 18, valid: true })
    expect(parseRequiredNumber('0')).toEqual({ value: 0, valid: true })
    expect(parseRequiredNumber('NaN')).toEqual({ value: 0, valid: false })
  })
})

describe('Hash routing and public landing behavior', () => {
  it('recognizes public landing hashes and auth hashes', () => {
    expect(isPublicLandingHash('')).toBe(true)
    expect(isPublicLandingHash('#landing')).toBe(true)
    expect(isPublicLandingHash('#pricing')).toBe(true)
    expect(isPublicLandingHash('#overview')).toBe(false)
    expect(isPublicLandingHash('#login')).toBe(false)

    expect(parseAuthHashMode('#login')).toBe('login')
    expect(parseAuthHashMode('#register')).toBe('register')
    expect(parseAuthHashMode('#forgot-password')).toBe('forgot-password')
    expect(parseAuthHashMode('#reset-password?token=abc')).toBe('reset-password')
    expect(parseAuthHashMode('#verify-email?token=xyz')).toBe('verify-email')
    expect(parseAuthHashMode('#overview')).toBeNull()

    expect(parseHashToken('#reset-password?token=abc')).toBe('abc')
    expect(parseHashToken('#verify-email?token=xyz')).toBe('xyz')
    expect(parseHashToken('#login')).toBe('')

    expect(parsePublicLegalRoute('#terms')).toBe('terms')
    expect(parsePublicLegalRoute('#privacy-policy')).toBe('privacy-policy')
    expect(parsePublicLegalRoute('#refund-policy')).toBe('refund-policy')
    expect(parsePublicLegalRoute('#contact-us')).toBe('contact-us')
    expect(parsePublicLegalRoute('#contact-us?type=pricing_enquiry')).toBe('contact-us')
    expect(parseHashParam('#contact-us?type=demo_request', 'type')).toBe('demo_request')
    expect(parsePublicLegalRoute('#about')).toBeNull()
  })

  it('recognizes #about and /about direct URLs without hijacking other routes', () => {
    expect(isAboutRoute('#about', '/')).toBe(true)
    expect(isAboutRoute('#ABOUT', '/')).toBe(true)
    expect(isAboutRoute('', '/about')).toBe(true)
    expect(isAboutRoute('', '/about/')).toBe(true)
    expect(isAboutRoute('#landing', '/')).toBe(false)
    expect(isAboutRoute('#overview', '/')).toBe(false)
  })

  it('preserves all 15 workspace routes and defaults unknown hashes to overview', () => {
    const routes = [
      'overview',
      'upload',
      'invoices',
      'review',
      'duplicates',
      'purchase-orders',
      'vendor-intelligence',
      'reports',
      'billing',
      'privacy',
      'settings',
      'admin',
      'about',
      'help',
      'contact',
    ]
    for (const route of routes) {
      expect(parseHashRoute(`#${route}`)).toBe(route)
    }
    expect(parseHashRoute('#unknown-route')).toBe('overview')
  })
})

describe('Purchase order comparison formatting regressions', () => {
  it('formats line-item comparisons without raw JSON and avoids "approved" badge text', () => {
    const row = formatPoComparisonRow({
      field: 'line_item_1',
      po_description: 'Cloud Audit Retainer',
      matches: {
        quantity: { po: 2, invoice: 2, match: true },
        unit_price: { po: 10000, invoice: 10000, match: true },
      },
    })
    expect(row.checkLabel).toBe('Cloud Audit Retainer')
    expect(row.details).toBe('Qty: PO 2 vs Inv 2 · Unit price: PO 10000 vs Inv 10000')
    expect(row.outcomeLabel).toBe('Matched')
    expect(row.tone).toBe('success')

    const mismatch = formatPoComparisonRow({
      field: 'total',
      po_value: 29500,
      invoice_value: 31000,
      match: false,
    })
    expect(mismatch.outcomeLabel).toBe('Discrepancy')
    expect(mismatch.tone).toBe('danger')

    const missing = formatPoComparisonRow({
      field: 'line_item_2',
      po_description: 'Compliance Check',
      status: 'not_found_on_invoice',
    })
    expect(missing.outcomeLabel).toBe('Not found')
    expect(missing.tone).toBe('warning')
  })
})

describe('Founder profile & contact sanitization', () => {
  it('accepts safe http/https URLs and rejects unsafe or invalid values', () => {
    expect(sanitizeExternalUrl('https://github.com/example')).toBe('https://github.com/example')
    expect(sanitizeExternalUrl('http://example.com')).toBe('http://example.com/')
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBe('')
    expect(sanitizeExternalUrl('not-a-url')).toBe('')
    expect(sanitizeExternalUrl('')).toBe('')

    expect(sanitizeEmail('founder@example.com')).toBe('founder@example.com')
    expect(sanitizeEmail('invalid-email')).toBe('')
    expect(sanitizeEmail('')).toBe('')
  })

  it('keeps default contact fields blank instead of inventing placeholder links', () => {
    expect(FOUNDER_PROFILE.roleBadge).toContain('Computer Science & Engineering')
    expect(FOUNDER_PROFILE.whyBuilt.length).toBe(4)
    expect(FOUNDER_PROFILE.contact).toEqual({
      email: '',
      github: '',
      linkedin: '',
      x: '',
      website: '',
    })
  })
})

describe('Formatting helpers', () => {
  it('formats dates, bytes, and currency safely', () => {
    expect(formatDate('2026-11-10T10:00:00Z', 'DD/MM/YYYY')).toBe('10/11/2026')
    expect(formatDate('2026-11-10', 'MM/DD/YYYY')).toBe('11/10/2026')
    expect(formatDate('2026-11-10', 'YYYY-MM-DD')).toBe('2026-11-10')
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(2048)).toBe('2.00 KB')
    expect(formatCurrencyBreakdown([])).toBe('No totals yet')
    expect(formatCurrency(1500, 'INVALID')).toContain('1,500')
  })
})

describe('API base normalization and error formatting', () => {
  it('normalizes VITE_API_BASE_URL with or without trailing /api', () => {
    expect(normalizeApiBase('')).toBe('http://127.0.0.1:8000/api')
    expect(normalizeApiBase('https://invoice-detective-ai.onrender.com')).toBe(
      'https://invoice-detective-ai.onrender.com/api',
    )
    expect(normalizeApiBase('https://invoice-detective-ai.onrender.com/api/')).toBe(
      'https://invoice-detective-ai.onrender.com/api',
    )
  })

  it('formats FastAPI string and 422 validation array error details without [object Object]', () => {
    expect(extractErrorDetail({ detail: 'An account with this email already exists.' }, 'Fallback')).toBe(
      'An account with this email already exists.',
    )
    expect(
      extractErrorDetail(
        {
          detail: [
            { loc: ['body', 'password'], msg: 'String should have at least 12 characters' },
          ],
        },
        'Fallback',
      ),
    ).toBe('password: String should have at least 12 characters')
  })

  it('turns raw TypeError Failed to fetch into an actionable connectivity error message', () => {
    const err = formatNetworkError(new TypeError('Failed to fetch'))
    expect(err.message).not.toBe('Failed to fetch')
    expect(err.message).toContain('Unable to reach the Invoice Detective API server')
  })
})
