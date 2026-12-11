import React from 'react'
import { ArrowLeft, CheckCircle2, MailCheck, ShieldCheck } from 'lucide-react'
import { request } from '../../lib/api'
import type { AuthHashMode } from '../../lib/routing'
import { HeroIllustration3D } from '../ui/HeroIllustration3D'
import { ThemeToggle } from '../ui/ThemeToggle'

type AuthScreenProps = {
  authMode: AuthHashMode
  initialToken?: string
  authEmail: string
  authPassword: string
  workspaceName: string
  busy: boolean
  error: string
  isAuthenticated?: boolean
  onSetAuthMode: (mode: AuthHashMode) => void
  onSetEmail: (email: string) => void
  onSetPassword: (password: string) => void
  onSetWorkspaceName: (name: string) => void
  onClearError: () => void
  onBackToHome: () => void
  onOpenWorkspace?: () => void
  onEmailVerified?: () => void
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}

export function AuthScreen({
  authMode,
  initialToken = '',
  authEmail,
  authPassword,
  workspaceName,
  busy,
  error,
  isAuthenticated = false,
  onSetAuthMode,
  onSetEmail,
  onSetPassword,
  onSetWorkspaceName,
  onClearError,
  onBackToHome,
  onOpenWorkspace,
  onEmailVerified,
  onSubmit,
}: AuthScreenProps) {
  const [showPassword, setShowPassword] = React.useState(false)
  const [tokenInput, setTokenInput] = React.useState(initialToken)
  const [newPassword, setNewPassword] = React.useState('')
  const [localBusy, setLocalBusy] = React.useState(false)
  const [localError, setLocalError] = React.useState('')
  const [localSuccess, setLocalSuccess] = React.useState('')
  const autoVerifiedRef = React.useRef('')

  React.useEffect(() => {
    if (initialToken) {
      setTokenInput(initialToken)
    }
  }, [initialToken])

  function switchMode(next: AuthHashMode) {
    setLocalError('')
    setLocalSuccess('')
    setShowPassword(false)
    onClearError()
    onSetAuthMode(next)
  }

  const verifyEmailToken = React.useCallback(
    async (rawToken: string) => {
      const cleaned = rawToken.trim()
      if (!cleaned) {
        setLocalError('Verification token is required.')
        return
      }
      setLocalBusy(true)
      setLocalError('')
      setLocalSuccess('')
      try {
        const res = await request<{ verified: boolean; email: string }>('/auth/verify-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: cleaned }),
        })
        setLocalSuccess(`Email verified for ${res.email}.`)
        onEmailVerified?.()
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Unable to verify email token.')
      } finally {
        setLocalBusy(false)
      }
    },
    [onEmailVerified],
  )

  React.useEffect(() => {
    if (authMode === 'verify-email' && initialToken && autoVerifiedRef.current !== initialToken) {
      autoVerifiedRef.current = initialToken
      void verifyEmailToken(initialToken)
    }
  }, [authMode, initialToken, verifyEmailToken])

  async function handleForgotSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    setLocalSuccess('')
    if (!authEmail.trim()) {
      setLocalError('Please enter your registered email address.')
      return
    }
    setLocalBusy(true)
    try {
      const res = await request<{ requested: boolean; message: string }>('/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail.trim() }),
      })
      setLocalSuccess(res.message)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send reset instructions.')
    } finally {
      setLocalBusy(false)
    }
  }

  async function handleResetSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocalError('')
    setLocalSuccess('')
    if (!tokenInput.trim()) {
      setLocalError('Paste the password reset token from your email.')
      return
    }
    if (newPassword.length < 12) {
      setLocalError('New password must be at least 12 characters long.')
      return
    }
    setLocalBusy(true)
    try {
      await request<{ reset: boolean }>('/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenInput.trim(), new_password: newPassword }),
      })
      setLocalSuccess('Password reset complete. You can now sign in with your new password.')
      setNewPassword('')
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Password reset failed.')
    } finally {
      setLocalBusy(false)
    }
  }

  const combinedError = localError || error

  const headingByMode: Record<AuthHashMode, string> = {
    login: 'Welcome back.',
    register: 'Create your workspace.',
    'forgot-password': 'Reset your password.',
    'reset-password': 'Choose a new password.',
    'verify-email': 'Verify your email.',
  }

  const subtitleByMode: Record<AuthHashMode, string> = {
    login: 'Sign in to review invoices, purchase orders, and audit findings in your isolated workspace.',
    register: 'Create a workspace-isolated account to keep your financial documents and vendor audits private.',
    'forgot-password': 'Enter your account email and we will send a password reset link if the account exists.',
    'reset-password': 'Enter your reset token and set a strong new password (at least 12 characters).',
    'verify-email': 'Confirm your email address so security notices and billing confirmations reach your inbox.',
  }

  return (
    <main className="auth-page">
      <div className="auth-theme-bar" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBackToHome}>
          <ArrowLeft size={14} aria-hidden="true" />
          Home
        </button>
        <ThemeToggle />
      </div>

      <section className="auth-story" aria-label="Invoice Detective product overview">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <div style={{ display: 'grid', gap: '2px' }}>
            <strong style={{ fontSize: '1.05rem', letterSpacing: '-0.02em' }}>
              Invoice <em style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', color: '#5eead4' }}>Detective</em>
            </strong>
            <small style={{ color: '#94a3b8', fontSize: '0.72rem', letterSpacing: '0.04em' }}>
              Intelligent Invoice Audit Platform
            </small>
          </div>
        </div>

        <div style={{ display: 'grid', gap: '14px' }}>
          <p className="eyebrow" style={{ color: '#5eead4', margin: 0 }}>
            FINANCIAL CLARITY, BY DESIGN
          </p>
          <h2>
            Invoice review, with the <em>evidence</em> in view.
          </h2>
          <p style={{ margin: 0, color: '#cbd5e1', maxWidth: '46ch', fontSize: '0.96rem', lineHeight: 1.65 }}>
            Keep source documents, deterministic audit checks, purchase order comparisons, and human decisions together in one multi-tenant isolated platform.
          </p>
        </div>

        <HeroIllustration3D variant="auth" />

        <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.76rem' }}>
          Tenant-isolated workspaces · Deterministic arithmetic &amp; duplicate checks · Protected document storage
        </p>
      </section>

      <section className="auth-card" aria-labelledby="auth-title">
        <p className="eyebrow">PRIVATE WORKSPACE</p>
        <h1 id="auth-title">{headingByMode[authMode]}</h1>
        <p className="muted" style={{ margin: '10px 0 22px', fontSize: '0.92rem' }}>
          {subtitleByMode[authMode]}
        </p>

        {combinedError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{combinedError}</span>
          </div>
        )}

        {localSuccess && (
          <div className="alert alert-success" role="status" style={{ marginBottom: '16px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={16} aria-hidden="true" />
              {localSuccess}
            </span>
          </div>
        )}

        {(authMode === 'login' || authMode === 'register') && (
          <form style={{ display: 'grid', gap: '15px' }} onSubmit={onSubmit}>
            <label className="field" htmlFor="auth-email">
              <span className="field-label">Email address</span>
              <input
                id="auth-email"
                className="input"
                type="email"
                autoComplete="email"
                maxLength={254}
                required
                value={authEmail}
                onChange={(event) => onSetEmail(event.currentTarget.value)}
              />
            </label>

            <label className="field" htmlFor="auth-password">
              <span className="field-label">Password</span>
              <span className="auth-password-wrap">
                <input
                  id="auth-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  minLength={authMode === 'register' ? 12 : undefined}
                  maxLength={128}
                  required
                  value={authPassword}
                  onChange={(event) => onSetPassword(event.currentTarget.value)}
                />
                <button
                  className="auth-password-toggle"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>

            {authMode === 'register' && (
              <label className="field" htmlFor="workspace-name">
                <span className="field-label">Workspace name</span>
                <input
                  id="workspace-name"
                  className="input"
                  maxLength={100}
                  required
                  value={workspaceName}
                  onChange={(event) => onSetWorkspaceName(event.currentTarget.value)}
                />
              </label>
            )}

            <button className="btn btn-primary" style={{ minHeight: '46px', marginTop: '4px' }} type="submit" disabled={busy}>
              {busy ? 'Working…' : authMode === 'register' ? 'Create workspace account' : 'Sign in'}
            </button>
          </form>
        )}

        {authMode === 'forgot-password' && (
          <form style={{ display: 'grid', gap: '15px' }} onSubmit={handleForgotSubmit}>
            <label className="field" htmlFor="forgot-email">
              <span className="field-label">Account email</span>
              <input
                id="forgot-email"
                className="input"
                type="email"
                required
                value={authEmail}
                onChange={(e) => onSetEmail(e.currentTarget.value)}
              />
            </label>
            <button className="btn btn-primary" style={{ minHeight: '46px' }} type="submit" disabled={localBusy}>
              {localBusy ? 'Sending…' : 'Send password reset link'}
            </button>
          </form>
        )}

        {authMode === 'reset-password' && (
          <form style={{ display: 'grid', gap: '15px' }} onSubmit={handleResetSubmit}>
            <label className="field" htmlFor="reset-token">
              <span className="field-label">Reset token</span>
              <input
                id="reset-token"
                className="input"
                type="text"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.currentTarget.value)}
                placeholder="Paste reset token"
              />
            </label>
            <label className="field" htmlFor="reset-new-password">
              <span className="field-label">New password (min 12 chars)</span>
              <span className="auth-password-wrap">
                <input
                  id="reset-new-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  minLength={12}
                  maxLength={128}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.currentTarget.value)}
                />
                <button
                  className="auth-password-toggle"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </span>
            </label>
            <button className="btn btn-primary" style={{ minHeight: '46px' }} type="submit" disabled={localBusy}>
              {localBusy ? 'Updating…' : 'Set new password'}
            </button>
          </form>
        )}

        {authMode === 'verify-email' && (
          <form
            style={{ display: 'grid', gap: '15px' }}
            onSubmit={(e) => {
              e.preventDefault()
              void verifyEmailToken(tokenInput)
            }}
          >
            <label className="field" htmlFor="verify-token">
              <span className="field-label">Verification token</span>
              <input
                id="verify-token"
                className="input"
                type="text"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.currentTarget.value)}
                placeholder="Paste email verification token"
              />
            </label>
            <button className="btn btn-primary" style={{ minHeight: '46px' }} type="submit" disabled={localBusy}>
              <MailCheck size={16} aria-hidden="true" />
              {localBusy ? 'Verifying…' : 'Verify email address'}
            </button>
            {isAuthenticated && onOpenWorkspace && (
              <button type="button" className="btn btn-secondary" onClick={onOpenWorkspace}>
                Return to Workspace
              </button>
            )}
          </form>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '16px' }}>
          {(authMode === 'login' || authMode === 'register') && (
            <button
              className="link-btn"
              type="button"
              onClick={() => switchMode(authMode === 'login' ? 'register' : 'login')}
            >
              {authMode === 'register' ? 'Already have an account? Sign in' : 'New here? Create a workspace'}
            </button>
          )}
          {authMode === 'login' && (
            <button className="link-btn" type="button" onClick={() => switchMode('forgot-password')}>
              Forgot password?
            </button>
          )}
          {authMode === 'forgot-password' && (
            <button className="link-btn" type="button" onClick={() => switchMode('reset-password')}>
              Have a reset token?
            </button>
          )}
          {authMode !== 'login' && authMode !== 'register' && (
            <button className="link-btn" type="button" onClick={() => switchMode('login')}>
              Back to Sign in
            </button>
          )}
        </div>

        <p
          className="muted"
          style={{
            marginTop: '20px',
            paddingTop: '14px',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '0.74rem',
            lineHeight: 1.55,
          }}
        >
          Workspace-isolated sessions · Email verification &amp; password recovery · Salted scrypt credentials
        </p>
      </section>
    </main>
  )
}
