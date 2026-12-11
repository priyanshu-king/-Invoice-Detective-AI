import { formatStatusLabel } from '../../lib/format'

type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'

const TONE_BY_STATUS: Record<string, BadgeTone> = {
  approved: 'success',
  resolved: 'success',
  fulfilled: 'success',
  completed: 'success',
  low: 'success',
  reviewed: 'info',
  open: 'info',
  processing: 'info',
  medium: 'warning',
  needs_review: 'warning',
  rejected: 'danger',
  failed: 'danger',
  cancelled: 'danger',
  high: 'danger',
  critical: 'danger',
}

export function StatusBadge({ value, tone, label }: { value: string; tone?: BadgeTone; label?: string }) {
  const normalized = value.toLowerCase()
  const resolvedTone = tone ?? TONE_BY_STATUS[normalized] ?? 'neutral'
  return <span className={`badge badge-${resolvedTone}`}>{label ?? formatStatusLabel(value)}</span>
}
