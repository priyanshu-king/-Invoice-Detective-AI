import React from 'react'
import { ArrowRight, Menu, ShieldCheck, X } from 'lucide-react'

import type { PublicLegalRoute } from '../../lib/routing'

type LandingNavbarProps = {
  isAuthenticated: boolean
  activePage?: 'landing' | 'about' | 'contact' | 'legal'
  onOpenAuth: (mode: 'login' | 'register') => void
  onOpenWorkspace: () => void
  onScrollToSection: (sectionId: string) => void
  onNavigateHome?: () => void
  onNavigateAbout?: () => void
  onNavigatePublic?: (route: PublicLegalRoute) => void
}

const SECTION_LINKS = [
  { id: 'workflow', label: 'Workflow' },
  { id: 'features', label: 'Features' },
  { id: 'security', label: 'Security' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQ' },
]

export function LandingNavbar({
  isAuthenticated,
  activePage = 'landing',
  onOpenAuth,
  onOpenWorkspace,
  onScrollToSection,
  onNavigateHome,
  onNavigateAbout,
  onNavigatePublic,
}: LandingNavbarProps) {
  const [drawerOpen, setDrawerOpen] = React.useState(false)

  React.useEffect(() => {
    if (!drawerOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerOpen])

  function handleAnchor(event: React.MouseEvent<HTMLAnchorElement>, sectionId: string) {
    event.preventDefault()
    setDrawerOpen(false)
    onScrollToSection(sectionId)
  }

  function handleAboutClick(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    setDrawerOpen(false)
    if (onNavigateAbout) {
      onNavigateAbout()
    } else {
      window.location.hash = '#about'
    }
  }

  function handleContactClick(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    setDrawerOpen(false)
    if (onNavigatePublic) {
      onNavigatePublic('contact-us')
    } else {
      window.location.hash = '#contact-us'
    }
  }

  function handleBrandClick(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    setDrawerOpen(false)
    if (activePage !== 'landing' && onNavigateHome) {
      onNavigateHome()
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  return (
    <header className="landing-nav-wrap">
      <nav className="landing-nav" aria-label="Landing navigation">
        <a className="landing-brand" href="#landing" onClick={handleBrandClick}>
          <span className="brand-mark" style={{ width: '32px', height: '32px', flexBasis: '32px' }} aria-hidden="true">
            <ShieldCheck size={17} />
          </span>
          <span>
            Invoice <em>Detective</em>
          </span>
        </a>

        <div className="landing-nav-links">
          {SECTION_LINKS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => handleAnchor(e, item.id)}
            >
              {item.label}
            </a>
          ))}
          <a
            href="#about"
            aria-current={activePage === 'about' ? 'page' : undefined}
            onClick={handleAboutClick}
          >
            About
          </a>
          <a
            href="#contact-us"
            aria-current={activePage === 'contact' ? 'page' : undefined}
            onClick={handleContactClick}
          >
            Contact
          </a>
        </div>

        <div className="landing-nav-actions">
          {isAuthenticated ? (
            <button type="button" className="landing-btn-glow" onClick={onOpenWorkspace}>
              Open Workspace
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <>
              <button
                type="button"
                className="landing-btn-ghost"
                onClick={() => onOpenAuth('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                className="landing-btn-glow"
                onClick={() => onOpenAuth('register')}
              >
                Get Started Free
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            className="landing-mobile-toggle"
            aria-expanded={drawerOpen}
            aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setDrawerOpen((v) => !v)}
          >
            {drawerOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </nav>

      {drawerOpen && (
        <div className="landing-mobile-drawer" role="dialog" aria-label="Mobile navigation">
          {SECTION_LINKS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => handleAnchor(e, item.id)}
            >
              {item.label}
            </a>
          ))}
          <a
            href="#about"
            aria-current={activePage === 'about' ? 'page' : undefined}
            onClick={handleAboutClick}
          >
            About
          </a>
          <a
            href="#contact-us"
            aria-current={activePage === 'contact' ? 'page' : undefined}
            onClick={handleContactClick}
          >
            Contact
          </a>
          {isAuthenticated ? (
            <button
              type="button"
              className="landing-btn-glow"
              style={{ marginTop: '6px', width: '100%' }}
              onClick={() => {
                setDrawerOpen(false)
                onOpenWorkspace()
              }}
            >
              Open Workspace
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : (
            <div style={{ display: 'grid', gap: '8px', marginTop: '6px' }}>
              <button
                type="button"
                className="landing-btn-glow"
                style={{ width: '100%' }}
                onClick={() => {
                  setDrawerOpen(false)
                  onOpenAuth('register')
                }}
              >
                Get Started Free
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="landing-btn-ghost"
                style={{ width: '100%' }}
                onClick={() => {
                  setDrawerOpen(false)
                  onOpenAuth('login')
                }}
              >
                Sign In
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  )
}
