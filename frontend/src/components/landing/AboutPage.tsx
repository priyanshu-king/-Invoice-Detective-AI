import React from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Briefcase,
  Code2,
  Compass,
  CopyCheck,
  ExternalLink,
  FileSearch,
  FileSpreadsheet,
  FolderKanban,
  Globe,
  Mail,
  ShieldCheck,
  Target,
} from 'lucide-react'
import { FOUNDER_PROFILE } from '../../config/founderProfile'
import { LandingNavbar } from './LandingNavbar'
import type { PublicLegalRoute } from '../../lib/routing'

type AboutPageProps = {
  isAuthenticated: boolean
  onBackToLanding: (sectionId?: string) => void
  onOpenAuth: (mode: 'login' | 'register') => void
  onOpenWorkspace: () => void
  onOpenPublic?: (route: PublicLegalRoute) => void
}

function useScrollReveal() {
  React.useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.reveal-section'))
    if (!nodes.length) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced || typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-visible'))
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            observer.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' },
    )

    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
}

const PROBLEM_ICONS = [FileSearch, CopyCheck, FileSpreadsheet, FolderKanban]

export function AboutPage({
  isAuthenticated,
  onBackToLanding,
  onOpenAuth,
  onOpenWorkspace,
  onOpenPublic,
}: AboutPageProps) {
  useScrollReveal()

  function openPublicPage(route: PublicLegalRoute) {
    if (onOpenPublic) {
      onOpenPublic(route)
    } else {
      window.location.hash = `#${route}`
    }
  }

  const [tilt, setTilt] = React.useState({ x: 0, y: 0 })
  const [motionEnabled, setMotionEnabled] = React.useState(false)

  React.useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const fine = window.matchMedia?.('(pointer: fine)').matches
    setMotionEnabled(!reduced && Boolean(fine))
  }, [])

  function handleMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (!motionEnabled) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width - 0.5
    const py = (event.clientY - rect.top) / rect.height - 0.5
    setTilt({ x: -py * 5, y: px * 6 })
  }

  const contactItems = [
    {
      key: 'email',
      label: 'Email',
      value: FOUNDER_PROFILE.contact.email,
      href: FOUNDER_PROFILE.contact.email ? `mailto:${FOUNDER_PROFILE.contact.email}` : '',
      icon: Mail,
      external: false,
    },
    {
      key: 'github',
      label: 'GitHub',
      value: FOUNDER_PROFILE.contact.github,
      href: FOUNDER_PROFILE.contact.github,
      icon: Code2,
      external: true,
    },
    {
      key: 'linkedin',
      label: 'LinkedIn',
      value: FOUNDER_PROFILE.contact.linkedin,
      href: FOUNDER_PROFILE.contact.linkedin,
      icon: Briefcase,
      external: true,
    },
    {
      key: 'x',
      label: 'X / Twitter',
      value: FOUNDER_PROFILE.contact.x,
      href: FOUNDER_PROFILE.contact.x,
      icon: AtSign,
      external: true,
    },
    {
      key: 'website',
      label: 'Portfolio / Website',
      value: FOUNDER_PROFILE.contact.website,
      href: FOUNDER_PROFILE.contact.website,
      icon: Globe,
      external: true,
    },
  ]

  const hasAnyContact = contactItems.some((item) => Boolean(item.href))

  return (
    <div className="landing-root" id="about-top">
      <div className="landing-grid-bg" aria-hidden="true" />
      <div className="landing-horizon-glow" style={{ top: '120px', opacity: 0.65 }} aria-hidden="true" />

      <LandingNavbar
        isAuthenticated={isAuthenticated}
        activePage="about"
        onOpenAuth={onOpenAuth}
        onOpenWorkspace={onOpenWorkspace}
        onScrollToSection={(sectionId) => onBackToLanding(sectionId)}
        onNavigateHome={() => onBackToLanding()}
        onNavigateAbout={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onNavigatePublic={onOpenPublic}
      />

      <main>
        {/* 1. About the Founder */}
        <section className="about-hero" aria-labelledby="about-founder-title">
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

          <div className="about-founder-grid">
            <div>
              <span className="landing-pill">
                <Code2 size={14} aria-hidden="true" />
                {FOUNDER_PROFILE.roleBadge}
              </span>

              <h1 className="about-hero-title" id="about-founder-title">
                {FOUNDER_PROFILE.displayName
                  ? `${FOUNDER_PROFILE.displayName} — `
                  : 'About the Founder — '}
                <span className="landing-gradient-text">Engineering Invoice Clarity</span>
              </h1>

              <div className="about-founder-copy">
                <p style={{ color: '#e2e8f0', fontWeight: 500 }}>{FOUNDER_PROFILE.headline}</p>
                {FOUNDER_PROFILE.aboutParagraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>

              <div className="about-focus-chips" aria-label="Core areas of interest">
                {FOUNDER_PROFILE.focusAreas.map((area) => (
                  <span className="about-chip" key={area}>
                    {area}
                  </span>
                ))}
              </div>
            </div>

            <div
              className="about-3d-stage"
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setTilt({ x: 0, y: 0 })}
            >
              <div
                className="about-3d-card"
                style={{
                  transform: `rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                  <span className="eyebrow" style={{ margin: 0, color: '#5eead4' }}>
                    FOUNDATION ARCHITECTURE
                  </span>
                  <ShieldCheck size={18} style={{ color: '#34d399' }} aria-hidden="true" />
                </div>

                <h2 style={{ margin: '10px 0 6px', fontSize: '1.22rem', color: '#f8fafc' }}>
                  Built for real audit workflows
                </h2>
                <p className="muted" style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.55 }}>
                  Every module in Invoice Detective pairs clean software design with verifiable financial rules.
                </p>

                <div className="about-pillar-list">
                  <div className="about-pillar-item">
                    <span>Local Document Extraction</span>
                    <span className="badge badge-success">PDF &amp; Image</span>
                  </div>
                  <div className="about-pillar-item">
                    <span>Duplicate Protection</span>
                    <span className="badge badge-info">SHA-256 + Rules</span>
                  </div>
                  <div className="about-pillar-item">
                    <span>Purchase Order Matching</span>
                    <span className="badge badge-success">Decimal Math</span>
                  </div>
                  <div className="about-pillar-item">
                    <span>Human Review Trail</span>
                    <span className="badge badge-neutral">Full Audit Log</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. My Vision */}
        <section className="landing-section landing-section-tight reveal-section" aria-labelledby="about-vision-title">
          <div className="about-glass-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <Compass size={18} style={{ color: '#34d399' }} aria-hidden="true" />
              <p className="eyebrow" style={{ margin: 0, color: '#5eead4' }}>MY VISION</p>
            </div>
            <h2 id="about-vision-title" style={{ margin: 0, fontSize: 'clamp(1.55rem, 2.8vw, 2.2rem)', color: '#f8fafc', letterSpacing: '-0.03em' }}>
              {FOUNDER_PROFILE.vision.statement}
            </h2>

            <div className="about-vision-grid">
              {FOUNDER_PROFILE.vision.principles.map((principle) => (
                <article className="about-principle-tile" key={principle.title}>
                  <strong>{principle.title}</strong>
                  <p>{principle.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Why I Built Invoice Detective */}
        <section className="landing-section landing-section-tight reveal-section" aria-labelledby="about-why-title">
          <div className="landing-section-head">
            <span className="landing-pill">WHY I BUILT INVOICE DETECTIVE</span>
            <h2 id="about-why-title">Practical problems that deserve better software</h2>
            <p>
              Invoice Detective started with four everyday operational challenges that slow down finance and operations teams.
            </p>
          </div>

          <div className="landing-cards-2">
            {FOUNDER_PROFILE.whyBuilt.map((problem, index) => {
              const Icon = PROBLEM_ICONS[index % PROBLEM_ICONS.length]
              return (
                <article className="landing-card" key={problem.title}>
                  <div className="landing-icon-box" aria-hidden="true">
                    <Icon size={20} />
                  </div>
                  <h3>{problem.title}</h3>
                  <p>{problem.description}</p>
                </article>
              )
            })}
          </div>
        </section>

        {/* 4. Our Mission */}
        <section className="landing-section landing-section-tight reveal-section" aria-labelledby="about-mission-title">
          <div className="about-mission-band">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
              <Target size={18} style={{ color: '#34d399' }} aria-hidden="true" />
              <p className="eyebrow" style={{ margin: 0, color: '#5eead4' }}>OUR MISSION</p>
            </div>

            <h2
              id="about-mission-title"
              style={{
                margin: 0,
                maxWidth: '30ch',
                fontSize: 'clamp(1.65rem, 3vw, 2.4rem)',
                lineHeight: 1.15,
                letterSpacing: '-0.03em',
                color: '#f8fafc',
              }}
            >
              Make invoice auditing smarter, more efficient, and more transparent.
            </h2>

            <p className="muted" style={{ margin: '14px 0 24px', maxWidth: '62ch', fontSize: '0.98rem', lineHeight: 1.65 }}>
              {FOUNDER_PROFILE.mission}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
              <button
                type="button"
                className="landing-btn-glow"
                onClick={() => (isAuthenticated ? onOpenWorkspace() : onOpenAuth('register'))}
              >
                {isAuthenticated ? 'Open Workspace' : 'Launch Free Workspace'}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              <a
                className="landing-btn-ghost"
                href="#landing"
                onClick={(e) => {
                  e.preventDefault()
                  onBackToLanding()
                }}
              >
                <ArrowLeft size={15} aria-hidden="true" />
                Return to Landing Page
              </a>
            </div>
          </div>
        </section>

        {/* 5. Contact / Connect */}
        <section className="landing-section reveal-section" id="about-contact" aria-labelledby="about-contact-title">
          <div className="landing-section-head" style={{ marginBottom: '32px' }}>
            <span className="landing-pill">CONTACT &amp; CONNECT</span>
            <h2 id="about-contact-title">Get in touch</h2>
            <p>
              Configurable direct contact and developer links. Set environment variables or update the founder configuration to publish live channels.
            </p>
          </div>

          <div className="about-contact-grid">
            {contactItems.map(({ key, label, value, href, icon: Icon, external }) => (
              <article className="about-contact-card" key={key}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div className="landing-icon-box" style={{ marginBottom: 0, width: '38px', height: '38px' }} aria-hidden="true">
                    <Icon size={18} />
                  </div>
                  <span className={`badge ${href ? 'badge-success' : 'badge-neutral'}`}>
                    {href ? 'Available' : 'Configurable'}
                  </span>
                </div>

                <div>
                  <strong style={{ display: 'block', fontSize: '0.96rem', color: '#f8fafc', marginBottom: '4px' }}>
                    {label}
                  </strong>
                  {href ? (
                    <a
                      className="about-contact-link"
                      href={href}
                      target={external ? '_blank' : undefined}
                      rel={external ? 'noopener noreferrer' : undefined}
                    >
                      <span>{value}</span>
                      {external && <ExternalLink size={14} aria-hidden="true" />}
                    </a>
                  ) : (
                    <span className="muted" style={{ fontSize: '0.84rem' }}>
                      Not configured yet
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>

          {!hasAnyContact && (
            <p className="muted" style={{ textAlign: 'center', marginTop: '18px', fontSize: '0.82rem' }}>
              To configure live contact links without editing UI code, set{' '}
              <code className="mono">VITE_CONTACT_EMAIL</code> or{' '}
              <code className="mono">VITE_SOCIAL_*</code> in <code className="mono">frontend/.env</code>, or edit{' '}
              <code className="mono">frontend/src/config/founderProfile.ts</code>.
            </p>
          )}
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
              <li><a href="#workflow" onClick={(e) => { e.preventDefault(); onBackToLanding('workflow') }}>Audit Workflow</a></li>
              <li><a href="#features" onClick={(e) => { e.preventDefault(); onBackToLanding('features') }}>Duplicate Detection</a></li>
              <li><a href="#pricing" onClick={(e) => { e.preventDefault(); onBackToLanding('pricing') }}>Pricing</a></li>
            </ul>
          </div>

          <div>
            <h4>Controls &amp; Policies</h4>
            <ul>
              <li><a href="#security" onClick={(e) => { e.preventDefault(); onBackToLanding('security') }}>Security &amp; Privacy</a></li>
              <li>
                <a
                  href="#about"
                  aria-current="page"
                  onClick={(e) => {
                    e.preventDefault()
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                >
                  About
                </a>
              </li>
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
              <li>
                <button type="button" onClick={() => onBackToLanding()}>
                  Main Landing Page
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
