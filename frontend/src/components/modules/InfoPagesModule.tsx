import React from 'react'
import { CheckCircle2, Send } from 'lucide-react'
import { request } from '../../lib/api'
import type { AppRoute, ContactEnquiry } from '../../types/api'

export function AboutModule() {
  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="about-heading">
        <p className="eyebrow">ABOUT THE PRODUCT</p>
        <h2 id="about-heading" style={{ marginTop: 0 }}>Invoice Detective</h2>
        <p style={{ fontWeight: 600 }}>Intelligent Invoice Audit Platform</p>
        <p className="muted">
          Review uploaded invoices with extracted details, arithmetic checks, duplicate signals, purchase order comparisons, and explainable audit findings inside an isolated workspace with human verification in full control.
        </p>
      </section>
    </div>
  )
}

export function HelpModule({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="help-heading">
        <p className="eyebrow">HELP &amp; WORKFLOW</p>
        <h2 id="help-heading" style={{ marginTop: 0 }}>Using the workspace</h2>
        <ol style={{ display: 'grid', gap: '12px', paddingLeft: '20px', margin: '14px 0 0' }}>
          <li>
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => onNavigate('upload')}>
              Upload an invoice
            </button>{' '}
            and review accepted formats and size limits in{' '}
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => onNavigate('privacy')}>
              Data &amp; Privacy
            </button>.
          </li>
          <li>
            Inspect extracted fields, source documents, and arithmetic/duplicate evidence in the{' '}
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => onNavigate('review')}>
              Review Queue
            </button>{' '}
            or{' '}
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => onNavigate('invoices')}>
              Invoice History
            </button>.
          </li>
          <li>
            Compare vendor invoices against saved{' '}
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => onNavigate('purchase-orders')}>
              Purchase Orders
            </button>{' '}
            and export filtered summaries in{' '}
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => onNavigate('reports')}>
              Reports &amp; Exports
            </button>.
          </li>
        </ol>
      </section>
    </div>
  )
}

export function ContactModule() {
  const [name, setName] = React.useState('')
  const [category, setCategory] = React.useState<'support' | 'pricing_enquiry' | 'demo_request' | 'contact'>('support')
  const [subject, setSubject] = React.useState('')
  const [message, setMessage] = React.useState('')
  const [website, setWebsite] = React.useState('')
  const [tickets, setTickets] = React.useState<ContactEnquiry[]>([])
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState('')
  const [successInfo, setSuccessInfo] = React.useState<{ id: number; emailsDelivered: boolean } | null>(null)
  const formStartedAtRef = React.useRef<number>(Date.now())

  const loadTickets = React.useCallback(async () => {
    try {
      const res = await request<ContactEnquiry[]>('/support')
      setTickets(Array.isArray(res) ? res : [])
    } catch {
      // Ignore initial load error if unauthenticated
    }
  }, [])

  React.useEffect(() => {
    void loadTickets()
  }, [loadTickets])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setSuccessInfo(null)
    if (subject.trim().length < 3 || message.trim().length < 10) {
      setError('Please enter a subject and message (at least 10 characters).')
      return
    }
    setSubmitting(true)
    try {
      const res = await request<{
        id: number
        email_delivery?: { customer_status?: string; admin_status?: string }
      }>('/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || 'Workspace User',
          email: 'workspace-member@invoicedetective.local',
          category,
          subject: subject.trim(),
          message: message.trim(),
          website,
          form_started_at: formStartedAtRef.current,
        }),
      })
      const emailsDelivered =
        res.email_delivery?.customer_status === 'sent' &&
        res.email_delivery?.admin_status === 'sent'
      setSuccessInfo({ id: res.id, emailsDelivered })
      setSubject('')
      setMessage('')
      formStartedAtRef.current = Date.now()
      await loadTickets()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create support request.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="contact-heading">
        <p className="eyebrow">WORKSPACE SUPPORT</p>
        <h2 id="contact-heading" style={{ marginTop: 0 }}>Support Requests &amp; Enquiries</h2>
        <p className="muted">
          Submit billing, technical, or audit workflow support requests for your workspace. Email confirmations are sent to your signed-in account email.
        </p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '14px' }}>
            <span>{error}</span>
          </div>
        )}
        {successInfo && (
          <div className="alert alert-success" role="status" style={{ marginBottom: '14px' }}>
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>
              {successInfo.emailsDelivered
                ? `Support request #${successInfo.id} recorded and email notifications delivered.`
                : `Support request #${successInfo.id} recorded (email notification pending SMTP configuration).`}
            </span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: '12px', maxWidth: '640px' }}>
          <div style={{ position: 'absolute', left: '-9999px', opacity: 0 }} aria-hidden="true">
            <label htmlFor="support-website">Leave this blank</label>
            <input
              id="support-website"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.currentTarget.value)}
            />
          </div>
          <label className="field">
            <span className="field-label">Your Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="Workspace Owner" />
          </label>
          <label className="field">
            <span className="field-label">Topic</span>
            <select
              className="select"
              value={category}
              onChange={(e) => setCategory(e.currentTarget.value as 'support' | 'pricing_enquiry' | 'demo_request' | 'contact')}
            >
              <option value="support">Technical Support</option>
              <option value="pricing_enquiry">Pricing &amp; Billing Enquiry</option>
              <option value="demo_request">Demo Request</option>
              <option value="contact">General Contact</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Subject</span>
            <input className="input" required value={subject} onChange={(e) => setSubject(e.currentTarget.value)} placeholder="Need help matching a multi-tax PO" />
          </label>
          <label className="field">
            <span className="field-label">Details</span>
            <textarea className="textarea" rows={4} required value={message} onChange={(e) => setMessage(e.currentTarget.value)} placeholder="Describe what happened..." />
          </label>
          <button type="submit" className="btn btn-primary" style={{ width: 'fit-content' }} disabled={submitting}>
            <Send size={15} aria-hidden="true" />
            {submitting ? 'Submitting…' : 'Submit Support Request'}
          </button>
        </form>
      </section>

      <section className="surface-card" aria-labelledby="tickets-heading">
        <h3 id="tickets-heading" style={{ marginTop: 0 }}>Recent Workspace Support Requests</h3>
        {!tickets.length ? (
          <p className="muted" style={{ margin: 0 }}>No support tickets submitted for this workspace yet.</p>
        ) : (
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Topic</th>
                  <th>Subject</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((t) => (
                  <tr key={t.id}>
                    <td className="mono">#{t.id}</td>
                    <td>{t.category}</td>
                    <td>{t.subject}</td>
                    <td><span className="badge badge-neutral">{t.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
