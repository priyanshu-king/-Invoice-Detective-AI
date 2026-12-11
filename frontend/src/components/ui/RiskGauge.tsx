export function RiskGauge({ score, size = 84 }: { score: number; size?: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)))
  const strokeWidth = 7
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference * (1 - clamped / 100)

  const strokeColor =
    clamped >= 70
      ? 'var(--status-danger-text)'
      : clamped >= 40
        ? 'var(--accent-champagne)'
        : 'var(--status-success-text)'

  return (
    <div className="risk-gauge-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 400ms ease' }}
        />
      </svg>
      <div className="risk-gauge-value">
        <strong>{clamped}</strong>
        <small>/100</small>
      </div>
    </div>
  )
}
