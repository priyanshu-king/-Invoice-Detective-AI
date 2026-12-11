import React from 'react'
import {
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  CopyCheck,
  Database,
  FileCheck2,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import { LandingHeroPreview } from './LandingHeroPreview'
import { LandingNavbar } from './LandingNavbar'
import type { PublicLegalRoute } from '../../lib/routing'

type LandingPageProps = {
  isAuthenticated: boolean
  onOpenAuth: (mode: 'login' | 'register') => void
  onOpenWorkspace: (initialRoute?: 'billing') => void
  onOpenAbout: () => void
  onOpenPublic?: (route: PublicLegalRoute, query?: string) => void
}

const FAQS = [
  {
    q: 'Does Invoice Detective send our invoices to third-party AI APIs?',
    a: 'No. PDF text parsing (PyMuPDF), optional image OCR (local Tesseract), arithmetic checks, duplicate hashing, and purchase order comparisons execute inside your workspace without sending confidential vendor invoices to external AI providers.',
  },
  {
    q: 'How does duplicate invoice detection work?',
    a: 'Every upload is fingerprinted with SHA-256 to reject exact file duplicates immediately (HTTP 409) while logging the attempt. Saved invoices are also cross-checked for matching invoice numbers, vendors, and totals for side-by-side human review.',
  },
  {
    q: 'Can finance teams correct extracted fields and rerun audit checks?',
    a: 'Yes. In the split-screen Review Workspace you can inspect the original PDF or image alongside every field, clear or adjust totals and line items, save corrections to rerun deterministic checks, and record Approve or Reject decisions with audit notes.',
  },
  {
    q: 'How accurate are Purchase Order comparisons?',
    a: 'Monetary and quantity checks run on fixed-point Decimal arithmetic in the backend rather than floating-point guesses, comparing vendor, currency, grand total, and line-item quantities and unit prices.',
  },
  {
    q: 'What export formats are supported for auditors and leadership?',
    a: 'You can generate filtered previews across six report types, download formula-sanitized CSV spreadsheets, export full workspace metadata or audit findings CSVs, and produce clean print-to-PDF summaries.',
  },
  {
    q: 'How is workspace data isolated?',
    a: 'Every workspace uses authenticated bearer sessions with scrypt password hashing and strict workspace_id query scoping across invoices, purchase orders, vendor profiles, reports, and stored files.',
  },
]

export function LandingPage({
  isAuthenticated,
  onOpenAuth,
  onOpenWorkspace,
  onOpenAbout,
  onOpenPublic,
}: LandingPageProps) {
  const [annualBilling, setAnnualBilling] = React.useState(true)
  const [openFaq, setOpenFaq] = React.useState<number | null>(0)

  function openPublicPage(route: PublicLegalRoute, query?: string) {
    if (onOpenPublic) {
      onOpenPublic(route, query)
    } else {
      window.location.hash = query ? `#${route}?${query}` : `#${route}`
    }
  }

  function scrollToSection(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="landing-root" id="top">
      <div className="landing-grid-bg" aria-hidden="true" />
      <svg className="landing-sparkle landing-sparkle-left" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 1 14.4 9.6 23 12 14.4 14.4 12 23 9.6 14.4 1 12 9.6 9.6Z" />
      </svg>
      <svg className="landing-sparkle landing-sparkle-right" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 1 14.4 9.6 23 12 14.4 14.4 12 23 9.6 14.4 1 12 9.6 9.6Z" />
      </svg>

      <LandingNavbar
        isAuthenticated={isAuthenticated}
        activePage="landing"
        onOpenAuth={onOpenAuth}
        onOpenWorkspace={() => onOpenWorkspace()}
        onScrollToSection={scrollToSection}
        onNavigateAbout={onOpenAbout}
        onNavigatePublic={onOpenPublic}
      />

      <main>
        {/* 1. Hero + 2. Real Product Dashboard Preview */}
        <section className="landing-hero" aria-labelledby="landing-hero-title">
          <span className="landing-pill">
            <Sparkles size={14} aria-hidden="true" />
            Intelligent Invoice Audit Platform
          </span>

          <h1 className="landing-hero-title" id="landing-hero-title">
            Audit Every Invoice with{' '}
            <span className="landing-gradient-text">AI-Powered Precision</span>
          </h1>

          <p className="landing-hero-sub">
            Catch duplicate bills, verify GST and line-item arithmetic, match purchase orders, and surface vendor risk before a single rupee leaves your ledger.
          </p>

          <div className="landing-hero-ctas">
            {isAuthenticated ? (
              <>
                <button type="button" className="landing-btn-glow landing-btn-lg" onClick={() => onOpenWorkspace()}>
                  Open Your Workspace
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="landing-btn-ghost landing-btn-lg"
                  onClick={() => openPublicPage('contact-us', 'type=demo_request')}
                >
                  Request a Demo
                </button>
              </>
            ) : (
              <>
                <button type="button" className="landing-btn-glow landing-btn-lg" onClick={() => onOpenAuth('register')}>
                  Start Free Workspace
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="landing-btn-ghost landing-btn-lg"
                  onClick={() => openPublicPage('contact-us', 'type=demo_request')}
                >
                  Request a Demo
                </button>
              </>
            )}
          </div>

          <div className="landing-proof-strip" aria-label="Platform architecture highlights">
            <div className="landing-proof-card">
              <strong>Isolated Vault</strong>
              <span>Strict per-workspace tenant scope</span>
            </div>
            <div className="landing-proof-card">
              <strong>SHA-256 + Rules</strong>
              <span>Instant exact &amp; fuzzy checks</span>
            </div>
            <div className="landing-proof-card">
              <strong>Decimal Engine</strong>
              <span>Audit-grade line-item math</span>
            </div>
          </div>

          <LandingHeroPreview />
        </section>

        {/* 3. Invoice Upload & AI Audit Workflow */}
        <section className="landing-section" id="workflow" aria-labelledby="workflow-heading">
          <div className="landing-section-head">
            <span className="landing-pill">01 / AUDIT WORKFLOW</span>
            <h2 id="workflow-heading">From PDF upload to human sign-off in three disciplined steps</h2>
            <p>
              Built for controllers and accounts payable teams who demand transparent evidence rather than black-box guesses.
            </p>
          </div>

          <div className="landing-cards-3">
            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true">
                <UploadCloud size={20} />
              </div>
              <h3>01. Upload &amp; Fingerprint</h3>
              <p>
                Drop PDF, PNG, JPG, or JPEG invoices. Files are hashed immediately with SHA-256 to intercept exact duplicate submissions before storage.
              </p>
            </article>
            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true">
                <FileCheck2 size={20} />
              </div>
              <h3>02. Extract &amp; Run Rules</h3>
              <p>
                Extracts vendor, GSTIN, invoice dates, tax breakdowns, and line items locally, then runs deterministic arithmetic and duplicate checks.
              </p>
            </article>
            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true">
                <ShieldCheck size={20} />
              </div>
              <h3>03. Side-by-Side Sign-Off</h3>
              <p>
                Verify extracted figures right next to the source document, correct any field, rerun checks, and log Approve or Reject decisions to activity history.
              </p>
            </article>
          </div>
        </section>

        {/* 4. Duplicate Invoice Detection */}
        <section className="landing-section landing-section-tight" id="features" aria-labelledby="dup-heading">
          <div className="landing-split">
            <div className="landing-split-copy">
              <span className="landing-pill" style={{ width: 'fit-content' }}>
                <CopyCheck size={14} aria-hidden="true" />
                DUPLICATE PROTECTION
              </span>
              <h2 id="dup-heading">Stop double-billing before payment runs execute</h2>
              <p>
                Invoice Detective catches both identical re-uploads and subtle near-duplicates sharing invoice numbers, vendors, or totals across your workspace.
              </p>
              <ul className="landing-check-list">
                <li><Check size={17} /><span>Instant SHA-256 hash rejection with logged duplicate attempt</span></li>
                <li><Check size={17} /><span>Confidence-scored matching across invoice number, vendor, and amount</span></li>
                <li><Check size={17} /><span>Side-by-side field comparison with direct links to review both records</span></li>
              </ul>
            </div>

            <div className="landing-mockup-panel" aria-hidden="true">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.92rem' }}>Side-by-Side Duplicate Inspection</strong>
                <span className="badge badge-danger">100% File Hash Match</span>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Attribute</th>
                      <th>Attempted Upload</th>
                      <th>Stored Invoice #14</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Vendor</td>
                      <td>Meridian Supply Co.</td>
                      <td>Meridian Supply Co.</td>
                    </tr>
                    <tr>
                      <td>Invoice #</td>
                      <td className="mono">MS-2026-441</td>
                      <td className="mono">MS-2026-441</td>
                    </tr>
                    <tr>
                      <td>Grand Total</td>
                      <td className="mono">₹84,960.00</td>
                      <td className="mono">₹84,960.00</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Purchase Order Matching */}
        <section className="landing-section landing-section-tight" aria-labelledby="po-heading">
          <div className="landing-split">
            <div className="landing-mockup-panel" aria-hidden="true">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.92rem' }}>PO-2026-089 vs Invoice #27</strong>
                <span className="badge badge-warning">1 Discrepancy Found</span>
              </div>
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Line Item</th>
                      <th>PO vs Invoice</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Vendor &amp; Currency</td>
                      <td className="mono">INR · Exact</td>
                      <td><span className="badge badge-success">Matched</span></td>
                    </tr>
                    <tr>
                      <td>Annual Audit License</td>
                      <td className="mono">Qty 5 vs 5 · ₹12,000</td>
                      <td><span className="badge badge-success">Matched</span></td>
                    </tr>
                    <tr>
                      <td>Onboarding Setup</td>
                      <td className="mono">Price ₹15,000 vs ₹18,500</td>
                      <td><span className="badge badge-danger">Discrepancy</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="landing-split-copy">
              <span className="landing-pill" style={{ width: 'fit-content' }}>
                <FileSpreadsheet size={14} aria-hidden="true" />
                PURCHASE ORDER MATCHING
              </span>
              <h2 id="po-heading">Verify every billed line item against approved POs</h2>
              <p>
                Create structured purchase orders with live subtotal, tax rate, and line-item totals—then compare any vendor invoice in one click.
              </p>
              <ul className="landing-check-list">
                <li><Check size={17} /><span>Validates vendor, currency, grand total, quantities, and unit prices</span></li>
                <li><Check size={17} /><span>Automatically creates persisted mismatch findings on the invoice</span></li>
                <li><Check size={17} /><span>Fixed-point Decimal math avoids rounding surprises across currencies</span></li>
              </ul>
            </div>
          </div>
        </section>

        {/* 6. Vendor Intelligence & 7. Reports and Analytics */}
        <section className="landing-section" aria-labelledby="intel-reports-heading">
          <div className="landing-section-head">
            <span className="landing-pill">VENDOR INTELLIGENCE &amp; ANALYTICS</span>
            <h2 id="intel-reports-heading">Turn raw invoice archives into actionable finance intelligence</h2>
            <p>
              Every metric is derived exclusively from verified workspace records—never fabricated estimates.
            </p>
          </div>

          <div className="landing-cards-2">
            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true">
                <Building2 size={20} />
              </div>
              <h3>Vendor Intelligence Directory</h3>
              <p style={{ marginBottom: '14px' }}>
                Auto-grouped profiles per vendor tracking multi-currency spend, average invoice size, monthly frequency, duplicate counts, and unit-price drift across line items.
              </p>
              <ul className="landing-check-list">
                <li><Check size={16} /><span>0–100 deterministic average &amp; highest risk scoring</span></li>
                <li><Check size={16} /><span>Line-item unit price change history across invoices</span></li>
              </ul>
            </article>

            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true">
                <BarChart3 size={20} />
              </div>
              <h3>Reports, CSV &amp; Print-to-PDF</h3>
              <p style={{ marginBottom: '14px' }}>
                Generate filtered workspace previews across Invoice Summary, Monthly Audit, Duplicate, Vendor Spending, Due-Date, and Review Status views.
              </p>
              <ul className="landing-check-list">
                <li><Check size={16} /><span>Formula-sanitized CSV exports ready for Excel &amp; Sheets</span></li>
                <li><Check size={16} /><span>Clean light-paper print stylesheet for executive PDF reports</span></li>
              </ul>
            </article>
          </div>
        </section>

        {/* 8. Security, Privacy & Data Protection */}
        <section className="landing-section landing-section-tight" id="security" aria-labelledby="security-heading">
          <div className="landing-section-head">
            <span className="landing-pill">SECURITY &amp; GOVERNANCE</span>
            <h2 id="security-heading">Engineered for strict financial privacy</h2>
            <p>
              Sensitive supplier contracts, GSTINs, and pricing schedules stay inside your isolated workspace boundary.
            </p>
          </div>

          <div className="landing-cards-2">
            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true"><Lock size={20} /></div>
              <h3>Workspace-Scoped Authentication</h3>
              <p>Bearer session tokens with 12-hour expiration, scrypt password hashing, and strict tenant isolation on every SQL query.</p>
            </article>
            <article className="landing-card">
              <div className="landing-icon-box" aria-hidden="true"><Database size={20} /></div>
              <h3>Zero Third-Party AI Data Egress</h3>
              <p>Uploaded PDFs and images stay on local storage with no silent transmission of proprietary invoices to external LLM APIs.</p>
            </article>
          </div>
        </section>

        {/* 9. Pricing Plans */}
        <section className="landing-section" id="pricing" aria-labelledby="pricing-heading">
          <div className="landing-section-head">
            <span className="landing-pill">TRANSPARENT INR PRICING</span>
            <h2 id="pricing-heading">Start free, scale cleanly with INR billing</h2>
            <p>All plans listed in Indian Rupees (₹). Paid upgrades are verified server-side via Razorpay (Test Mode active).</p>

            <div className="landing-billing-toggle" role="group" aria-label="Billing interval">
              <button
                type="button"
                className={`landing-billing-btn${!annualBilling ? ' active' : ''}`}
                aria-pressed={!annualBilling}
                onClick={() => setAnnualBilling(false)}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`landing-billing-btn${annualBilling ? ' active' : ''}`}
                aria-pressed={annualBilling}
                onClick={() => setAnnualBilling(true)}
              >
                Annual (Save 20%)
              </button>
            </div>
          </div>

          <div className="landing-cards-4">
            <article className="landing-pricing-card">
              <div style={{ display: 'grid', gap: '12px' }}>
                <span className="badge badge-neutral" style={{ width: 'fit-content' }}>Free</span>
                <div className="landing-price">₹0 <span className="muted" style={{ fontSize: '0.88rem', fontWeight: 500 }}>/ forever</span></div>
                <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                  25 invoices / month · 1 member. Built for sole proprietors and evaluation.
                </p>
                <ul className="landing-check-list">
                  <li><Check size={16} /><span>PDF &amp; image extraction + review workspace</span></li>
                  <li><Check size={16} /><span>SHA-256 &amp; fuzzy duplicate detection</span></li>
                  <li><Check size={16} /><span>Purchase orders &amp; CSV/PDF exports</span></li>
                </ul>
              </div>
              <button
                type="button"
                className="landing-btn-ghost"
                style={{ width: '100%' }}
                onClick={() => (isAuthenticated ? onOpenWorkspace() : onOpenAuth('register'))}
              >
                {isAuthenticated ? 'Open Workspace' : 'Start Free Workspace'}
              </button>
            </article>

            <article className="landing-pricing-card">
              <div style={{ display: 'grid', gap: '12px' }}>
                <span className="badge badge-neutral" style={{ width: 'fit-content' }}>Starter</span>
                <div className="landing-price">
                  ₹{annualBilling ? '799' : '999'}{' '}
                  <span className="muted" style={{ fontSize: '0.88rem', fontWeight: 500 }}>/ month</span>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                  {annualBilling ? 'Billed ₹9,590 annually · ' : 'Billed monthly · '}250 invoices / month · 3 members.
                </p>
                <ul className="landing-check-list">
                  <li><Check size={16} /><span>Everything in Free</span></li>
                  <li><Check size={16} /><span>Vendor analytics &amp; email alerts</span></li>
                  <li><Check size={16} /><span>365-day workspace retention policy</span></li>
                </ul>
              </div>
              <button
                type="button"
                className="landing-btn-ghost"
                style={{ width: '100%' }}
                onClick={() => (isAuthenticated ? onOpenWorkspace('billing') : onOpenAuth('register'))}
              >
                {isAuthenticated ? 'Upgrade in Billing' : 'Start with Starter'}
              </button>
            </article>

            <article className="landing-pricing-card featured">
              <div style={{ display: 'grid', gap: '12px' }}>
                <span className="badge badge-success" style={{ width: 'fit-content' }}>Finance Team</span>
                <div className="landing-price">
                  ₹{annualBilling ? '2,399' : '2,999'}{' '}
                  <span className="muted" style={{ fontSize: '0.88rem', fontWeight: 500 }}>/ month</span>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                  {annualBilling ? 'Billed ₹28,790 annually · ' : 'Billed monthly · '}1,500 invoices / month · 10 members.
                </p>
                <ul className="landing-check-list">
                  <li><Check size={16} /><span>Everything in Starter</span></li>
                  <li><Check size={16} /><span>Role-based reviewer access controls</span></li>
                  <li><Check size={16} /><span>Full audit logs &amp; priority email support</span></li>
                </ul>
              </div>
              <button
                type="button"
                className="landing-btn-glow"
                style={{ width: '100%' }}
                onClick={() => (isAuthenticated ? onOpenWorkspace('billing') : onOpenAuth('register'))}
              >
                {isAuthenticated ? 'Upgrade in Billing' : 'Choose Finance Team'}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </article>

            <article className="landing-pricing-card">
              <div style={{ display: 'grid', gap: '12px' }}>
                <span className="badge badge-info" style={{ width: 'fit-content' }}>Business</span>
                <div className="landing-price">
                  ₹{annualBilling ? '6,399' : '7,999'}{' '}
                  <span className="muted" style={{ fontSize: '0.88rem', fontWeight: 500 }}>/ month</span>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                  {annualBilling ? 'Billed ₹76,790 annually · ' : 'Billed monthly · '}10,000 invoices / month · 25 members.
                </p>
                <ul className="landing-check-list">
                  <li><Check size={16} /><span>High-volume PO &amp; GST verification</span></li>
                  <li><Check size={16} /><span>Extended audit trail &amp; backup snapshots</span></li>
                  <li><Check size={16} /><span>Dedicated proprietor support channel</span></li>
                </ul>
              </div>
              <button
                type="button"
                className="landing-btn-ghost"
                style={{ width: '100%' }}
                onClick={() => openPublicPage('contact-us', 'type=pricing_enquiry')}
              >
                Pricing Enquiry
              </button>
            </article>
          </div>
        </section>

        {/* 10. FAQ & Final CTA */}
        <section className="landing-section landing-section-tight" id="faq" aria-labelledby="faq-heading">
          <div className="landing-section-head">
            <span className="landing-pill">FREQUENTLY ASKED QUESTIONS</span>
            <h2 id="faq-heading">Clear answers for finance &amp; security teams</h2>
          </div>

          <div className="landing-faq-list">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx
              return (
                <div className="landing-faq-item" key={item.q}>
                  <button
                    type="button"
                    className="landing-faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={18}
                      aria-hidden="true"
                      style={{
                        flexShrink: 0,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 160ms ease',
                      }}
                    />
                  </button>
                  {isOpen && <div className="landing-faq-panel">{item.a}</div>}
                </div>
              )
            })}
          </div>
        </section>

        <section className="landing-section landing-section-tight" aria-label="Get started call to action">
          <div className="landing-cta-banner">
            <p className="eyebrow" style={{ color: '#5eead4' }}>READY TO AUDIT</p>
            <h2 style={{ margin: '8px 0 0', fontSize: 'clamp(1.65rem, 3.2vw, 2.5rem)', letterSpacing: '-0.03em' }}>
              Bring deterministic financial controls to every invoice
            </h2>
            <p className="muted" style={{ maxWidth: '54ch', margin: '12px auto 24px' }}>
              Launch your isolated workspace in seconds and audit your first PDF or image invoice with complete source transparency.
            </p>
            <button
              type="button"
              className="landing-btn-glow landing-btn-lg"
              onClick={() => (isAuthenticated ? onOpenWorkspace() : onOpenAuth('register'))}
            >
              {isAuthenticated ? 'Open Workspace' : 'Create Free Workspace'}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-grid">
          <div style={{ display: 'grid', gap: '10px', alignContent: 'start' }}>
            <div className="landing-brand">
              <span className="brand-mark" style={{ width: '30px', height: '30px', flexBasis: '30px' }} aria-hidden="true">
                <ShieldCheck size={16} />
              </span>
              <span>Invoice <em>Detective</em></span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: '0.84rem', maxWidth: '32ch' }}>
              Intelligent invoice auditing, duplicate detection, purchase order matching, and workspace-isolated financial governance.
            </p>
          </div>

          <div>
            <h4>Platform</h4>
            <ul>
              <li><a href="#workflow" onClick={(e) => { e.preventDefault(); scrollToSection('workflow') }}>Audit Workflow</a></li>
              <li><a href="#features" onClick={(e) => { e.preventDefault(); scrollToSection('features') }}>Duplicate Detection</a></li>
              <li><a href="#pricing" onClick={(e) => { e.preventDefault(); scrollToSection('pricing') }}>Pricing</a></li>
            </ul>
          </div>

          <div>
            <h4>Controls &amp; Policies</h4>
            <ul>
              <li><a href="#security" onClick={(e) => { e.preventDefault(); scrollToSection('security') }}>Security &amp; Privacy</a></li>
              <li><a href="#about" onClick={(e) => { e.preventDefault(); onOpenAbout() }}>About</a></li>
              <li><a href="#contact-us" onClick={(e) => { e.preventDefault(); openPublicPage('contact-us') }}>Contact Us</a></li>
              <li><a href="#terms" onClick={(e) => { e.preventDefault(); openPublicPage('terms') }}>Terms of Service</a></li>
              <li><a href="#privacy-policy" onClick={(e) => { e.preventDefault(); openPublicPage('privacy-policy') }}>Privacy Policy</a></li>
              <li><a href="#refund-policy" onClick={(e) => { e.preventDefault(); openPublicPage('refund-policy') }}>Refund Policy</a></li>
            </ul>
          </div>

          <div>
            <h4>Workspace</h4>
            <ul>
              <li>
                <button type="button" onClick={() => (isAuthenticated ? onOpenWorkspace() : onOpenAuth('login'))}>
                  {isAuthenticated ? 'Open Console' : 'Sign In'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => (isAuthenticated ? onOpenWorkspace() : onOpenAuth('register'))}>
                  Create Workspace
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="landing-footer-bottom">
          <span>© {new Date().getFullYear()} Invoice Detective · Intelligent Invoice Audit Platform (Individual / Sole Proprietor)</span>
          <span>INR billing · Razorpay Test Mode</span>
        </div>
      </footer>
    </div>
  )
}
