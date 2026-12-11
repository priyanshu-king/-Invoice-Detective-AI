import React from 'react'
import { FileCheck2, ShieldAlert, UploadCloud, X } from 'lucide-react'
import { formatBytes } from '../../lib/format'
import type { PrivacyInfo } from '../../types/api'

type UploadModuleProps = {
  file: File | null
  busy: boolean
  error: string
  privacyInfo: PrivacyInfo | null
  uploadInputRef: React.RefObject<HTMLInputElement | null>
  onSelectFile: (file: File | undefined) => void
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}

export function UploadModule({
  file,
  busy,
  error,
  privacyInfo,
  uploadInputRef,
  onSelectFile,
  onSubmit,
}: UploadModuleProps) {
  const [dragActive, setDragActive] = React.useState(false)

  const maxMb = privacyInfo
    ? Math.floor(privacyInfo.max_file_size_bytes / (1024 * 1024))
    : 15

  return (
    <div className="module-page">
      <div className="upload-layout">
        <section className="surface-card" aria-labelledby="upload-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">01 / INGEST SOURCE DOCUMENT</p>
              <h2 id="upload-title">Bring in an invoice for audit</h2>
              <p className="muted">
                Accepted formats: PDF, PNG, JPG, JPEG up to {maxMb} MB. Exact file duplicates are automatically flagged.
              </p>
            </div>
          </div>

          {error && (
            <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
              <ShieldAlert size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={onSubmit} aria-busy={busy} style={{ display: 'grid', gap: '16px' }}>
            <label className="visually-hidden" htmlFor="invoice-file">Invoice file</label>
            <div
              className={`upload-dropzone${dragActive ? ' active' : ''}`}
              onDragOver={(event) => {
                event.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setDragActive(false)
                }
              }}
              onDrop={(event) => {
                event.preventDefault()
                setDragActive(false)
                onSelectFile(event.dataTransfer.files.item(0) ?? undefined)
              }}
            >
              <div className="upload-icon-ring" aria-hidden="true">
                <UploadCloud size={26} />
              </div>
              <div>
                <strong style={{ display: 'block', fontSize: '1rem' }}>
                  Drag &amp; drop an invoice file here
                </strong>
                <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>
                  or browse from your computer
                </p>
              </div>
              <input
                ref={uploadInputRef}
                id="invoice-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                aria-describedby="upload-help"
                onChange={(event) => onSelectFile(event.currentTarget.files?.[0])}
                style={{ maxWidth: '300px', fontSize: '0.84rem' }}
              />
              <p id="upload-help" className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
                Maximum file size: {maxMb} MB · Processed locally inside your workspace
              </p>
            </div>

            {file && (
              <div className="upload-file-chip" role="status">
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <FileCheck2 size={18} style={{ color: 'var(--accent-primary-ink)', flexShrink: 0 }} aria-hidden="true" />
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {file.name}
                    </strong>
                    <small className="muted">{formatBytes(file.size)}</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Clear selected file"
                  onClick={() => {
                    onSelectFile(undefined)
                    if (uploadInputRef.current) uploadInputRef.current.value = ''
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button className="btn btn-primary" type="submit" disabled={busy || !file}>
                {busy ? 'Uploading & auditing…' : 'Upload & run audit checks'}
              </button>
            </div>
          </form>
        </section>

        <aside className="surface-card" aria-label="Audit pipeline summary">
          <p className="eyebrow">AUDIT PIPELINE</p>
          <h3 style={{ margin: '0 0 14px', fontSize: '1.05rem' }}>What happens after upload</h3>
          <ol className="workflow-steps">
            <li>
              <span className="step-num">1</span>
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Hash &amp; vault storage</strong>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Computes SHA-256 fingerprint to catch exact file duplicates before storage.
                </span>
              </div>
            </li>
            <li>
              <span className="step-num">2</span>
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Local field extraction</strong>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Extracts vendor, invoice #, dates, GSTIN, totals, and line items locally without external AI leaks.
                </span>
              </div>
            </li>
            <li>
              <span className="step-num">3</span>
              <div>
                <strong style={{ display: 'block', fontSize: '0.88rem' }}>Deterministic audit rules</strong>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Verifies subtotal/tax/total arithmetic, line item sums, duplicate numbers, and opens the Review Workspace.
                </span>
              </div>
            </li>
          </ol>
        </aside>
      </div>
    </div>
  )
}
