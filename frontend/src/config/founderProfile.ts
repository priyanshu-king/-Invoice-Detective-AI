export type FounderContactLinks = {
  email: string
  github: string
  linkedin: string
  x: string
  website: string
}

export type FounderProfileConfig = {
  displayName: string
  roleBadge: string
  headline: string
  focusAreas: string[]
  aboutParagraphs: string[]
  vision: {
    statement: string
    principles: { title: string; description: string }[]
  }
  whyBuilt: {
    title: string
    description: string
  }[]
  mission: string
  contact: FounderContactLinks
}

function readEnvString(key: string): string {
  const env = (import.meta as { env?: Record<string, unknown> }).env
  const raw = env?.[key]
  return typeof raw === 'string' ? raw.trim() : ''
}

export function sanitizeExternalUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString()
    }
  } catch {
    return ''
  }
  return ''
}

export function sanitizeEmail(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : ''
}

/**
 * Editable founder profile & contact configuration.
 * Update displayName, copy, or set VITE_CONTACT_EMAIL / VITE_SOCIAL_* in frontend/.env
 * to publish live contact links without modifying UI components.
 */
export const FOUNDER_PROFILE: FounderProfileConfig = {
  displayName: '',
  roleBadge: 'Computer Science & Engineering Student',
  headline: 'Building practical software where AI, automation, and financial clarity meet.',
  focusAreas: [
    'Software Development',
    'Artificial Intelligence',
    'Workflow Automation',
    'Financial Document Systems',
  ],
  aboutParagraphs: [
    'I am a Computer Science & Engineering student and technology enthusiast focused on software development, applied AI, and building reliable automation tools.',
    'Rather than building abstract demos, I enjoy tackling everyday operational bottlenecks where clean engineering makes real business workflows faster, calmer, and easier to verify.',
    'I started building Invoice Detective after seeing how much manual effort goes into checking vendor bills, catching duplicate entries, and reconciling line items by hand—turning a fragile spreadsheet routine into a structured, transparent audit workspace.',
  ],
  vision: {
    statement:
      'My goal is to build practical technology products that simplify complex business operations without hiding how decisions are made.',
    principles: [
      {
        title: 'Practical Utility',
        description:
          'Software should solve concrete operational pain points cleanly before adding unnecessary complexity.',
      },
      {
        title: 'Deterministic Clarity',
        description:
          'Financial workflows deserve exact arithmetic, clear evidence, and traceable rules alongside intelligent extraction.',
      },
      {
        title: 'Human-Centered Control',
        description:
          'Automation should surface anomalies and accelerate review while keeping final approval firmly in human hands.',
      },
    ],
  },
  whyBuilt: [
    {
      title: 'Manual Invoice Auditing',
      description:
        'Reviewing PDFs and scanned bills line by line is slow and error-prone, making subtle tax or subtotal discrepancies easy to miss under deadline pressure.',
    },
    {
      title: 'Duplicate Invoices',
      description:
        'Re-uploaded documents and matching invoice numbers across email threads and folders create real risk of double payments when there is no automated guard.',
    },
    {
      title: 'Purchase Order Mismatches',
      description:
        'Cross-checking billed quantities, unit prices, and currencies against approved purchase orders manually wastes hours and hides vendor pricing drift.',
    },
    {
      title: 'Financial Document Management',
      description:
        'Keeping source files, extracted line items, audit findings, and approval notes in separate tools fragments accountability and slows down reporting.',
    },
  ],
  mission:
    'Make invoice auditing smarter, more efficient, and more transparent—combining local document extraction, deterministic verification, and clear human sign-off in one focused platform.',
  contact: {
    email: sanitizeEmail(readEnvString('VITE_CONTACT_EMAIL')),
    github: sanitizeExternalUrl(readEnvString('VITE_SOCIAL_GITHUB')),
    linkedin: sanitizeExternalUrl(readEnvString('VITE_SOCIAL_LINKEDIN')),
    x: sanitizeExternalUrl(readEnvString('VITE_SOCIAL_X')),
    website: sanitizeExternalUrl(readEnvString('VITE_SOCIAL_WEBSITE')),
  },
}
