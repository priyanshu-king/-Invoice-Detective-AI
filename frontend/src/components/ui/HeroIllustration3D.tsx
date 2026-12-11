import React from 'react'
import { ShieldCheck } from 'lucide-react'

type HeroIllustration3DProps = {
  variant?: 'auth' | 'compact'
  totalInvoices?: number
  pendingReviews?: number
}

export function HeroIllustration3D({
  variant = 'compact',
  totalInvoices,
  pendingReviews,
}: HeroIllustration3DProps) {
  const [tilt, setTilt] = React.useState({ x: 0, y: 0 })
  const [motionEnabled, setMotionEnabled] = React.useState(false)

  React.useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia?.('(pointer: fine)').matches
    setMotionEnabled(!reduced && Boolean(finePointer))
  }, [])

  function handleMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    if (!motionEnabled) return
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width - 0.5
    const py = (event.clientY - rect.top) / rect.height - 0.5
    setTilt({ x: -py * 8, y: px * 10 })
  }

  function resetTilt() {
    setTilt({ x: 0, y: 0 })
  }

  const labelLeft = variant === 'auth' ? 'Source & Checks' : 'Audit Ledger'
  const labelRight = variant === 'auth' ? 'Verified' : 'Workspace'
  const primaryCount = typeof totalInvoices === 'number' ? totalInvoices : 3
  const queueCount = typeof pendingReviews === 'number' ? pendingReviews : 0

  return (
    <div
      className="hero-3d-stage"
      onMouseMove={handleMouseMove}
      onMouseLeave={resetTilt}
      aria-hidden="true"
    >
      <div
        className="hero-3d-card"
        style={{
          transform: `rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`,
        }}
      >
        <div className="hero-3d-sheen" />
        <div className="hero-3d-head">
          <span>{labelLeft}</span>
          <span>{labelRight}</span>
        </div>
        <div className="hero-3d-rows">
          <div className="hero-3d-row">
            <span>Extraction</span>
            <div className="hero-3d-bar"><span style={{ width: '92%' }} /></div>
            <span className="mono">{variant === 'auth' ? '01' : primaryCount}</span>
          </div>
          <div className="hero-3d-row">
            <span>Arithmetic</span>
            <div className="hero-3d-bar"><span style={{ width: '78%' }} /></div>
            <span className="mono">{variant === 'auth' ? '02' : 'CHK'}</span>
          </div>
          <div className="hero-3d-row">
            <span>Review Queue</span>
            <div className="hero-3d-bar"><span style={{ width: queueCount > 0 ? '64%' : '100%' }} /></div>
            <span className="mono">{variant === 'auth' ? '03' : queueCount}</span>
          </div>
        </div>
        <div className="hero-3d-badge">
          <ShieldCheck size={16} />
          <span>{variant === 'auth' ? 'Evidence stays in view' : 'Human review in control'}</span>
        </div>
      </div>
    </div>
  )
}
