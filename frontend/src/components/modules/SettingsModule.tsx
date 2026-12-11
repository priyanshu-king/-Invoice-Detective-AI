import React from 'react'
import { Save } from 'lucide-react'
import { type ThemePreference, useTheme } from '../../context/ThemeContext'
import { request } from '../../lib/api'
import { parseOptionalNumber } from '../../lib/format'
import type { UserProfile, WorkspaceMember, WorkspaceSettings } from '../../types/api'

export type SettingsUpdatePayload = {
  workspace_name: string
  business_name: string
  default_currency: string
  date_format: string
  time_zone: string
  language: string
  default_tax_rate: number | null
  invoice_number_prefix: string
  default_review_status: string
  retention_days?: number
  notify_audit_completion: boolean
  notify_duplicate_detection: boolean
  notify_failed_upload: boolean
  notify_review_reminders: boolean
  profile_display_name: string
  appearance: ThemePreference
}

type SettingsModuleProps = {
  settings: WorkspaceSettings | null
  profile: UserProfile | null
  error: string
  saving: boolean
  onSave: (payload: SettingsUpdatePayload) => Promise<void>
}

export function SettingsModule({
  settings,
  profile,
  error,
  saving,
  onSave,
}: SettingsModuleProps) {
  const { preference, setPreference } = useTheme()

  const [workspaceName, setWorkspaceName] = React.useState('')
  const [businessName, setBusinessName] = React.useState('')
  const [defaultCurrency, setDefaultCurrency] = React.useState('INR')
  const [dateFormat, setDateFormat] = React.useState('YYYY-MM-DD')
  const [timeZone, setTimeZone] = React.useState('Asia/Kolkata')
  const [language, setLanguage] = React.useState('en')
  const [displayName, setDisplayName] = React.useState('')
  const [defaultTaxRate, setDefaultTaxRate] = React.useState('')
  const [invoicePrefix, setInvoicePrefix] = React.useState('')
  const [defaultReviewStatus, setDefaultReviewStatus] = React.useState('needs_review')
  const [retentionDays, setRetentionDays] = React.useState('365')
  const [members, setMembers] = React.useState<WorkspaceMember[]>([])
  const [memberSavingId, setMemberSavingId] = React.useState<number | null>(null)
  const [memberNotice, setMemberNotice] = React.useState('')
  const [notifyAudit, setNotifyAudit] = React.useState(true)
  const [notifyDup, setNotifyDup] = React.useState(true)
  const [notifyFailed, setNotifyFailed] = React.useState(true)
  const [notifyReminders, setNotifyReminders] = React.useState(false)
  const [appearance, setAppearance] = React.useState<ThemePreference>(preference)
  const [validationError, setValidationError] = React.useState('')

  React.useEffect(() => {
    if (!settings) return
    setWorkspaceName(settings.workspace_name)
    setBusinessName(settings.business_name)
    setDefaultCurrency(settings.default_currency)
    setDateFormat(settings.date_format)
    setTimeZone(settings.time_zone)
    setLanguage(settings.language)
    setDisplayName(settings.profile.display_name)
    setDefaultTaxRate(settings.default_tax_rate == null ? '' : String(settings.default_tax_rate))
    setInvoicePrefix(settings.invoice_number_prefix)
    setDefaultReviewStatus(settings.default_review_status)
    setRetentionDays(String(settings.retention_days ?? 365))
    setNotifyAudit(settings.notifications.audit_completion)
    setNotifyDup(settings.notifications.duplicate_detection)
    setNotifyFailed(settings.notifications.failed_upload)
    setNotifyReminders(settings.notifications.review_reminders)
    setAppearance(preference)
  }, [settings, preference])

  const isReadOnly = profile?.role !== 'owner'

  const loadMembers = React.useCallback(async () => {
    try {
      const res = await request<WorkspaceMember[]>('/workspace/members')
      setMembers(Array.isArray(res) ? res : [])
    } catch {
      // Ignore member fetch errors
    }
  }, [])

  React.useEffect(() => {
    void loadMembers()
  }, [loadMembers])

  async function handleRoleChange(userId: number, role: string) {
    setMemberSavingId(userId)
    setMemberNotice('')
    try {
      await request(`/workspace/members/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      })
      setMemberNotice(`Updated member role to ${role}.`)
      await loadMembers()
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to update member role.')
    } finally {
      setMemberSavingId(null)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setValidationError('')
    const parsedTax = parseOptionalNumber(defaultTaxRate)
    if (!parsedTax.valid || (parsedTax.value !== null && (parsedTax.value < 0 || parsedTax.value > 100))) {
      setValidationError('Default tax rate must be between 0 and 100 or left blank.')
      return
    }
    const parsedRetention = Number.parseInt(retentionDays.trim(), 10)
    if (!Number.isFinite(parsedRetention) || parsedRetention < 30 || parsedRetention > 3650) {
      setValidationError('Data retention days must be between 30 and 3650.')
      return
    }
    if (!workspaceName.trim()) {
      setValidationError('Workspace name is required.')
      return
    }

    setPreference(appearance)
    await onSave({
      workspace_name: workspaceName.trim(),
      business_name: businessName.trim(),
      default_currency: defaultCurrency,
      date_format: dateFormat,
      time_zone: timeZone,
      language,
      default_tax_rate: parsedTax.value,
      invoice_number_prefix: invoicePrefix.trim(),
      default_review_status: defaultReviewStatus,
      retention_days: parsedRetention,
      notify_audit_completion: notifyAudit,
      notify_duplicate_detection: notifyDup,
      notify_failed_upload: notifyFailed,
      notify_review_reminders: notifyReminders,
      profile_display_name: displayName.trim(),
      appearance,
    })
  }

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="settings-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">PERSISTED WORKSPACE PREFERENCES</p>
            <h2 id="settings-heading">Settings</h2>
            <p className="muted">
              Preferences are saved locally for your workspace and account.
            </p>
          </div>
          {settings && isReadOnly && (
            <span className="badge badge-warning">Read-only for your role</span>
          )}
        </div>

        {(error || validationError) && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{validationError || error}</span>
          </div>
        )}

        {!settings ? (
          <div className="skeleton" style={{ height: '280px' }} />
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: '20px' }}>
            <fieldset disabled={isReadOnly} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: '18px' }}>
              <section className="sub-card" aria-labelledby="general-settings-title" style={{ display: 'grid', gap: '14px' }}>
                <h3 id="general-settings-title" style={{ margin: 0, fontSize: '1rem' }}>General settings</h3>
                <div className="settings-grid">
                  <label className="field">
                    <span className="field-label">Workspace name</span>
                    <input
                      className="input"
                      value={workspaceName}
                      maxLength={100}
                      required
                      onChange={(e) => setWorkspaceName(e.currentTarget.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Business name</span>
                    <input
                      className="input"
                      value={businessName}
                      maxLength={255}
                      onChange={(e) => setBusinessName(e.currentTarget.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Default currency</span>
                    <select className="select" value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.currentTarget.value)}>
                      {['INR', 'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'JPY'].map((cur) => (
                        <option key={cur} value={cur}>{cur}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Date format</span>
                    <select className="select" value={dateFormat} onChange={(e) => setDateFormat(e.currentTarget.value)}>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Time zone</span>
                    <select className="select" value={timeZone} onChange={(e) => setTimeZone(e.currentTarget.value)}>
                      <option value="Asia/Kolkata">Asia/Kolkata</option>
                      <option value="UTC">UTC</option>
                      <option value="Europe/London">Europe/London</option>
                      <option value="America/New_York">America/New_York</option>
                      <option value="Asia/Singapore">Asia/Singapore</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Language</span>
                    <select className="select" value={language} onChange={(e) => setLanguage(e.currentTarget.value)}>
                      <option value="en">English</option>
                      <option value="hi">Hindi</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="sub-card" aria-labelledby="profile-settings-title" style={{ display: 'grid', gap: '14px' }}>
                <h3 id="profile-settings-title" style={{ margin: 0, fontSize: '1rem' }}>Profile &amp; appearance</h3>
                <div className="settings-grid">
                  <label className="field">
                    <span className="field-label">Display name</span>
                    <input
                      className="input"
                      value={displayName}
                      maxLength={100}
                      onChange={(e) => setDisplayName(e.currentTarget.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Email address</span>
                    <input className="input" value={settings.profile.email} readOnly />
                  </label>
                  <label className="field">
                    <span className="field-label">Theme appearance</span>
                    <select
                      className="select"
                      value={appearance}
                      onChange={(e) => {
                        const next = e.currentTarget.value as ThemePreference
                        setAppearance(next)
                        setPreference(next)
                      }}
                    >
                      <option value="system">System preference</option>
                      <option value="light">Light (Warm Ivory)</option>
                      <option value="dark">Dark (Forest Charcoal)</option>
                    </select>
                  </label>
                </div>
              </section>

              <section className="sub-card" aria-labelledby="invoice-settings-title" style={{ display: 'grid', gap: '14px' }}>
                <h3 id="invoice-settings-title" style={{ margin: 0, fontSize: '1rem' }}>Invoice preferences</h3>
                <div className="settings-grid">
                  <label className="field">
                    <span className="field-label">Default tax rate (%)</span>
                    <input
                      className="input mono"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={defaultTaxRate}
                      onChange={(e) => setDefaultTaxRate(e.currentTarget.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Invoice number prefix</span>
                    <input
                      className="input mono"
                      value={invoicePrefix}
                      maxLength={32}
                      onChange={(e) => setInvoicePrefix(e.currentTarget.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Default review status</span>
                    <select className="select" value={defaultReviewStatus} onChange={(e) => setDefaultReviewStatus(e.currentTarget.value)}>
                      <option value="needs_review">Needs review</option>
                      <option value="reviewed">Reviewed</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Data retention (days)</span>
                    <input
                      className="input mono"
                      type="number"
                      min={30}
                      max={3650}
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(e.currentTarget.value)}
                    />
                  </label>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                  Workspace defaults do not overwrite values extracted from an uploaded invoice.
                </p>
              </section>

              <section className="sub-card" aria-labelledby="notification-settings-title" style={{ display: 'grid', gap: '12px' }}>
                <h3 id="notification-settings-title" style={{ margin: 0, fontSize: '1rem' }}>Notifications</h3>
                <div className="settings-grid">
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.88rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={notifyAudit} onChange={(e) => setNotifyAudit(e.currentTarget.checked)} />
                    Audit completion
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.88rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={notifyDup} onChange={(e) => setNotifyDup(e.currentTarget.checked)} />
                    Duplicate detection
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.88rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={notifyFailed} onChange={(e) => setNotifyFailed(e.currentTarget.checked)} />
                    Failed uploads
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.88rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={notifyReminders} onChange={(e) => setNotifyReminders(e.currentTarget.checked)} />
                    Review reminders
                  </label>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.8rem' }}>
                  Notification preferences control transactional email and alert summaries for this workspace.
                </p>
              </section>

              <section className="sub-card" aria-labelledby="security-settings-title" style={{ display: 'grid', gap: '10px' }}>
                <h3 id="security-settings-title" style={{ margin: 0, fontSize: '1rem' }}>Team &amp; security</h3>
                <p style={{ margin: 0, fontSize: '0.86rem' }}>
                  <strong>Authentication:</strong> {settings.authentication.status}; workspace-scoped access.
                </p>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>{settings.authentication.session_information}</p>
                <p className="muted" style={{ margin: 0, fontSize: '0.82rem' }}>{settings.authentication.password_management}</p>

                {memberNotice && (
                  <div className="alert alert-success" role="status">
                    <span>{memberNotice}</span>
                  </div>
                )}

                {members.length > 0 && (
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Member Email</th>
                          <th>Verified</th>
                          <th>Role</th>
                        </tr>
                      </thead>
                      <tbody>
                        {members.map((m) => (
                          <tr key={m.id}>
                            <td>{m.email}</td>
                            <td>
                              <span className={`badge ${m.email_verified ? 'badge-success' : 'badge-warning'}`}>
                                {m.email_verified ? 'Verified' : 'Unverified'}
                              </span>
                            </td>
                            <td>
                              <select
                                className="select"
                                aria-label={`Role for ${m.email}`}
                                value={m.role}
                                disabled={isReadOnly || memberSavingId === m.id}
                                onChange={(e) => void handleRoleChange(m.id, e.currentTarget.value)}
                              >
                                <option value="owner">owner</option>
                                <option value="admin">admin</option>
                                <option value="reviewer">reviewer</option>
                                <option value="viewer">viewer</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </fieldset>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-primary" type="submit" disabled={saving || isReadOnly}>
                <Save size={15} aria-hidden="true" />
                {saving ? 'Saving settings…' : 'Save settings'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
