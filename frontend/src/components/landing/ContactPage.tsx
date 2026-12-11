import React from 'react'
import { ArrowLeft, CheckCircle2, Mail, Send, ShieldCheck } from 'lucide-react'
import { request } from '../../lib/api'
import { LandingNavbar } from './LandingNavbar'
import type { PublicLegalRoute } from '../../lib/routing'

export type PublicEnquiryType = 'contact' | 'demo_request' | 'support' | 'pricing_enquiry'

const ENQUIRY_TYPES: { id: PublicEnquiryType; label: string; defaultSubject: string }[] = [
  { id: 'contact', label: 'Contact', defaultSubject: '' },
  { id: 'demo_request', label: 'Demo Request', defaultSubject: 'Live Product Demo Request' },
  { id: 'support', label: 'Support', defaultSubject: '' },
  { id: 'pricing_enquiry', label: 'Pricing Enquiry', defaultSubject: 'Team & Volume Pricing Enquiry' },
]

function normalizeEnquiryType(raw?: string): PublicEnquiryType {
  if (raw === 'demo_request' || raw === 'support' || raw === 'pricing_enquiry' || raw === 'contact') {
    return raw
  }
  if (raw === 'sales') return 'pricing_enquiry'
  return 'contact'
}

type ContactPageProps = {
  initialType?: string
  isAuthenticated: boolean
  onBackToLanding: (sectionId?: string) => void
  onOpenAuth: (mode: 'login' | 'register') => void
  onOpenWorkspace: () => void
  onNavigateAbout: () => void
  onNavigatePublic: (route: PublicLegalRoute, query?: string) => void
}

export function ContactPage({
  initialType,
  isAuthenticated,
  onBackToLanding,
  onOpenAuth,
  onOpenWorkspace,
  onNavigateAbout,
  onNavigatePublic,
}: ContactPageProps) {
  const [name, setName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [company, setCompany] = React.useState('')
  const [category, setCategory] = React.useState<PublicEnquiryType>(() => normalizeEnquiryType(initialType))
  const [planInterest, setPlanInterest] = React.useState('finance_team')
  const [monthlyVolume, setMonthlyVolume] = React.useState('50-250')
  const [subject, setSubject] = React.useState('')
  const [message, setMessage] = React.useState('')
  const [website, setWebsite] = React.useState('')
  const formStartedAtRef = React.useRef<number>(Date.now())
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState('')
  const [successInfo, setSuccessInfo] = React.useState<{
    id: number
    typeLabel: string
    emailsDelivered: boolean
  } | null>(null)

  React.useEffect(() => {
    const normalized = normalizeEnquiryType(initialType)
    setCategory(normalized)
    formStartedAtRef.current = Date.now()
  }, [initialType])

  function selectEnquiryType(next: PublicEnquiryType) {
    setCategory(next)
    setSuccessInfo(null)
    setError('')
    const preset = ENQUIRY_TYPES.find((item) => item.id === next)
    if (preset?.defaultSubject && !subject.trim()) {
      setSubject(preset.defaultSubject)
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSuccessInfo(null)

    if (name.trim().length < 2) {
      setError('Please enter your name (at least 2 characters).')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim())) {
      setError('Please enter a valid work or personal email address.')
      return
    }
    if (subject.trim().length < 3 || message.trim().length < 10) {
      setError('Please provide a subject (min 3 chars) and message (min 10 chars).')
      return
    }

    const showPlanFields = category === 'demo_request' || category === 'pricing_enquiry'
    setSubmitting(true)
    try {
      const response = await request<{
        id: number
        status: string
        message: string
        email_delivery?: { customer_status?: string; admin_status?: string }
      }>('/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          company: company.trim() || null,
          category,
          subject: subject.trim(),
          message: message.trim(),
          plan_interest: showPlanFields ? planInterest : null,
          monthly_invoice_volume: showPlanFields ? monthlyVolume : null,
          website,
          form_started_at: formStartedAtRef.current,
        }),
      })
      const typeLabel = ENQUIRY_TYPES.find((item) => item.id === category)?.label ?? 'Enquiry'
      const emailsDelivered =
        response.email_delivery?.customer_status === 'sent' &&
        response.email_delivery?.admin_status === 'sent'
      setSuccessInfo({ id: response.id, typeLabel, emailsDelivered })
      setSubject('')
      setMessage('')
      formStartedAtRef.current = Date.now()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send your enquiry right now.')
    } finally {
      setSubmitting(false)
    }
  }

  const showPlanFields = category === 'demo_request' || category === 'pricing_enquiry'

  return (
    <div className="landing-root" id="contact-top">
      <div className="landing-grid-bg" aria-hidden="true" />
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        activePage="contact"
        onOpenAuth={onOpenAuth}
        onOpenWorkspace={onOpenWorkspace}
        onScrollToSection={(sectionId) => onBackToLanding(sectionId)}
        onNavigateHome={() => onBackToLanding()}
        onNavigateAbout={onNavigateAbout}
        onNavigatePublic={onNavigatePublic}
      />

      <main className="landing-section" style={{ paddingTop: '48px', paddingBottom: '72px' }}>
        <div style={{ maxWidth: '920px', margin: '0 auto', display: 'grid', gap: '20px' }}>
          <a
            className="about-back-link"
            href="#landing"
            onClick={(e) => {
              e.preventDefault()
              onBackToLanding()
            }}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            Back to main landing page
          </a>

          <div className="landing-cards-2" style={{ alignItems: 'start' }}>
            <section className="landing-card" style={{ padding: '28px', display: 'grid', gap: '14px' }}>
              <span className="landing-pill" style={{ width: 'fit-content' }}>CONTACT · DEMO · SUPPORT · PRICING</span>
              <h1 style={{ margin: 0, fontSize: 'clamp(1.6rem, 3vw, 2.15rem)' }}>Get in touch with Invoice Detective</h1>
              <p className="muted" style={{ margin: 0 }}>
                Submit a general Contact enquiry, request a tailored Demo, raise a Support ticket, or ask about INR Pricing tiers. Every submission receives an email confirmation and alerts our team immediately.
              </p>

              <div
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  background: 'rgba(15, 23, 42, 0.5)',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                <strong style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Mail size={16} aria-hidden="true" />
                  Confidentiality &amp; Email Notice
                </strong>
                <span className="muted" style={{ fontSize: '0.86rem' }}>
                  Never send invoice PDFs, financial documents, passwords, or OTPs via email. Signed-in teams upload documents inside the encrypted workspace.
                </span>
              </div>
            </section>

            <section className="landing-card" style={{ padding: '28px' }}>
              {successInfo ? (
                <div style={{ display: 'grid', gap: '12px' }} role="status">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#34d399' }}>
                    <CheckCircle2 size={20} aria-hidden="true" />
                    <strong>{successInfo.typeLabel} Received (#{successInfo.id})</strong>
                  </div>
                  <p className="muted" style={{ margin: 0 }}>
                    {successInfo.emailsDelivered
                      ? `Thank you for reaching out. Reference #${successInfo.id} has been saved, your confirmation email has been delivered, and our team has been notified.`
                      : `Thank you for reaching out. Reference #${successInfo.id} has been saved to our database. Automated email delivery is pending backend SMTP configuration.`}
                  </p>
                  <button type="button" className="landing-btn-ghost" onClick={() => setSuccessInfo(null)}>
                    Send Another Enquiry
                  </button>
                </div>
              ) : (
                <form style={{ display: 'grid', gap: '14px' }} onSubmit={handleSubmit} noValidate>
                  {error && (
                    <div className="alert alert-error" role="alert">
                      <span>{error}</span>
                    </div>
                  )}

                  <div>
                    <span className="field-label" style={{ display: 'block', marginBottom: '6px' }}>Form Type</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }} role="group" aria-label="Enquiry form type">
                      {ENQUIRY_TYPES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={category === item.id ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
                          aria-pressed={category === item.id}
                          onClick={() => selectEnquiryType(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Honeypot anti-bot field — kept off-screen and ignored by human visitors */}
                  <div style={{ position: 'absolute', left: '-9999px', opacity: 0 }} aria-hidden="true">
                    <label htmlFor="contact-website">Leave this blank</label>
                    <input
                      id="contact-website"
                      name="website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="contact-name">Full Name</label>
                    <input
                      id="contact-name"
                      className="input"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Rohan Sharma"
                      required
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="contact-email">Email Address</label>
                    <input
                      id="contact-email"
                      className="input"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="rohan@company.in"
                      required
                    />
                  </div>

                  <div style={{ display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                    <div className="field">
                      <label className="field-label" htmlFor="contact-company">Company / Organization (optional)</label>
                      <input
                        id="contact-company"
                        className="input"
                        type="text"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="Acme Traders"
                      />
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="contact-category">Enquiry Category</label>
                      <select
                        id="contact-category"
                        className="select"
                        value={category}
                        onChange={(e) => selectEnquiryType(e.target.value as PublicEnquiryType)}
                      >
                        <option value="contact">Contact Form</option>
                        <option value="demo_request">Demo Request</option>
                        <option value="support">Support Request</option>
                        <option value="pricing_enquiry">Pricing Enquiry</option>
                      </select>
                    </div>
                  </div>

                  {showPlanFields && (
                    <div style={{ display: 'grid', gap: '12px', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                      <div className="field">
                        <label className="field-label" htmlFor="contact-plan">Plan Interest</label>
                        <select
                          id="contact-plan"
                          className="select"
                          value={planInterest}
                          onChange={(e) => setPlanInterest(e.target.value)}
                        >
                          <option value="free">Free (₹0 / 25 invoices)</option>
                          <option value="starter">Starter (₹999/mo)</option>
                          <option value="finance_team">Finance Team (₹2,999/mo)</option>
                          <option value="business">Business (₹7,999/mo)</option>
                        </select>
                      </div>

                      <div className="field">
                        <label className="field-label" htmlFor="contact-volume">Monthly Invoices</label>
                        <select
                          id="contact-volume"
                          className="select"
                          value={monthlyVolume}
                          onChange={(e) => setMonthlyVolume(e.target.value)}
                        >
                          <option value="1-50">1 – 50 invoices / month</option>
                          <option value="50-250">50 – 250 invoices / month</option>
                          <option value="250-1500">250 – 1,500 invoices / month</option>
                          <option value="1500+">1,500+ invoices / month</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="field">
                    <label className="field-label" htmlFor="contact-subject">Subject</label>
                    <input
                      id="contact-subject"
                      className="input"
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Question about Finance Team plan"
                      required
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="contact-message">Message</label>
                    <textarea
                      id="contact-message"
                      className="textarea"
                      rows={4}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Tell us about your monthly invoice volume, demo goals, or support question..."
                      required
                    />
                  </div>

                  <button type="submit" className="landing-btn-glow" disabled={submitting} style={{ width: '100%' }}>
                    <Send size={15} aria-hidden="true" />
                    {submitting ? 'Sending...' : 'Submit Enquiry'}
                  </button>
                </form>
              )}
            </section>
          </div>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-bottom">
          <span>
            <ShieldCheck size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} aria-hidden="true" />
            © {new Date().getFullYear()} Invoice Detective · Individual / Sole Proprietor
          </span>
          <span style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <a href="#terms" onClick={(e) => { e.preventDefault(); onNavigatePublic('terms') }}>Terms</a>
            <a href="#privacy-policy" onClick={(e) => { e.preventDefault(); onNavigatePublic('privacy-policy') }}>Privacy</a>
            <a href="#refund-policy" onClick={(e) => { e.preventDefault(); onNavigatePublic('refund-policy') }}>Refunds</a>
          </span>
        </div>
      </footer>
    </div>
  )
}
