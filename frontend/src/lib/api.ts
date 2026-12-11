export const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api').replace(/\/+$/, '')
export const AUTH_TOKEN_KEY = 'invoice-detective-session-token'
export const REVIEW_STATUSES = ['needs_review', 'reviewed', 'resolved'] as const
export const INVOICE_REVIEW_STATUSES = [...REVIEW_STATUSES, 'approved', 'rejected'] as const

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  if (response.status === 401 && token) {
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    window.dispatchEvent(new Event('invoice-detective-unauthorized'))
  }
  const contentType = response.headers.get('content-type') ?? ''
  const body: unknown = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    const detail = typeof body === 'object' && body !== null && 'detail' in body
      ? String((body as { detail: unknown }).detail)
      : String(body || response.statusText)
    throw new Error(`Request failed (${response.status}): ${detail}`)
  }

  return body as T
}

export async function requestFile(path: string): Promise<Blob> {
  const headers = new Headers()
  const token = sessionStorage.getItem(AUTH_TOKEN_KEY)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE}${path}`, { headers })
  if (response.status === 401 && token) {
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    window.dispatchEvent(new Event('invoice-detective-unauthorized'))
  }
  if (!response.ok) {
    let detail = response.statusText
    try {
      const body: unknown = await response.json()
      if (typeof body === 'object' && body !== null && 'detail' in body) {
        detail = String((body as { detail: unknown }).detail)
      }
    } catch {
      detail = response.statusText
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
