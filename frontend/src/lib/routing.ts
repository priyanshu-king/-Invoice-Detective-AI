import { APP_ROUTES, type AppRoute } from '../types/api'

const LANDING_HASHES = new Set([
  '',
  'landing',
  'top',
  'features',
  'workflow',
  'security',
  'pricing',
  'faq',
])

export type PublicLegalRoute = 'terms' | 'privacy-policy' | 'refund-policy' | 'contact-us'
export type AuthHashMode = 'login' | 'register' | 'forgot-password' | 'reset-password' | 'verify-email'

const PUBLIC_LEGAL_ROUTES = new Set<PublicLegalRoute>([
  'terms',
  'privacy-policy',
  'refund-policy',
  'contact-us',
])

function stripHashBase(hash: string): string {
  return hash.replace(/^#/, '').split('?')[0].trim().toLowerCase()
}

export function isAboutRoute(hash: string, pathname = ''): boolean {
  const cleanHash = stripHashBase(hash)
  const cleanPath = pathname.replace(/\/+$/, '').toLowerCase()
  return cleanHash === 'about' || cleanPath === '/about'
}

export function parsePublicLegalRoute(hash: string, pathname = ''): PublicLegalRoute | null {
  const cleanHash = stripHashBase(hash) as PublicLegalRoute
  if (PUBLIC_LEGAL_ROUTES.has(cleanHash)) return cleanHash
  const cleanPath = pathname.replace(/^\/+|\/+$/g, '').toLowerCase() as PublicLegalRoute
  if (PUBLIC_LEGAL_ROUTES.has(cleanPath)) return cleanPath
  return null
}

export function isPublicLandingHash(hash: string): boolean {
  const clean = stripHashBase(hash)
  return LANDING_HASHES.has(clean)
}

export function parseAuthHashMode(hash: string): AuthHashMode | null {
  const clean = stripHashBase(hash)
  if (
    clean === 'login' ||
    clean === 'register' ||
    clean === 'forgot-password' ||
    clean === 'reset-password' ||
    clean === 'verify-email'
  ) {
    return clean
  }
  return null
}

export function parseHashParam(hash: string, key: string): string {
  const queryIndex = hash.indexOf('?')
  if (queryIndex === -1) return ''
  const params = new URLSearchParams(hash.slice(queryIndex + 1))
  return params.get(key)?.trim() || ''
}

export function parseHashToken(hash: string): string {
  return parseHashParam(hash, 'token')
}

export function parseHashRoute(hash: string): AppRoute {
  const clean = stripHashBase(hash) as AppRoute
  return APP_ROUTES.includes(clean) ? clean : 'overview'
}
