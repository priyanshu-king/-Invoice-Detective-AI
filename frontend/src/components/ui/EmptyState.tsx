import React from 'react'

type EmptyStateProps = {
  icon?: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div
      style={{
        display: 'grid',
        justifyItems: 'center',
        textAlign: 'center',
        gap: '10px',
        padding: '36px 20px',
        borderRadius: '14px',
        border: '1px dashed var(--border-strong)',
        background: 'var(--bg-elevated)',
      }}
    >
      {icon && (
        <div
          style={{
            display: 'grid',
            placeItems: 'center',
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            background: 'var(--accent-primary-soft)',
            color: 'var(--accent-primary-ink)',
          }}
        >
          {icon}
        </div>
      )}
      <strong style={{ fontSize: '0.98rem', color: 'var(--text-primary)' }}>{title}</strong>
      <p className="muted" style={{ margin: 0, maxWidth: '46ch', fontSize: '0.86rem' }}>
        {description}
      </p>
      {action && <div style={{ marginTop: '4px' }}>{action}</div>}
    </div>
  )
}
