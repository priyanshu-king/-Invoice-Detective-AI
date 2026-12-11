import { ArrowLeft, FileText, Lock, RefreshCw, ShieldCheck } from 'lucide-react'
import { LandingNavbar } from './LandingNavbar'
import type { PublicLegalRoute } from '../../lib/routing'

type LegalPageProps = {
  route: Exclude<PublicLegalRoute, 'contact-us'>
  isAuthenticated: boolean
  onBackToLanding: (sectionId?: string) => void
  onOpenAuth: (mode: 'login' | 'register') => void
  onOpenWorkspace: () => void
  onNavigateAbout: () => void
  onNavigatePublic: (route: PublicLegalRoute) => void
}

export function LegalPages({
  route,
  isAuthenticated,
  onBackToLanding,
  onOpenAuth,
  onOpenWorkspace,
  onNavigateAbout,
  onNavigatePublic,
}: LegalPageProps) {
  const effectiveDate = 'April 2026'

  return (
    <div className="landing-root" id="legal-top">
      <div className="landing-grid-bg" aria-hidden="true" />
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        activePage="legal"
        onOpenAuth={onOpenAuth}
        onOpenWorkspace={onOpenWorkspace}
        onScrollToSection={(sectionId) => onBackToLanding(sectionId)}
        onNavigateHome={() => onBackToLanding()}
        onNavigateAbout={onNavigateAbout}
        onNavigatePublic={onNavigatePublic}
      />

      <main className="landing-section" style={{ paddingTop: '48px', paddingBottom: '72px' }}>
        <div style={{ maxWidth: '880px', margin: '0 auto', display: 'grid', gap: '20px' }}>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }} role="tablist" aria-label="Legal policy pages">
            <button
              type="button"
              className={route === 'terms' ? 'landing-btn-glow' : 'landing-btn-ghost'}
              onClick={() => onNavigatePublic('terms')}
            >
              <FileText size={15} aria-hidden="true" />
              Terms of Service
            </button>
            <button
              type="button"
              className={route === 'privacy-policy' ? 'landing-btn-glow' : 'landing-btn-ghost'}
              onClick={() => onNavigatePublic('privacy-policy')}
            >
              <Lock size={15} aria-hidden="true" />
              Privacy Policy
            </button>
            <button
              type="button"
              className={route === 'refund-policy' ? 'landing-btn-glow' : 'landing-btn-ghost'}
              onClick={() => onNavigatePublic('refund-policy')}
            >
              <RefreshCw size={15} aria-hidden="true" />
              Refund &amp; Cancellation Policy
            </button>
          </div>

          <article className="landing-card" style={{ padding: '32px', display: 'grid', gap: '18px' }}>
            {route === 'terms' && (
              <>
                <span className="landing-pill" style={{ width: 'fit-content' }}>TERMS OF SERVICE · EFFECTIVE {effectiveDate}</span>
                <h1 style={{ margin: 0, fontSize: 'clamp(1.6rem, 3vw, 2.2rem)' }}>Terms of Service</h1>
                <p className="muted" style={{ margin: 0 }}>
                  Invoice Detective is operated as an Individual / Sole Proprietor B2B software service for invoice extraction, arithmetic verification, duplicate checks, and purchase order reconciliation.
                </p>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>1. Account &amp; Workspace Responsibilities</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    You are responsible for safeguarding your workspace login credentials, verifying uploaded financial records prior to payment release, and ensuring only authorized team members receive reviewer or owner roles inside your workspace.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>2. Subscriptions &amp; Billing (INR)</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    Paid plans are priced in Indian Rupees (INR) on monthly or annual billing cycles and processed through Razorpay. Paid plan entitlements activate only after backend verification of a completed payment or signed Razorpay webhook event.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>3. Audit Findings &amp; Human Review</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    Automated extraction, rule checks, and duplicate flags are decision-support signals designed to assist finance review. Final invoice approval, tax compliance, and vendor disbursement remain under your organization&apos;s human control.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>4. Termination &amp; Data Export</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    Workspace owners may export their invoice metadata and audit findings in CSV/PDF formats and permanently delete their workspace and stored files at any time from Data &amp; Privacy settings.
                  </p>
                </section>
              </>
            )}

            {route === 'privacy-policy' && (
              <>
                <span className="landing-pill" style={{ width: 'fit-content' }}>PRIVACY POLICY · EFFECTIVE {effectiveDate}</span>
                <h1 style={{ margin: 0, fontSize: 'clamp(1.6rem, 3vw, 2.2rem)' }}>Privacy Policy</h1>
                <p className="muted" style={{ margin: 0 }}>
                  We process workspace account information and uploaded business invoices strictly to operate the Invoice Detective audit platform on your behalf.
                </p>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>1. Data We Collect</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    We store your account email, salted scrypt password hash, workspace configuration, uploaded invoice files (PDF, PNG, JPG, JPEG), extracted line items, purchase orders, audit findings, billing transaction metadata, and support enquiries.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>2. Tenant Isolation &amp; Document Confidentiality</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    Every invoice, purchase order, report, and stored document is scoped to its workspace ID. Invoice PDFs and confidential financial files are never attached to outbound transactional emails.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>3. Retention &amp; Workspace Deletion</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    Workspaces follow a configurable retention policy (default 365 days, editable in Settings). Owners can download workspace exports or trigger complete workspace deletion inside the Data &amp; Privacy module.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>4. Contact for Privacy Requests</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    For account deletion, privacy questions, or data enquiries, contact us via the{' '}
                    <a href="#contact-us" onClick={(e) => { e.preventDefault(); onNavigatePublic('contact-us') }}>
                      Contact Us page
                    </a>.
                  </p>
                </section>
              </>
            )}

            {route === 'refund-policy' && (
              <>
                <span className="landing-pill" style={{ width: 'fit-content' }}>REFUND &amp; CANCELLATION POLICY · EFFECTIVE {effectiveDate}</span>
                <h1 style={{ margin: 0, fontSize: 'clamp(1.6rem, 3vw, 2.2rem)' }}>Refund &amp; Cancellation Policy</h1>
                <p className="muted" style={{ margin: 0 }}>
                  All paid subscriptions on Invoice Detective are billed in INR via Razorpay with transparent cancellation and refund tracking.
                </p>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>1. Subscription Cancellations</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    You can cancel your active subscription anytime from the Workspace Billing module. Upon cancellation, automated renewals stop immediately and billing status updates in your billing history.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>2. Duplicate Charges &amp; Billing Errors</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    If you were charged twice for the same billing period or experienced an unrecognized payment failure debit, submit a billing enquiry through the Contact page with your Razorpay Payment ID or Order ID for prompt investigation.
                  </p>
                </section>

                <section style={{ display: 'grid', gap: '8px' }}>
                  <h3>3. Refund Eligibility &amp; Timelines</h3>
                  <p className="muted" style={{ margin: 0 }}>
                    Eligible refund requests for first-time annual upgrades or verified billing errors submitted within 7 days of charge are processed back to the original payment method via Razorpay and recorded in your workspace Billing History.
                  </p>
                </section>
              </>
            )}
          </article>
        </div>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-bottom">
          <span>
            <ShieldCheck size={14} style={{ verticalAlign: 'middle', marginRight: '6px' }} aria-hidden="true" />
            © {new Date().getFullYear()} Invoice Detective · Individual / Sole Proprietor
          </span>
          <span style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <a href="#contact-us" onClick={(e) => { e.preventDefault(); onNavigatePublic('contact-us') }}>Contact Us</a>
            <a href="#terms" onClick={(e) => { e.preventDefault(); onNavigatePublic('terms') }}>Terms</a>
            <a href="#privacy-policy" onClick={(e) => { e.preventDefault(); onNavigatePublic('privacy-policy') }}>Privacy</a>
            <a href="#refund-policy" onClick={(e) => { e.preventDefault(); onNavigatePublic('refund-policy') }}>Refunds</a>
          </span>
        </div>
      </footer>
    </div>
  )
}
