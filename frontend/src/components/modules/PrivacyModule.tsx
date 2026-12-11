import React from 'react'
import { Download, ShieldCheck, Trash2 } from 'lucide-react'
import { request } from '../../lib/api'
import { formatBytes } from '../../lib/format'
import type { AppRoute, PrivacyInfo } from '../../types/api'

type PrivacyModuleProps = {
  privacyInfo: PrivacyInfo | null
  workspaceName?: string
  userRole?: string
  error: string
  exportError: string
  onDownloadExport: (path: string, filename: string, label: string) => void
  onNavigate: (route: AppRoute) => void
  onWorkspaceDeleted?: () => void
}

export function PrivacyModule({
  privacyInfo,
  workspaceName = '',
  userRole = 'member',
  error,
  exportError,
  onDownloadExport,
  onNavigate,
  onWorkspaceDeleted,
}: PrivacyModuleProps) {
  const [confirmName, setConfirmName] = React.useState('')
  const [deleting, setDeleting] = React.useState(false)
  const [deleteError, setDeleteError] = React.useState('')

  async function handleDeleteWorkspace(event: React.FormEvent) {
    event.preventDefault()
    if (!workspaceName || confirmName.trim() !== workspaceName) return
    setDeleting(true)
    setDeleteError('')
    try {
      await request('/workspace', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm_workspace_name: confirmName.trim() }),
      })
      onWorkspaceDeleted?.()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to delete workspace.')
    } finally {
      setDeleting(false)
    }
  }
  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="privacy-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">LOCAL DATA MANAGEMENT</p>
            <h2 id="privacy-heading">Privacy &amp; storage</h2>
            <p className="muted">
              Workspace records, uploaded documents, and exports are strictly scoped to the signed-in account.
            </p>
          </div>
          <span className="badge badge-success">
            <ShieldCheck size={13} aria-hidden="true" />
            Local-first vault
          </span>
        </div>

        {error ? (
          <div className="alert alert-error" role="alert">
            <span>Data privacy request failed: {error}</span>
          </div>
        ) : !privacyInfo ? (
          <div className="skeleton" style={{ height: '240px' }} />
        ) : (
          <div style={{ display: 'grid', gap: '18px' }}>
            <dl className="privacy-dl">
              <div>
                <dt>Stored data</dt>
                <dd>{privacyInfo.data_stored.join(', ')}</dd>
              </div>
              <div>
                <dt>Workspace records</dt>
                <dd className="mono">
                  {privacyInfo.workspace_data.invoice_count} invoices · {privacyInfo.workspace_data.finding_count} findings
                </dd>
              </div>
              <div>
                <dt>Accepted files</dt>
                <dd>
                  {privacyInfo.file_types_accepted.join(', ')} · up to{' '}
                  {Math.floor(privacyInfo.max_file_size_bytes / (1024 * 1024))} MB
                </dd>
              </div>
              <div>
                <dt>Storage location</dt>
                <dd className="mono" style={{ fontSize: '0.8rem' }}>{privacyInfo.storage_location}</dd>
              </div>
              <div>
                <dt>Local storage inventory</dt>
                <dd>
                  Database: {privacyInfo.database.status} ({formatBytes(privacyInfo.database.size_bytes)}) ·
                  Uploads: {privacyInfo.uploads.file_count} files ({formatBytes(privacyInfo.uploads.size_bytes)}) ·
                  Reports: {privacyInfo.reports.file_count} files
                </dd>
              </div>
              <div>
                <dt>Retention</dt>
                <dd>{privacyInfo.data_retention}</dd>
              </div>
              <div>
                <dt>Third-party sharing</dt>
                <dd>{privacyInfo.third_party_sharing}</dd>
              </div>
              <div>
                <dt>Extraction services</dt>
                <dd>{privacyInfo.external_ai_services}</dd>
              </div>
              <div>
                <dt>Workspace isolation</dt>
                <dd>
                  {privacyInfo.authentication.scope}. Password hashing: {privacyInfo.authentication.password_hashing}; sessions expire after{' '}
                  {privacyInfo.authentication.session_lifetime_hours} hours.
                </dd>
              </div>
              <div>
                <dt>Security limitations</dt>
                <dd>
                  Email verification: {privacyInfo.authentication.email_verification_enabled ? 'enabled' : 'not configured'}.
                  Rate limiting: {privacyInfo.authentication.rate_limiting_enabled ? 'enabled' : 'not configured'}.
                </dd>
              </div>
            </dl>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() =>
                  onDownloadExport(
                    privacyInfo.data_management.invoice_metadata_export.replace(/^\/api/, ''),
                    'invoice-metadata.csv',
                    'Invoice metadata export',
                  )
                }
              >
                <Download size={15} aria-hidden="true" />
                Export invoice metadata CSV
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() =>
                  onDownloadExport(
                    privacyInfo.data_management.audit_findings_export.replace(/^\/api/, ''),
                    'audit-findings.csv',
                    'Audit findings export',
                  )
                }
              >
                <Download size={15} aria-hidden="true" />
                Export audit findings CSV
              </button>
              <a
                className="btn btn-primary"
                href="#invoices"
                onClick={(e) => {
                  e.preventDefault()
                  onNavigate('invoices')
                }}
              >
                Manage invoice records
              </a>
            </div>

            {exportError && (
              <div className="alert alert-error" role="alert">
                <span>Export failed: {exportError}</span>
              </div>
            )}

            <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              {privacyInfo.data_management.invoice_deletion}
            </p>

            <div className="alert alert-info">
              <span>
                Tenant-isolated storage: authentication, workspace scoping, email verification, and request rate limiting are enforced across workspace records and uploaded files.
              </span>
            </div>

            {userRole === 'owner' && workspaceName && (
              <section
                className="sub-card"
                aria-labelledby="danger-zone-title"
                style={{
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                  display: 'grid',
                  gap: '12px',
                  marginTop: '6px',
                }}
              >
                <h3 id="danger-zone-title" style={{ margin: 0, fontSize: '1rem', color: 'var(--status-danger-text)' }}>
                  Delete workspace permanently
                </h3>
                <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                  This removes all uploaded invoice files, extracted line items, purchase orders, audit findings, and user memberships for{' '}
                  <strong className="mono">{workspaceName}</strong>. Export CSV records first if needed.
                </p>
                {deleteError && (
                  <div className="alert alert-error" role="alert">
                    <span>{deleteError}</span>
                  </div>
                )}
                <form
                  onSubmit={(e) => void handleDeleteWorkspace(e)}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}
                >
                  <label className="field" style={{ flex: '1 1 240px' }}>
                    <span className="field-label">Type workspace name ({workspaceName}) to confirm</span>
                    <input
                      className="input"
                      value={confirmName}
                      onChange={(e) => setConfirmName(e.currentTarget.value)}
                      placeholder={workspaceName}
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn btn-danger"
                    disabled={deleting || confirmName.trim() !== workspaceName}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    {deleting ? 'Deleting workspace…' : 'Delete Workspace'}
                  </button>
                </form>
              </section>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
