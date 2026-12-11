import React from 'react'
import { Bell, LogOut, MailWarning, Menu, Plus, RefreshCw } from 'lucide-react'
import { request } from '../../lib/api'
import { useToast } from '../../context/ToastContext'
import type { AppRoute, UserProfile } from '../../types/api'
import { ThemeToggle } from '../ui/ThemeToggle'

const ROUTE_TITLES: Record<AppRoute, { group: string; title: string }> = {
  overview: { group: 'Control Center', title: 'Overview' },
  upload: { group: 'Core', title: 'Upload Invoice' },
  invoices: { group: 'Core', title: 'Invoice History' },
  review: { group: 'Core', title: 'Review Queue' },
  duplicates: { group: 'Controls', title: 'Duplicate Checks' },
  'purchase-orders': { group: 'Controls', title: 'Purchase Orders' },
  'vendor-intelligence': { group: 'Controls', title: 'Vendor Intelligence' },
  reports: { group: 'Reporting', title: 'Reports & Exports' },
  billing: { group: 'Workspace', title: 'Billing & Plans' },
  privacy: { group: 'Workspace', title: 'Data & Privacy' },
  settings: { group: 'Workspace', title: 'Settings' },
  admin: { group: 'Owner Console', title: 'Platform Admin' },
  about: { group: 'Platform', title: 'About Invoice Detective' },
  help: { group: 'Platform', title: 'Help & Workflow Guide' },
  contact: { group: 'Platform', title: 'Support & Enquiries' },
}

type TopbarProps = {
  activeRoute: AppRoute
  navigationOpen: boolean
  navigationToggleRef: React.RefObject<HTMLButtonElement | null>
  status: string
  needsReview: number
  totalFindings: number
  loading: boolean
  profile: UserProfile | null
  onToggleNav: () => void
  onRefresh: () => void
  onNavigate: (route: AppRoute) => void
  onLogout: () => void
}

export function Topbar({
  activeRoute,
  navigationOpen,
  navigationToggleRef,
  status,
  needsReview,
  totalFindings,
  loading,
  profile,
  onToggleNav,
  onRefresh,
  onNavigate,
  onLogout,
}: TopbarProps) {
  const { pushToast } = useToast()
  const [alertsOpen, setAlertsOpen] = React.useState(false)
  const [profileOpen, setProfileOpen] = React.useState(false)
  const [resendingVerify, setResendingVerify] = React.useState(false)
  const alertsRef = React.useRef<HTMLDivElement>(null)
  const profileRef = React.useRef<HTMLDivElement>(null)

  async function resendVerification() {
    setResendingVerify(true)
    try {
      const res = await request<{ sent: boolean; already_verified: boolean }>('/auth/resend-verification', {
        method: 'POST',
      })
      if (res.already_verified) {
        pushToast('success', 'Email is already verified')
      } else {
        pushToast('success', 'Verification email sent', 'Check your inbox for the verification link.')
      }
    } catch (err) {
      pushToast('error', 'Failed to send verification email', err instanceof Error ? err.message : undefined)
    } finally {
      setResendingVerify(false)
    }
  }

  React.useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (alertsRef.current && !alertsRef.current.contains(target)) setAlertsOpen(false)
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAlertsOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const routeMeta = ROUTE_TITLES[activeRoute]
  const isError = status === 'Backend unavailable'

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          ref={navigationToggleRef}
          className="btn btn-secondary btn-sm nav-toggle"
          type="button"
          aria-expanded={navigationOpen}
          aria-controls="workspace-sidebar"
          aria-label="Toggle workspace navigation"
          onClick={onToggleNav}
        >
          <Menu size={17} aria-hidden="true" />
        </button>

        <div className="topbar-title-group">
          <div className="topbar-breadcrumb">
            <span>{routeMeta.group}</span>
            <span aria-hidden="true">/</span>
            <span>{profile?.workspaceName ?? 'Workspace'}</span>
          </div>
          <h1 className="topbar-heading">{routeMeta.title}</h1>
        </div>
      </div>

      <div className="topbar-actions">
        <span className={`status-pill${isError ? ' status-error' : ''}`} role="status">
          <span className={`live-dot${isError ? ' live-dot-error' : ''}`} aria-hidden="true" />
          <span className="status-pill-text">{status}</span>
        </span>

        {profile && !profile.emailVerified && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={resendingVerify}
            onClick={() => void resendVerification()}
            title="Your account email is not verified yet. Click to resend verification."
          >
            <MailWarning size={14} aria-hidden="true" />
            <span className="status-pill-text">{resendingVerify ? 'Sending…' : 'Verify email'}</span>
          </button>
        )}

        <ThemeToggle />

        <div className="popover-anchor" ref={alertsRef}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-expanded={alertsOpen}
            aria-label="Open workspace alerts"
            onClick={() => {
              setAlertsOpen((v) => !v)
              setProfileOpen(false)
            }}
          >
            <Bell size={15} aria-hidden="true" />
            <span>{needsReview}</span>
          </button>
          {alertsOpen && (
            <div className="popover-panel" role="region" aria-label="Workspace alerts">
              <strong>Workspace alerts</strong>
              <p>{needsReview} invoices are waiting in your review queue.</p>
              <p>{totalFindings} audit findings are saved for human verification.</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: '8px', width: '100%' }}
                onClick={() => {
                  setAlertsOpen(false)
                  onNavigate('review')
                }}
              >
                Open review queue
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={loading}
          onClick={onRefresh}
          aria-label="Refresh workspace data"
        >
          <RefreshCw size={15} className={loading ? 'spin' : undefined} aria-hidden="true" />
          <span className="status-pill-text">Refresh</span>
        </button>

        <a
          className="btn btn-primary btn-sm"
          href="#upload"
          onClick={(event) => {
            event.preventDefault()
            onNavigate('upload')
          }}
        >
          <Plus size={15} aria-hidden="true" />
          <span>Upload</span>
        </a>

        <div className="popover-anchor" ref={profileRef}>
          <button
            type="button"
            className="profile-trigger"
            aria-expanded={profileOpen}
            aria-label="Open profile menu"
            onClick={() => {
              setProfileOpen((v) => !v)
              setAlertsOpen(false)
            }}
          >
            <span className="profile-avatar" aria-hidden="true">
              {profile?.email.slice(0, 1).toUpperCase() ?? 'L'}
            </span>
            <span className="profile-meta">
              <strong>{profile?.email ?? 'Local account'}</strong>
              <small>{profile?.workspaceName ?? 'Workspace'} · {profile?.role ?? 'local'}</small>
            </span>
          </button>
          {profileOpen && (
            <div className="popover-panel" role="region" aria-label="Account summary">
              <strong>{profile?.workspaceName ?? 'Workspace'}</strong>
              <p>{profile?.email ?? 'Workspace account'}</p>
              <p style={{ fontSize: '0.78rem' }}>
                Role: {profile?.role ?? 'member'} · Plan: {profile?.planCode ?? 'free'}
              </p>
              {profile && !profile.emailVerified && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: '8px', width: '100%' }}
                  disabled={resendingVerify}
                  onClick={() => void resendVerification()}
                >
                  <MailWarning size={14} aria-hidden="true" />
                  {resendingVerify ? 'Sending…' : 'Resend verification email'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: '10px', width: '100%' }}
                onClick={() => {
                  setProfileOpen(false)
                  onLogout()
                }}
              >
                <LogOut size={14} aria-hidden="true" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
