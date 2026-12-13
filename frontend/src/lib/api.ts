export function normalizeApiBase(raw?: string): string {
  const cleaned = (raw ?? '').trim().replace(/^['"]|['"]$/g, '').replace(/\/+$/, '')
  if (!cleaned) {
    return import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : '/api'
  }
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`
}

export const API_BASE = normalizeApiBase(import.meta.env.VITE_API_BASE_URL)
export const AUTH_TOKEN_KEY = 'invoice-detective-session-token'
export const REVIEW_STATUSES = ['needs_review', 'reviewed', 'resolved'] as const
export const INVOICE_REVIEW_STATUSES = [...REVIEW_STATUSES, 'approved', 'rejected'] as const

export function extractErrorDetail(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string' && detail.trim()) {
      return detail.trim()
    }
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => {
          if (typeof item === 'string') return item.trim()
          if (typeof item === 'object' && item !== null) {
            const record = item as { loc?: unknown; msg?: unknown }
            const msg = typeof record.msg === 'string' ? record.msg.trim() : ''
            const loc = Array.isArray(record.loc)
              ? record.loc.filter((part) => part !== 'body').map(String).join('.')
              : ''
            if (msg && loc) return `${loc}: ${msg}`
            if (msg) return msg
          }
          return ''
        })
        .filter(Boolean)
      if (messages.length > 0) {
        return messages.join('; ')
      }
    }
    if (detail != null) {
      return String(detail)
    }
  }
  if (typeof body === 'string' && body.trim()) {
    return body.trim().slice(0, 300)
  }
  return fallback
}

export function formatNetworkError(err: unknown): Error {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new Error('You appear to be offline. Check your internet connection and try again.')
  }
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new Error('The request timed out before the server responded. Please try again.')
  }
  return new Error(
    'Unable to reach the Invoice Detective API server. The server may be waking up or rejecting cross-origin requests — please wait a few seconds and try again.',
  )
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  } catch (err) {
    throw formatNetworkError(err)
  }
  if (response.status === 401 && token) {
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    window.dispatchEvent(new Event('invoice-detective-unauthorized'))
  }
  const contentType = response.headers.get('content-type') ?? ''
  const body: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    const detail = extractErrorDetail(body, response.statusText || 'Unexpected server error')
    throw new Error(`Request failed (${response.status}): ${detail}`)
  }

  return body as T
}

export async function requestFile(path: string): Promise<Blob> {
  const headers = new Headers()
  const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { headers })
  } catch (err) {
    throw formatNetworkError(err)
  }
  if (response.status === 401 && token) {
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    window.dispatchEvent(new Event('invoice-detective-unauthorized'))
  }
  if (!response.ok) {
    let detail = response.statusText || 'Unable to download file'
    try {
      const contentType = response.headers.get('content-type') ?? ''
      const body: unknown = contentType.includes('application/json')
        ? await response.json()
        : await response.text()
      detail = extractErrorDetail(body, detail)
    } catch {
      detail = response.statusText || 'Unable to download file'
    }
    throw new Error(`Request failed (${response.status}): ${detail}`)
  }
  return response.blob()
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
