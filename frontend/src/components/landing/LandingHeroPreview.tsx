import React from 'react'
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  CopyCheck,
  FileSpreadsheet,
  LayoutDashboard,
} from 'lucide-react'
import { RiskGauge } from '../ui/RiskGauge'

type PreviewTabId = 'overview' | 'audit' | 'duplicates' | 'po'

const PREVIEW_TABS: { id: PreviewTabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'audit', label: 'Invoice Audit', icon: ClipboardCheck },
  { id: 'duplicates', label: 'Duplicates', icon: CopyCheck },
  { id: 'po', label: 'PO Matching', icon: FileSpreadsheet },
]

export function LandingHeroPreview() {
  const [activeTab, setActiveTab] = React.useState<PreviewTabId>('overview')
  const [tilt, setTilt] = React.useState({ x: 0, y: 0 })
  const [motionEnabled, setMotionEnabled] = React.useState(false)

  React.useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const fine = window.matchMedia?.('(pointer: fine)').matches
    setMotionEnabled(!reduced && Boolean(fine))
  }, [])

  function onMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (!motionEnabled) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width - 0.5
    const py = (event.clientY - rect.top) / rect.height - 0.5
    setTilt({ x: -py * 3.5, y: px * 4.5 })
  }

  return (
    <div className="landing-preview-wrap">
      <div className="landing-horizon-glow" aria-hidden="true" />
      <div
        className="landing-preview-stage"
        onMouseMove={onMouseMove}
        onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      >
        <div
          className="landing-preview-frame"
          style={{
            transform: `rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`,
          }}
        >
          <div className="landing-preview-bar">
            <div className="landing-preview-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>

            <div className="landing-preview-tabs" role="tablist" aria-label="Product preview views">
              {PREVIEW_TABS.map(({ id, label, icon: Icon }) => {
                const selected = activeTab === id
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={`landing-preview-tab${selected ? ' active' : ''}`}
                    onClick={() => setActiveTab(id)}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>

            <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
              Interactive Preview · Illustrative Sample
            </span>
          </div>

          <div className="landing-preview-body">
            <aside className="landing-preview-sidebar" aria-hidden="true">
              {PREVIEW_TABS.map(({ id, label, icon: Icon }) => (
                <div
                  key={id}
                  className={`landing-preview-side-item${activeTab === id ? ' active' : ''}`}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </div>
              ))}
              <div className="landing-preview-side-item">
                <BarChart3 size={15} />
                <span>Reports &amp; CSV</span>
              </div>
            </aside>

            <div className="landing-preview-canvas" role="tabpanel">
              {activeTab === 'overview' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
                    <div className="sub-card" style={{ padding: '12px 14px' }}>
                      <span className="muted" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                        Invoices Audited
                      </span>
                      <strong className="mono" style={{ display: 'block', fontSize: '1.35rem', marginTop: '4px' }}>
                        148
                      </strong>
                    </div>
                    <div className="sub-card" style={{ padding: '12px 14px' }}>
                      <span className="muted" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                        Audited Value
                      </span>
                      <strong className="mono" style={{ display: 'block', fontSize: '1.35rem', marginTop: '4px', color: '#34d399' }}>
                        ₹42,18,500
                      </strong>
                    </div>
                    <div className="sub-card" style={{ padding: '12px 14px' }}>
                      <span className="muted" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                        Pending Review
                      </span>
                      <strong className="mono" style={{ display: 'block', fontSize: '1.35rem', marginTop: '4px', color: '#fcd34d' }}>
                        7
                      </strong>
                    </div>
                    <div className="sub-card" style={{ padding: '12px 14px' }}>
                      <span className="muted" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                        Duplicates Blocked
                      </span>
                      <strong className="mono" style={{ display: 'block', fontSize: '1.35rem', marginTop: '4px', color: '#fca5a5' }}>
                        4
                      </strong>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '12px' }}>
                    <div className="sub-card" style={{ padding: '14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '0.8rem' }}>
                        <strong>Monthly Spend Trend</strong>
                        <span className="muted mono">INR</span>
                      </div>
                      <svg viewBox="0 0 320 90" width="100%" height="90" aria-hidden="true">
                        <defs>
                          <linearGradient id="lpArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10b981" stopOpacity="0.38" />
                            <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        <path
                          d="M0 72 C42 64, 70 46, 110 52 C152 58, 185 24, 225 32 C265 40, 290 14, 320 18 L320 90 L0 90 Z"
                          fill="url(#lpArea)"
                        />
                        <path
                          d="M0 72 C42 64, 70 46, 110 52 C152 58, 185 24, 225 32 C265 40, 290 14, 320 18"
                          fill="none"
                          stroke="#34d399"
                          strokeWidth="2.5"
                        />
                      </svg>
                    </div>

                    <div className="sub-card" style={{ padding: '14px', display: 'grid', gap: '9px' }}>
                      <strong style={{ fontSize: '0.8rem' }}>Recent Audit Signals</strong>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                        <span>Northwind Logistics · NW-2026-101</span>
                        <span className="badge badge-success">Approved</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                        <span>Apex Freight Co · INV-8842</span>
                        <span className="badge badge-warning">Needs review</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                        <span>Vanguard Cloud · VC-409</span>
                        <span className="badge badge-danger">Duplicate</span>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'audit' && (
                <div style={{ display: 'grid', gap: '14px' }}>
                  <div className="risk-card" style={{ padding: '14px 16px' }}>
                    <RiskGauge score={78} size={72} />
                    <div style={{ flex: 1, minWidth: '200px' }}>
                      <p className="eyebrow" style={{ marginBottom: '2px' }}>DETERMINISTIC RISK SIGNAL</p>
                      <strong style={{ display: 'block', fontSize: '1rem' }}>High Risk · Tax &amp; Subtotal Variance</strong>
                      <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
                        Extracted subtotal (₹25,000.00) + IGST (₹4,500.00) = ₹29,500.00 vs stated total ₹31,200.00 (+₹1,700.00 discrepancy).
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
                    <div className="sub-card" style={{ padding: '10px 12px' }}>
                      <small className="muted">Vendor</small>
                      <strong style={{ display: 'block', fontSize: '0.86rem' }}>Apex Freight Co</strong>
                    </div>
                    <div className="sub-card" style={{ padding: '10px 12px' }}>
                      <small className="muted">GSTIN Check</small>
                      <strong className="mono" style={{ display: 'block', fontSize: '0.86rem', color: '#34d399' }}>27AABCU9603R1ZM ✓</strong>
                    </div>
                    <div className="sub-card" style={{ padding: '10px 12px' }}>
                      <small className="muted">Extraction Confidence</small>
                      <strong style={{ display: 'block', fontSize: '0.86rem' }}>High · Local PyMuPDF</strong>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'duplicates' && (
                <div style={{ display: 'grid', gap: '12px' }}>
                  <div className="alert alert-warning" style={{ padding: '10px 14px' }}>
                    <AlertTriangle size={17} style={{ flexShrink: 0 }} aria-hidden="true" />
                    <span>96% Invoice Number &amp; Vendor Match detected against Invoice #41</span>
                  </div>
                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Incoming Invoice #48</th>
                          <th>Existing Record #41</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>Vendor</strong></td>
                          <td>Vanguard Cloud Pvt Ltd</td>
                          <td>Vanguard Cloud Pvt Ltd</td>
                        </tr>
                        <tr>
                          <td><strong>Invoice #</strong></td>
                          <td className="mono">VC-2026-409</td>
                          <td className="mono">VC-2026-409</td>
                        </tr>
                        <tr>
                          <td><strong>Total</strong></td>
                          <td className="mono">₹1,48,000.00</td>
                          <td className="mono">₹1,48,000.00</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'po' && (
                <div style={{ display: 'grid', gap: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <strong style={{ fontSize: '0.92rem' }}>PO-2026-104 vs Invoice #19</strong>
                    <span className="badge badge-info">Line-item verification</span>
                  </div>
                  <div className="table-container">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Check</th>
                          <th>PO vs Invoice</th>
                          <th>Outcome</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td><strong>Vendor &amp; Currency</strong></td>
                          <td className="mono">Northwind Logistics · INR</td>
                          <td><span className="badge badge-success"><CheckCircle2 size={12} /> Matched</span></td>
                        </tr>
                        <tr>
                          <td><strong>Cloud Audit Retainer</strong></td>
                          <td className="mono">Qty 2 vs 2 · ₹10,000 vs ₹10,000</td>
                          <td><span className="badge badge-success">Matched</span></td>
                        </tr>
                        <tr>
                          <td><strong>Compliance Check</strong></td>
                          <td className="mono">Qty 1 vs 2 · ₹5,000 vs ₹5,000</td>
                          <td><span className="badge badge-danger">Discrepancy</span></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
