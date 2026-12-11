export function ModuleSkeleton() {
  return (
    <div className="module-page" role="status" aria-label="Loading module">
      <div className="surface-card" style={{ display: 'grid', gap: '14px' }}>
        <div className="skeleton" style={{ width: '180px', height: '16px' }} />
        <div className="skeleton" style={{ width: '320px', height: '28px' }} />
        <div className="skeleton" style={{ width: '100%', height: '140px' }} />
      </div>
    </div>
  )
}
