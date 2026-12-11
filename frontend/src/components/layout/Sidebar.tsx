import React from 'react'
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  CopyCheck,
  CreditCard,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react'
import type { AppRoute } from '../../types/api'

type SidebarProps = {
  activeRoute: AppRoute
  open: boolean
  pendingReviewCount: number
  duplicateCount: number
  isPlatformAdmin?: boolean
  sidebarRef: React.RefObject<HTMLElement | null>
  onClose: (restoreFocus?: boolean) => void
  onNavigate: (route: AppRoute) => void
}

type NavGroup = {
  label: string
  items: {
    route: AppRoute
    title: string
    icon: typeof LayoutDashboard
    badge?: number
  }[]
}

export function Sidebar({
  activeRoute,
  open,
  pendingReviewCount,
  duplicateCount,
  isPlatformAdmin = false,
  sidebarRef,
  onClose,
  onNavigate,
}: SidebarProps) {
  const groups: NavGroup[] = [
    {
      label: 'Core',
      items: [
        { route: 'overview', title: 'Overview', icon: LayoutDashboard },
        { route: 'upload', title: 'Upload Invoice', icon: UploadCloud },
        { route: 'invoices', title: 'Invoice History', icon: History },
        {
          route: 'review',
          title: 'Review Queue',
          icon: ClipboardCheck,
          badge: pendingReviewCount > 0 ? pendingReviewCount : undefined,
        },
      ],
    },
    {
      label: 'Audit & Controls',
      items: [
        {
          route: 'duplicates',
          title: 'Duplicate Checks',
          icon: CopyCheck,
          badge: duplicateCount > 0 ? duplicateCount : undefined,
        },
        { route: 'purchase-orders', title: 'Purchase Orders', icon: FileSpreadsheet },
        { route: 'vendor-intelligence', title: 'Vendor Intelligence', icon: Building2 },
      ],
    },
    {
      label: 'Reporting & Workspace',
      items: [
        { route: 'reports', title: 'Reports & Exports', icon: BarChart3 },
        { route: 'billing', title: 'Billing & Plans', icon: CreditCard },
        { route: 'privacy', title: 'Data & Privacy', icon: ShieldCheck },
        { route: 'settings', title: 'Settings', icon: Settings },
        ...(isPlatformAdmin
          ? [{ route: 'admin' as AppRoute, title: 'Owner Admin', icon: ShieldAlert }]
          : []),
      ],
    },
  ]

  return (
    <>
      {open && (
        <button
          className="nav-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => onClose(true)}
        />
      )}
      <aside
        ref={sidebarRef}
        className={`sidebar${open ? ' sidebar-open' : ''}`}
        id="workspace-sidebar"
        aria-label="Workspace navigation"
      >
        <a
          className="brand-lockup"
          href="#overview"
          onClick={(event) => {
            event.preventDefault()
            onNavigate('overview')
            onClose()
          }}
        >
          <span className="brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2.5 20 5.5v6.5c0 5.2-3.4 9.2-8 10.8-4.6-1.6-8-5.6-8-10.8V5.5l8-3Z" />
              <path d="m8.5 12.2 2.3 2.3 4.8-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="brand-copy">
            <strong>Invoice <em>Detective</em></strong>
            <small>Intelligent Invoice Audit Platform</small>
          </span>
        </a>

        <button className="sidebar-close" type="button" onClick={() => onClose(true)}>
          <X size={15} style={{ marginRight: '6px' }} aria-hidden="true" />
          Close menu
        </button>

        <nav className="sidebar-nav-groups" aria-label="Primary modules">
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-caption">{group.label}</p>
              {group.items.map(({ route, title, icon: Icon, badge }) => {
                const isActive = activeRoute === route
                return (
                  <a
                    key={route}
                    className={`nav-link${isActive ? ' active' : ''}`}
                    href={`#${route}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(event) => {
                      event.preventDefault()
                      onNavigate(route)
                      onClose()
                    }}
                  >
                    <span className="nav-link-inner">
                      <Icon size={17} aria-hidden="true" />
                      <span>{title}</span>
                    </span>
                    {badge !== undefined && <span className="nav-badge">{badge}</span>}
                  </a>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-note">
          <span className="live-dot" aria-hidden="true" />
          <div>
            <strong>Workspace isolated</strong>
            <small>Tenant-scoped data &amp; file vault</small>
          </div>
        </div>
      </aside>
    </>
  )
}
