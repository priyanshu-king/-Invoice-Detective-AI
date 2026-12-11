import React from 'react'
import { Building2, Search } from 'lucide-react'
import { formatCurrency, formatDate } from '../../lib/format'
import type { VendorProfile, WorkspaceSettings } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { StatusBadge } from '../ui/StatusBadge'

type VendorIntelligenceModuleProps = {
  vendors: VendorProfile[]
  loading: boolean
  error: string
  settings: WorkspaceSettings | null
  onOpenInvoiceById: (invoiceId: number) => void
}

export function VendorIntelligenceModule({
  vendors,
  loading,
  error,
  settings,
  onOpenInvoiceById,
}: VendorIntelligenceModuleProps) {
  const [vendorSearch, setVendorSearch] = React.useState('')
  const [selectedName, setSelectedName] = React.useState('')

  React.useEffect(() => {
    if (!vendors.length) {
      setSelectedName('')
    } else if (!vendors.some((v) => v.name === selectedName)) {
      setSelectedName(vendors[0].name)
    }
  }, [vendors, selectedName])

  const filteredVendors = React.useMemo(
    () =>
      vendors.filter((v) =>
        v.name.toLocaleLowerCase().includes(vendorSearch.trim().toLocaleLowerCase()),
      ),
    [vendors, vendorSearch],
  )

  const selectedVendor = vendors.find((v) => v.name === selectedName) ?? null

  return (
    <div className="module-page">
      <section className="surface-card" aria-labelledby="vendor-intel-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">RECORDED INVOICE INTELLIGENCE</p>
            <h2 id="vendor-intel-heading">Vendor intelligence</h2>
            <p className="muted">
              Profiles derived strictly from saved invoice records in this workspace; no vendor details are fabricated.
            </p>
          </div>
          <span className="badge badge-neutral">{vendors.length} vendors</span>
        </div>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '16px' }}>
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="skeleton" style={{ height: '240px' }} />
        ) : vendors.length === 0 ? (
          <EmptyState
            icon={<Building2 size={20} />}
            title="No vendor profiles yet"
            description="Vendor profiles appear automatically once saved invoices include a vendor name."
          />
        ) : (
          <div className="vendor-grid">
            <div>
              <label className="field">
                <span className="field-label">Search vendors</span>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={15}
                    aria-hidden="true"
                    style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                  />
                  <input
                    className="input"
                    style={{ paddingLeft: '36px' }}
                    type="search"
                    value={vendorSearch}
                    onChange={(e) => setVendorSearch(e.currentTarget.value)}
                    placeholder="Filter vendor names…"
                  />
                </div>
              </label>

              {filteredVendors.length === 0 ? (
                <p className="muted" style={{ marginTop: '14px', fontSize: '0.86rem' }}>
                  No recorded vendors match this search.
                </p>
              ) : (
                <div className="vendor-directory-list" role="list" aria-label="Vendor directory">
                  {filteredVendors.map((vendor) => (
                    <button
                      key={vendor.name}
                      type="button"
                      className={`vendor-dir-btn${selectedName === vendor.name ? ' selected' : ''}`}
                      aria-pressed={selectedName === vendor.name}
                      onClick={() => setSelectedName(vendor.name)}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: 'block', fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {vendor.name}
                        </strong>
                        <small className="muted">
                          {vendor.invoice_count} {vendor.invoice_count === 1 ? 'invoice' : 'invoices'}
                        </small>
                      </div>
                      <span className="badge badge-neutral mono">{vendor.highest_risk_score}/100</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedVendor && (
              <div style={{ display: 'grid', gap: '16px', minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div>
                    <p className="eyebrow" style={{ marginBottom: '2px' }}>VENDOR PROFILE</p>
                    <h3 style={{ margin: 0, fontSize: '1.2rem' }}>{selectedVendor.name}</h3>
                  </div>
                  <StatusBadge value={selectedVendor.highest_risk_category.toLowerCase().includes('high') ? 'high' : 'low'} />
                </div>

                <div className="vendor-metrics-grid">
                  {selectedVendor.total_value_by_currency.map((value) => (
                    <article className="sub-card" key={value.currency}>
                      <span className="muted" style={{ fontSize: '0.76rem' }}>Total value · {value.currency}</span>
                      <strong className="mono" style={{ display: 'block', fontSize: '1.08rem', marginTop: '4px' }}>
                        {formatCurrency(value.amount, value.currency)}
                      </strong>
                    </article>
                  ))}
                  {selectedVendor.average_value_by_currency.map((value) => (
                    <article className="sub-card" key={`avg-${value.currency}`}>
                      <span className="muted" style={{ fontSize: '0.76rem' }}>Average invoice · {value.currency}</span>
                      <strong className="mono" style={{ display: 'block', fontSize: '1.08rem', marginTop: '4px' }}>
                        {formatCurrency(value.amount, value.currency)}
                      </strong>
                    </article>
                  ))}
                  <article className="sub-card">
                    <span className="muted" style={{ fontSize: '0.76rem' }}>Average risk signal</span>
                    <strong className="mono" style={{ display: 'block', fontSize: '1.08rem', marginTop: '4px' }}>
                      {selectedVendor.average_risk_score}/100
                    </strong>
                  </article>
                  <article className="sub-card">
                    <span className="muted" style={{ fontSize: '0.76rem' }}>Highest risk</span>
                    <strong style={{ display: 'block', fontSize: '1rem', marginTop: '4px' }}>
                      {selectedVendor.highest_risk_category} ({selectedVendor.highest_risk_score}/100)
                    </strong>
                    <small className="muted">{selectedVendor.risk_invoice_count} high/critical</small>
                  </article>
                  <article className="sub-card">
                    <span className="muted" style={{ fontSize: '0.76rem' }}>Duplicate matches</span>
                    <strong className="mono" style={{ display: 'block', fontSize: '1.08rem', marginTop: '4px' }}>
                      {selectedVendor.duplicate_matches}
                    </strong>
                  </article>
                  <article className="sub-card">
                    <span className="muted" style={{ fontSize: '0.76rem' }}>Audit findings</span>
                    <strong className="mono" style={{ display: 'block', fontSize: '1.08rem', marginTop: '4px' }}>
                      {Object.values(selectedVendor.findings_by_severity).reduce((sum, c) => sum + c, 0)}
                    </strong>
                  </article>
                </div>

                <div className="vendor-detail-grid">
                  <section className="sub-card">
                    <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem' }}>Invoice frequency</h4>
                    {selectedVendor.invoice_frequency.length === 0 ? (
                      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                        Invoice dates are not available for this vendor.
                      </p>
                    ) : (
                      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '6px', fontSize: '0.84rem' }}>
                        {selectedVendor.invoice_frequency.map((m) => (
                          <li key={m.month} style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span className="mono">{m.month}</span>
                            <strong>{m.count}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="sub-card">
                    <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem' }}>Unit price changes</h4>
                    {selectedVendor.price_changes.length === 0 ? (
                      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                        No unit price variations across matching line-item descriptions.
                      </p>
                    ) : (
                      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '8px', fontSize: '0.82rem' }}>
                        {selectedVendor.price_changes.map((change) => (
                          <li key={`${change.description}-${change.currency}`} style={{ display: 'grid', gap: '2px' }}>
                            <span>{change.description} · {change.currency}</span>
                            <strong className="mono">
                              {change.entries.map((e) => formatCurrency(e.unit_price, change.currency)).join(' → ')}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="sub-card">
                    <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem' }}>Recent audit findings</h4>
                    {selectedVendor.recent_findings.length === 0 ? (
                      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                        No audit findings recorded for this vendor.
                      </p>
                    ) : (
                      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '8px', fontSize: '0.82rem' }}>
                        {selectedVendor.recent_findings.map((finding, idx) => (
                          <li key={`${finding.invoice_id}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <span>{finding.title} · #{finding.invoice_id}</span>
                            <StatusBadge value={finding.severity} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="sub-card">
                    <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem' }}>Recent invoices</h4>
                    {selectedVendor.recent_invoices.length === 0 ? (
                      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>No invoice records.</p>
                    ) : (
                      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: '8px', fontSize: '0.82rem' }}>
                        {selectedVendor.recent_invoices.map((inv) => (
                          <li key={inv.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                            <button
                              type="button"
                              className="link-btn"
                              style={{ paddingLeft: 0 }}
                              onClick={() => onOpenInvoiceById(inv.id)}
                            >
                              {inv.invoice_number || `Invoice #${inv.id}`}
                              {' · '}
                              {inv.invoice_date ? formatDate(inv.invoice_date, settings?.date_format ?? 'YYYY-MM-DD') : 'No date'}
                            </button>
                            <strong className="mono">
                              {inv.total_amount == null ? '—' : formatCurrency(inv.total_amount, inv.currency)}
                            </strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                <p className="muted" style={{ margin: 0, fontSize: '0.78rem' }}>
                  {selectedVendor.risk_basis} Contact details and payment status are not stored in this build.
                </p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
