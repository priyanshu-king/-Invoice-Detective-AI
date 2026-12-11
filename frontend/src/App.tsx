import React from 'react'
import { AuthScreen } from './components/auth/AuthScreen'
import { AboutPage } from './components/landing/AboutPage'
import { ContactPage } from './components/landing/ContactPage'
import { LandingPage } from './components/landing/LandingPage'
import { LegalPages } from './components/landing/LegalPages'
import { Sidebar } from './components/layout/Sidebar'
import { Topbar } from './components/layout/Topbar'
import { AdminModule } from './components/modules/AdminModule'
import { BillingModule } from './components/modules/BillingModule'
import { DuplicatesModule } from './components/modules/DuplicatesModule'
import { InvoiceHistoryModule } from './components/modules/InvoiceHistoryModule'
import { AboutModule, ContactModule, HelpModule } from './components/modules/InfoPagesModule'
import { OverviewModule } from './components/modules/OverviewModule'
import { PrivacyModule } from './components/modules/PrivacyModule'
import { PurchaseOrdersModule, type PurchaseOrderSavePayload } from './components/modules/PurchaseOrdersModule'
import { ReportsModule } from './components/modules/ReportsModule'
import { ReviewQueueModule } from './components/modules/ReviewQueueModule'
import { SettingsModule, type SettingsUpdatePayload } from './components/modules/SettingsModule'
import { UploadModule } from './components/modules/UploadModule'
import { VendorIntelligenceModule } from './components/modules/VendorIntelligenceModule'
import { AmbientBackground } from './components/ui/AmbientBackground'
import { ToastContainer } from './components/ui/ToastContainer'
import { useTheme } from './context/ThemeContext'
import { useToast } from './context/ToastContext'
import { API_BASE, AUTH_TOKEN_KEY, request, requestFile, saveBlob } from './lib/api'
import {
  type AuthHashMode,
  type PublicLegalRoute,
  isAboutRoute,
  isPublicLandingHash,
  parseAuthHashMode,
  parseHashParam,
  parseHashRoute,
  parseHashToken,
  parsePublicLegalRoute,
} from './lib/routing'
import {
  type AppRoute,
  type AuthResponse,
  type Dashboard,
  type DuplicateComparison,
  type DuplicateDetection,
  type Invoice,
  type InvoiceActivityEntry,
  type PrivacyInfo,
  type PurchaseOrder,
  type PurchaseOrderComparison,
  type ReportData,
  type UserProfile,
  type VendorProfile,
  type WorkspaceSettings,
} from './types/api'

export function App() {
  const { syncFromServer } = useTheme()
  const { pushToast } = useToast()

  const [authToken, setAuthToken] = React.useState<string | null>(() => sessionStorage.getItem(AUTH_TOKEN_KEY))
  const [authChecking, setAuthChecking] = React.useState(() => Boolean(sessionStorage.getItem(AUTH_TOKEN_KEY)))
  const [profile, setProfile] = React.useState<UserProfile | null>(null)
  const [rawHash, setRawHash] = React.useState<string>(() => window.location.hash)
  const [pathname, setPathname] = React.useState<string>(() => window.location.pathname)
  const [authMode, setAuthMode] = React.useState<AuthHashMode>(() => parseAuthHashMode(window.location.hash) ?? 'login')
  const [authEmail, setAuthEmail] = React.useState('')
  const [authPassword, setAuthPassword] = React.useState('')
  const [workspaceName, setWorkspaceName] = React.useState('My workspace')

  const [activeRoute, setActiveRoute] = React.useState<AppRoute>(() => parseHashRoute(window.location.hash))
  const [navigationOpen, setNavigationOpen] = React.useState(false)
  const [status, setStatus] = React.useState('Connecting…')
  const [loading, setLoading] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  const [dashboard, setDashboard] = React.useState<Dashboard | null>(null)
  const [invoices, setInvoices] = React.useState<Invoice[]>([])
  const [invoiceTotal, setInvoiceTotal] = React.useState(0)
  const [loadingMore, setLoadingMore] = React.useState(false)
  const [reviewQueueInvoices, setReviewQueueInvoices] = React.useState<Invoice[]>([])
  const [reviewQueueTotal, setReviewQueueTotal] = React.useState(0)
  const [reviewQueueError, setReviewQueueError] = React.useState('')

  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [focusedInvoice, setFocusedInvoice] = React.useState<Invoice | null>(null)
  const [sourceFileUrl, setSourceFileUrl] = React.useState<string | null>(null)
  const [sourceFileError, setSourceFileError] = React.useState('')
  const [activityEntries, setActivityEntries] = React.useState<InvoiceActivityEntry[]>([])
  const [activityLoading, setActivityLoading] = React.useState(false)
  const [activityError, setActivityError] = React.useState('')

  const [file, setFile] = React.useState<File | null>(null)
  const [searchText, setSearchText] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [reviewStatusFilter, setReviewStatusFilter] = React.useState('')

  const [duplicateDetections, setDuplicateDetections] = React.useState<DuplicateDetection[]>([])
  const [duplicateError, setDuplicateError] = React.useState('')
  const [comparison, setComparison] = React.useState<DuplicateComparison | null>(null)
  const [comparisonLoadingId, setComparisonLoadingId] = React.useState<number | null>(null)
  const [comparisonError, setComparisonError] = React.useState('')

  const [purchaseOrders, setPurchaseOrders] = React.useState<PurchaseOrder[]>([])
  const [purchaseOrdersLoading, setPurchaseOrdersLoading] = React.useState(false)
  const [purchaseOrderError, setPurchaseOrderError] = React.useState('')
  const [purchaseOrderSaving, setPurchaseOrderSaving] = React.useState(false)
  const [purchaseOrderComparison, setPurchaseOrderComparison] = React.useState<PurchaseOrderComparison | null>(null)

  const [vendors, setVendors] = React.useState<VendorProfile[]>([])
  const [vendorsLoading, setVendorsLoading] = React.useState(false)
  const [vendorError, setVendorError] = React.useState('')

  const [reportData, setReportData] = React.useState<ReportData | null>(null)
  const [reportsLoading, setReportsLoading] = React.useState(false)
  const [reportsError, setReportsError] = React.useState('')
  const [reportDateFrom, setReportDateFrom] = React.useState('')
  const [reportDateTo, setReportDateTo] = React.useState('')
  const [reportVendor, setReportVendor] = React.useState('')
  const [reportCurrency, setReportCurrency] = React.useState('')
  const [reportReviewStatus, setReportReviewStatus] = React.useState('')
  const [reportType, setReportType] = React.useState('invoice_summary')

  const [privacyInfo, setPrivacyInfo] = React.useState<PrivacyInfo | null>(null)
  const [privacyError, setPrivacyError] = React.useState('')
  const [privacyExportError, setPrivacyExportError] = React.useState('')

  const [settings, setSettings] = React.useState<WorkspaceSettings | null>(null)
  const [settingsError, setSettingsError] = React.useState('')
  const [settingsSaving, setSettingsSaving] = React.useState(false)

  const uploadInput = React.useRef<HTMLInputElement>(null)
  const navigationToggle = React.useRef<HTMLButtonElement>(null)
  const sidebar = React.useRef<HTMLElement>(null)
  const mainRef = React.useRef<HTMLElement>(null)

  const navigate = React.useCallback((route: AppRoute) => {
    const nextHash = `#${route}`
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', `/${nextHash}`)
      setPathname('/')
      setRawHash(nextHash)
      setActiveRoute(route)
    } else if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    } else {
      setRawHash(nextHash)
      setActiveRoute(route)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const openAuthScreen = React.useCallback((mode: 'login' | 'register') => {
    setAuthMode(mode)
    setError('')
    const nextHash = `#${mode}`
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', `/${nextHash}`)
      setPathname('/')
      setRawHash(nextHash)
    } else if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    } else {
      setRawHash(nextHash)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const openLanding = React.useCallback((sectionId?: string) => {
    const nextHash = sectionId ? `#${sectionId}` : '#landing'
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', `/${nextHash}`)
      setPathname('/')
      setRawHash(nextHash)
    } else if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    } else {
      setRawHash(nextHash)
    }
    if (sectionId) {
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 40)
      })
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  const openAbout = React.useCallback(() => {
    const nextHash = '#about'
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    } else {
      setRawHash(nextHash)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const openPublicPage = React.useCallback((route: PublicLegalRoute, query?: string) => {
    const nextHash = query ? `#${route}?${query}` : `#${route}`
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', `/${nextHash}`)
      setPathname('/')
      setRawHash(nextHash)
    } else if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    } else {
      setRawHash(nextHash)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  React.useEffect(() => {
    const syncLocation = () => {
      const nextHash = window.location.hash
      setPathname(window.location.pathname)
      setRawHash(nextHash)
      const explicitAuth = parseAuthHashMode(nextHash)
      if (explicitAuth) setAuthMode(explicitAuth)
      setActiveRoute(parseHashRoute(nextHash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', syncLocation)
    window.addEventListener('popstate', syncLocation)
    return () => {
      window.removeEventListener('hashchange', syncLocation)
      window.removeEventListener('popstate', syncLocation)
    }
  }, [])

  const closeNavigation = React.useCallback((restoreFocus = false) => {
    setNavigationOpen(false)
    if (restoreFocus) navigationToggle.current?.focus()
  }, [])

  React.useEffect(() => {
    if (!navigationOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeNavigation(true)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(
        sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [],
      )
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.body.style.overflow = 'hidden'
    sidebar.current?.querySelector<HTMLAnchorElement>('.nav-link')?.focus()
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [navigationOpen, closeNavigation])

  const loadAuxiliaryModules = React.useCallback(async () => {
    request<VendorProfile[]>('/vendors')
      .then((items) => {
        setVendors(items)
        setVendorError('')
      })
      .catch((reason) => setVendorError(reason instanceof Error ? reason.message : String(reason)))

    request<ReportData>('/reports/summary')
      .then((data) => {
        setReportData(data)
        setReportsError('')
      })
      .catch((reason) => setReportsError(reason instanceof Error ? reason.message : String(reason)))

    request<PrivacyInfo>('/privacy')
      .then((info) => {
        setPrivacyInfo(info)
        setPrivacyError('')
      })
      .catch((reason) => setPrivacyError(reason instanceof Error ? reason.message : String(reason)))
  }, [])

  const refresh = React.useCallback(async (resetFilters = false) => {
    setLoading(true)
    setError('')
    setReviewQueueError('')
    try {
      const params = new URLSearchParams({ page: '1', page_size: '100' })
      if (!resetFilters && search) params.set('search', search)
      if (!resetFilters && reviewStatusFilter) params.set('review_status', reviewStatusFilter)

      const [stats, list] = await Promise.all([
        request<Dashboard>('/dashboard'),
        request<{ items: Invoice[]; total: number }>(`/invoices?${params.toString()}`),
      ])
      setDashboard(stats)
      setInvoices(list.items)
      setFocusedInvoice((current) =>
        current ? list.items.find((inv) => inv.id === current.id) ?? current : null,
      )
      setInvoiceTotal(list.total)

      try {
        const queue = await request<{ items: Invoice[]; total: number }>(
          '/invoices?review_status=needs_review&page=1&page_size=100',
        )
        setReviewQueueInvoices(queue.items)
        setReviewQueueTotal(queue.total)
      } catch (reason) {
        setReviewQueueError(reason instanceof Error ? reason.message : String(reason))
      }

      setStatus(`Healthy · ${stats.total_invoices} invoices`)

      try {
        setDuplicateDetections(await request<DuplicateDetection[]>('/duplicate-detections?limit=100'))
        setDuplicateError('')
      } catch (reason) {
        setDuplicateError(reason instanceof Error ? reason.message : String(reason))
      }

      void loadAuxiliaryModules()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(message)
      setStatus('Backend unavailable')
    } finally {
      setLoading(false)
    }
  }, [search, reviewStatusFilter, loadAuxiliaryModules])

  React.useEffect(() => {
    const handleUnauthorized = () => setAuthToken(null)
    window.addEventListener('invoice-detective-unauthorized', handleUnauthorized)
    return () => window.removeEventListener('invoice-detective-unauthorized', handleUnauthorized)
  }, [])

  const refreshSessionProfile = React.useCallback(async () => {
    if (!authToken) return
    const session = await request<{
      user: {
        email: string
        role: string
        email_verified?: boolean
        is_platform_admin?: boolean
      }
      workspace: {
        name: string
        plan_code?: string
        subscription_status?: string
      }
    }>('/auth/me')
    setProfile({
      email: session.user.email,
      role: session.user.role,
      workspaceName: session.workspace.name,
      emailVerified: Boolean(session.user.email_verified),
      isPlatformAdmin: Boolean(session.user.is_platform_admin),
      planCode: session.workspace.plan_code ?? 'free',
      subscriptionStatus: session.workspace.subscription_status ?? 'active',
    })
  }, [authToken])

  React.useEffect(() => {
    let active = true
    if (!authToken) {
      setAuthChecking(false)
      return () => { active = false }
    }
    refreshSessionProfile()
      .catch(() => {
        if (active) {
          sessionStorage.removeItem(AUTH_TOKEN_KEY)
          setAuthToken(null)
        }
      })
      .finally(() => {
        if (active) setAuthChecking(false)
      })
    return () => { active = false }
  }, [authToken, refreshSessionProfile])

  React.useEffect(() => {
    if (!authToken || authChecking) {
      setLoading(false)
      return
    }
    void refresh()
  }, [authToken, authChecking, refresh])

  React.useEffect(() => {
    if (!authToken || authChecking) {
      setSettings(null)
      setPurchaseOrders([])
      return
    }

    let active = true
    request<WorkspaceSettings>('/settings')
      .then((value) => {
        if (!active) return
        setSettings(value)
        syncFromServer(value.appearance)
      })
      .catch((reason) => {
        if (active) setSettingsError(reason instanceof Error ? reason.message : String(reason))
      })

    setPurchaseOrdersLoading(true)
    request<PurchaseOrder[]>('/purchase-orders')
      .then((orders) => {
        if (active) setPurchaseOrders(orders)
      })
      .catch((reason) => {
        if (active) setPurchaseOrderError(reason instanceof Error ? reason.message : String(reason))
      })
      .finally(() => {
        if (active) setPurchaseOrdersLoading(false)
      })

    setVendorsLoading(true)
    request<VendorProfile[]>('/vendors')
      .then((items) => {
        if (active) setVendors(items)
      })
      .catch((reason) => {
        if (active) setVendorError(reason instanceof Error ? reason.message : String(reason))
      })
      .finally(() => {
        if (active) setVendorsLoading(false)
      })

    setReportsLoading(true)
    request<ReportData>('/reports/summary')
      .then((data) => {
        if (active) setReportData(data)
      })
      .catch((reason) => {
        if (active) setReportsError(reason instanceof Error ? reason.message : String(reason))
      })
      .finally(() => {
        if (active) setReportsLoading(false)
      })

    return () => { active = false }
  }, [authToken, authChecking, syncFromServer])

  const selected = focusedInvoice?.id === selectedId
    ? focusedInvoice
    : invoices.find((inv) => inv.id === selectedId) ?? null

  const refreshActivity = React.useCallback(async (invoiceId: number) => {
    setActivityLoading(true)
    setActivityError('')
    try {
      const result = await request<{ items: InvoiceActivityEntry[] }>(`/invoices/${invoiceId}/activity`)
      setActivityEntries(result.items)
    } catch (reason) {
      setActivityError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setActivityLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    setSourceFileUrl(null)
    setSourceFileError('')
    if (!selected || !authToken || authChecking) return

    requestFile(`/invoices/${selected.id}/file`)
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setSourceFileUrl(objectUrl)
      })
      .catch((reason) => {
        if (active) setSourceFileError(reason instanceof Error ? reason.message : String(reason))
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selected?.id, authToken, authChecking])

  React.useEffect(() => {
    setActivityEntries([])
    setActivityError('')
    if (!selected || !authToken || authChecking) {
      setActivityLoading(false)
      return
    }
    void refreshActivity(selected.id)
  }, [selected?.id, authToken, authChecking, refreshActivity])

  const openInvoiceReview = React.useCallback((invoice: Invoice) => {
    setFocusedInvoice(invoice)
    setSelectedId(invoice.id)
    navigate('review')
  }, [navigate])

  const openInvoiceById = React.useCallback(async (invoiceId: number) => {
    const existing = invoices.find((inv) => inv.id === invoiceId)
    if (existing) {
      openInvoiceReview(existing)
      return
    }
    try {
      const fetched = await request<Invoice>(`/invoices/${invoiceId}`)
      openInvoiceReview(fetched)
    } catch (reason) {
      pushToast('error', 'Could not open invoice', reason instanceof Error ? reason.message : String(reason))
    }
  }, [invoices, openInvoiceReview, pushToast])

  async function authenticate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const registering = authMode === 'register'
    try {
      const session = await request<AuthResponse>(registering ? '/auth/register' : '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          registering
            ? { email: authEmail, password: authPassword, workspace_name: workspaceName }
            : { email: authEmail, password: authPassword },
        ),
      })
      sessionStorage.setItem(AUTH_TOKEN_KEY, session.access_token)
      setAuthToken(session.access_token)
      setProfile({
        email: session.user.email,
        role: session.user.role,
        workspaceName: session.workspace.name,
        emailVerified: Boolean(session.user.email_verified),
        isPlatformAdmin: Boolean(session.user.is_platform_admin),
        planCode: session.workspace.plan_code ?? 'free',
        subscriptionStatus: session.workspace.subscription_status ?? 'active',
      })
      setAuthPassword('')
      setError('')
      if (isPublicLandingHash(window.location.hash) || parseAuthHashMode(window.location.hash)) {
        navigate('overview')
      }
      pushToast('success', `Signed in to ${session.workspace.name}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    let logoutError = ''
    try {
      await request('/auth/logout', { method: 'POST' })
    } catch (reason) {
      logoutError = reason instanceof Error ? reason.message : String(reason)
    }
    sessionStorage.removeItem(AUTH_TOKEN_KEY)
    setAuthToken(null)
    setProfile(null)
    closeNavigation()
    setDashboard(null)
    setInvoices([])
    setInvoiceTotal(0)
    setSelectedId(null)
    setFocusedInvoice(null)
    setPrivacyInfo(null)
    setPurchaseOrders([])
    setPurchaseOrderComparison(null)
    if (logoutError) {
      pushToast('error', 'Signed out locally', `Server could not revoke session: ${logoutError}`)
    } else {
      pushToast('info', 'Signed out')
    }
  }

  function selectInvoiceFile(candidate: File | undefined) {
    setError('')
    if (!candidate) {
      setFile(null)
      return
    }
    const extension = candidate.name.toLowerCase().slice(candidate.name.lastIndexOf('.'))
    const expectedMime: Record<string, string> = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
    }
    if (!expectedMime[extension]) {
      setFile(null)
      setError('Unsupported invoice file. Choose a PDF, PNG, JPG, or JPEG document.')
      if (uploadInput.current) uploadInput.current.value = ''
      return
    }
    if (candidate.type && candidate.type !== expectedMime[extension]) {
      setFile(null)
      setError('The selected file type does not match its filename.')
      if (uploadInput.current) uploadInput.current.value = ''
      return
    }
    if (privacyInfo && candidate.size > privacyInfo.max_file_size_bytes) {
      setFile(null)
      setError(`The selected file exceeds the ${Math.floor(privacyInfo.max_file_size_bytes / (1024 * 1024))} MB limit.`)
      if (uploadInput.current) uploadInput.current.value = ''
      return
    }
    setFile(candidate)
  }

  async function uploadInvoice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) {
      setError('Choose a PDF, PNG, or JPEG invoice before uploading.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      const uploaded = await request<Invoice>('/invoices/upload', {
        method: 'POST',
        body: formData,
      })
      setFocusedInvoice(uploaded)
      setSelectedId(uploaded.id)
      setSearchText('')
      setSearch('')
      setReviewStatusFilter('')
      setFile(null)
      if (uploadInput.current) uploadInput.current.value = ''
      pushToast(
        uploaded.processing_error ? 'info' : 'success',
        uploaded.processing_error ? 'Invoice saved with extraction warning' : 'Invoice uploaded & audited',
        uploaded.processing_error || `${uploaded.original_filename} is ready for review.`,
      )
      await refresh(true)
      navigate('review')
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason)
      setError(msg)
      pushToast('error', 'Upload failed', msg)
      void refresh()
    } finally {
      setBusy(false)
    }
  }

  async function loadMoreInvoices() {
    setLoadingMore(true)
    setError('')
    try {
      const page = Math.floor(invoices.length / 100) + 1
      const params = new URLSearchParams({ page: String(page), page_size: '100' })
      if (search) params.set('search', search)
      if (reviewStatusFilter) params.set('review_status', reviewStatusFilter)
      const list = await request<{ items: Invoice[]; total: number }>(`/invoices?${params.toString()}`)
      setInvoices((current) => [...current, ...list.items])
      setInvoiceTotal(list.total)
    } catch (reason) {
      pushToast('error', 'Could not load invoices', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setLoadingMore(false)
    }
  }

  async function saveInvoice(invoiceId: number, payload: Record<string, unknown>) {
    setBusy(true)
    setError('')
    try {
      const updated = await request<Invoice>(`/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      setFocusedInvoice(updated)
      pushToast('success', 'Corrections saved', 'Deterministic audit checks were rerun.')
      await Promise.all([refresh(), refreshActivity(invoiceId)])
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason)
      setError(msg)
      pushToast('error', 'Could not save corrections', msg)
    } finally {
      setBusy(false)
    }
  }

  async function decideInvoice(invoice: Invoice, decision: 'approved' | 'rejected', reviewNote: string) {
    setBusy(true)
    setError('')
    try {
      const updated = await request<Invoice>(`/invoices/${invoice.id}/review-decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, review_note: reviewNote.trim() || null }),
      })
      setFocusedInvoice(updated)
      pushToast('success', `Invoice ${decision}`, 'Decision saved to activity history.')
      await Promise.all([refresh(), refreshActivity(invoice.id)])
    } catch (reason) {
      pushToast('error', 'Decision failed', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function retryExtraction(invoice: Invoice) {
    setBusy(true)
    try {
      const retried = await request<Invoice>(`/invoices/${invoice.id}/retry-extraction`, { method: 'POST' })
      setFocusedInvoice(retried)
      pushToast(
        retried.processing_status === 'completed' ? 'success' : 'error',
        retried.processing_status === 'completed' ? 'Extraction completed' : 'Extraction retry failed',
        retried.processing_error ?? 'Verify extracted fields against the source.',
      )
      await Promise.all([refresh(), refreshActivity(invoice.id)])
    } catch (reason) {
      pushToast('error', 'Retry failed', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function deleteInvoice(invoice: Invoice) {
    setBusy(true)
    try {
      await request(`/invoices/${invoice.id}`, { method: 'DELETE' })
      setFocusedInvoice(null)
      setSelectedId(null)
      pushToast('success', 'Invoice deleted', `${invoice.original_filename} was removed.`)
      await refresh()
    } catch (reason) {
      pushToast('error', 'Delete failed', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function updateFindingReview(invoiceId: number, findingId: number, reviewStatus: string) {
    setBusy(true)
    try {
      await request(`/invoices/${invoiceId}/findings/${findingId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ review_status: reviewStatus }),
      })
      pushToast('success', 'Finding review state updated')
      await Promise.all([refresh(), refreshActivity(invoiceId)])
    } catch (reason) {
      pushToast('error', 'Could not update finding', reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  async function downloadInvoiceFile(invoice: Invoice) {
    try {
      const extension = invoice.file_type.toLowerCase()
      saveBlob(await requestFile(`/invoices/${invoice.id}/file`), `invoice-${invoice.id}${extension}`)
    } catch (reason) {
      pushToast('error', 'Download failed', reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function compareDuplicate(detection: DuplicateDetection) {
    setComparison(null)
    setComparisonError('')
    setComparisonLoadingId(detection.id)
    try {
      const [source, matched] = await Promise.all([
        detection.source_invoice_id ? request<Invoice>(`/invoices/${detection.source_invoice_id}`) : Promise.resolve(null),
        request<Invoice>(`/invoices/${detection.matched_invoice_id}`),
      ])
      setComparison({ detection, source, matched })
    } catch (reason) {
      setComparisonError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setComparisonLoadingId(null)
    }
  }

  async function savePurchaseOrder(editingId: number | null, payload: PurchaseOrderSavePayload): Promise<boolean> {
    setPurchaseOrderError('')
    setPurchaseOrderSaving(true)
    try {
      const saved = await request<PurchaseOrder>(
        editingId ? `/purchase-orders/${editingId}` : '/purchase-orders',
        {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      )
      setPurchaseOrders((current) =>
        editingId ? current.map((order) => (order.id === saved.id ? saved : order)) : [saved, ...current],
      )
      pushToast('success', `Purchase order ${saved.po_number} ${editingId ? 'updated' : 'created'}`)
      return true
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason)
      setPurchaseOrderError(msg)
      pushToast('error', 'Purchase order error', msg)
      return false
    } finally {
      setPurchaseOrderSaving(false)
    }
  }

  async function deletePurchaseOrder(order: PurchaseOrder) {
    setPurchaseOrderSaving(true)
    setPurchaseOrderError('')
    try {
      await request<void>(`/purchase-orders/${order.id}`, { method: 'DELETE' })
      setPurchaseOrders((current) => current.filter((item) => item.id !== order.id))
      pushToast('success', `Purchase order ${order.po_number} deleted`)
    } catch (reason) {
      setPurchaseOrderError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setPurchaseOrderSaving(false)
    }
  }

  async function comparePurchaseOrder(order: PurchaseOrder, invoiceId: string) {
    if (!invoiceId) {
      setPurchaseOrderError('Choose an invoice to compare with this purchase order.')
      return
    }
    setPurchaseOrderSaving(true)
    setPurchaseOrderError('')
    setPurchaseOrderComparison(null)
    try {
      const result = await request<PurchaseOrderComparison>(
        `/purchase-orders/${order.id}/invoices/${invoiceId}/compare`,
        { method: 'POST' },
      )
      setPurchaseOrderComparison(result)
      pushToast('success', `Compared ${order.po_number} with invoice #${invoiceId}`)
      await refresh()
    } catch (reason) {
      setPurchaseOrderError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setPurchaseOrderSaving(false)
    }
  }

  function reportQueryString() {
    const params = new URLSearchParams()
    if (reportDateFrom) params.set('date_from', reportDateFrom)
    if (reportDateTo) params.set('date_to', reportDateTo)
    if (reportVendor.trim()) params.set('vendor', reportVendor.trim())
    if (reportCurrency) params.set('currency', reportCurrency)
    if (reportReviewStatus) params.set('review_status', reportReviewStatus)
    params.set('report_type', reportType)
    return params.toString()
  }

  async function loadReports(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setReportsError('')
    setReportsLoading(true)
    try {
      const query = reportQueryString()
      setReportData(await request<ReportData>(`/reports/summary${query ? `?${query}` : ''}`))
    } catch (reason) {
      setReportsError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setReportsLoading(false)
    }
  }

  async function downloadCsv() {
    setReportsError('')
    try {
      saveBlob(await requestFile(`/reports/summary.csv?${reportQueryString()}`), 'filtered-invoice-report.csv')
      pushToast('success', 'Filtered CSV downloaded')
    } catch (reason) {
      setReportsError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function downloadPrivacyExport(path: string, filename: string, label: string) {
    setPrivacyExportError('')
    try {
      saveBlob(await requestFile(path), filename)
      pushToast('success', `${label} downloaded`)
    } catch (reason) {
      setPrivacyExportError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  async function saveSettings(payload: SettingsUpdatePayload) {
    setSettingsError('')
    setSettingsSaving(true)
    try {
      const saved = await request<WorkspaceSettings>('/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      setSettings(saved)
      setProfile((current) => (current ? { ...current, workspaceName: saved.workspace_name } : current))
      pushToast('success', 'Workspace settings saved')
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason)
      setSettingsError(msg)
      pushToast('error', 'Failed to save settings', msg)
    } finally {
      setSettingsSaving(false)
    }
  }

  const needsReview =
    dashboard?.invoices_by_status?.needs_review ??
    invoices.filter((inv) => inv.review_status === 'needs_review').length

  if (authChecking) {
    return (
      <>
        <AmbientBackground />
        <main className="auth-page" style={{ gridTemplateColumns: 'minmax(0, 440px)', justifyContent: 'center' }}>
          <section className="auth-card" aria-live="polite">
            <p className="eyebrow">PRIVATE WORKSPACE</p>
            <h1>Checking your session…</h1>
          </section>
        </main>
      </>
    )
  }

  const publicLegalRoute = parsePublicLegalRoute(rawHash, pathname)
  const hashToken = parseHashToken(rawHash)

  if (isAboutRoute(rawHash, pathname)) {
    return (
      <>
        <AboutPage
          isAuthenticated={Boolean(authToken)}
          onBackToLanding={(sectionId) => openLanding(sectionId)}
          onOpenAuth={openAuthScreen}
          onOpenWorkspace={() => navigate('overview')}
          onOpenPublic={openPublicPage}
        />
        <ToastContainer />
      </>
    )
  }

  if (publicLegalRoute === 'contact-us') {
    return (
      <>
        <ContactPage
          initialType={parseHashParam(rawHash, 'type')}
          isAuthenticated={Boolean(authToken)}
          onBackToLanding={(sectionId) => openLanding(sectionId)}
          onOpenAuth={openAuthScreen}
          onOpenWorkspace={() => navigate('overview')}
          onNavigateAbout={openAbout}
          onNavigatePublic={openPublicPage}
        />
        <ToastContainer />
      </>
    )
  }

  if (publicLegalRoute) {
    return (
      <>
        <LegalPages
          route={publicLegalRoute}
          isAuthenticated={Boolean(authToken)}
          onBackToLanding={(sectionId) => openLanding(sectionId)}
          onOpenAuth={openAuthScreen}
          onOpenWorkspace={() => navigate('overview')}
          onNavigateAbout={openAbout}
          onNavigatePublic={openPublicPage}
        />
        <ToastContainer />
      </>
    )
  }

  if (parseAuthHashMode(rawHash) === 'verify-email') {
    return (
      <>
        <AmbientBackground />
        <AuthScreen
          authMode="verify-email"
          initialToken={hashToken}
          authEmail={authEmail}
          authPassword={authPassword}
          workspaceName={workspaceName}
          busy={busy}
          error={error}
          isAuthenticated={Boolean(authToken)}
          onSetAuthMode={setAuthMode}
          onSetEmail={setAuthEmail}
          onSetPassword={setAuthPassword}
          onSetWorkspaceName={setWorkspaceName}
          onClearError={() => setError('')}
          onBackToHome={() => openLanding()}
          onOpenWorkspace={() => navigate('overview')}
          onEmailVerified={() => void refreshSessionProfile()}
          onSubmit={(e) => void authenticate(e)}
        />
        <ToastContainer />
      </>
    )
  }

  if (!authToken) {
    if (isPublicLandingHash(rawHash)) {
      return (
        <>
          <LandingPage
            isAuthenticated={false}
            onOpenAuth={openAuthScreen}
            onOpenWorkspace={(targetRoute) => navigate(targetRoute ?? 'overview')}
            onOpenAbout={openAbout}
            onOpenPublic={openPublicPage}
          />
          <ToastContainer />
        </>
      )
    }

    return (
      <>
        <AmbientBackground />
        <AuthScreen
          authMode={authMode}
          initialToken={hashToken}
          authEmail={authEmail}
          authPassword={authPassword}
          workspaceName={workspaceName}
          busy={busy}
          error={error}
          onSetAuthMode={setAuthMode}
          onSetEmail={setAuthEmail}
          onSetPassword={setAuthPassword}
          onSetWorkspaceName={setWorkspaceName}
          onClearError={() => setError('')}
          onBackToHome={() => openLanding()}
          onSubmit={(e) => void authenticate(e)}
        />
        <ToastContainer />
      </>
    )
  }

  if (rawHash.toLowerCase() === '#landing' || isPublicLandingHash(rawHash) && rawHash !== '') {
    return (
      <>
        <LandingPage
          isAuthenticated={true}
          onOpenAuth={openAuthScreen}
          onOpenWorkspace={(targetRoute) => navigate(targetRoute ?? 'overview')}
          onOpenAbout={openAbout}
          onOpenPublic={openPublicPage}
        />
        <ToastContainer />
      </>
    )
  }

  return (
    <>
      <AmbientBackground />
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className="app-layout">
        <Sidebar
          activeRoute={activeRoute}
          open={navigationOpen}
          pendingReviewCount={needsReview}
          duplicateCount={duplicateDetections.length}
          isPlatformAdmin={Boolean(profile?.isPlatformAdmin)}
          sidebarRef={sidebar}
          onClose={closeNavigation}
          onNavigate={navigate}
        />

        <div className="main-stage">
          <Topbar
            activeRoute={activeRoute}
            navigationOpen={navigationOpen}
            navigationToggleRef={navigationToggle}
            status={status}
            needsReview={needsReview}
            totalFindings={dashboard?.total_findings ?? 0}
            loading={loading}
            profile={profile}
            onToggleNav={() => setNavigationOpen((open) => !open)}
            onRefresh={() => void refresh()}
            onNavigate={navigate}
            onLogout={() => void logout()}
          />

          <main className="main-content" id="main-content" ref={mainRef}>
            {error && activeRoute !== 'upload' && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: '18px' }}>
                <div>
                  <strong>Could not complete the request.</strong>
                  <div>{error}</div>
                  <small>API: {API_BASE}</small>
                </div>
              </div>
            )}

            {activeRoute === 'overview' && (
              <OverviewModule
                dashboard={dashboard}
                loading={loading}
                profile={profile}
                settings={settings}
                reviewQueueInvoices={reviewQueueInvoices}
                duplicateDetections={duplicateDetections}
                onNavigate={navigate}
                onOpenInvoice={openInvoiceReview}
              />
            )}

            {activeRoute === 'upload' && (
              <UploadModule
                file={file}
                busy={busy}
                error={error}
                privacyInfo={privacyInfo}
                uploadInputRef={uploadInput}
                onSelectFile={selectInvoiceFile}
                onSubmit={(e) => void uploadInvoice(e)}
              />
            )}

            {activeRoute === 'invoices' && (
              <InvoiceHistoryModule
                invoices={invoices}
                invoiceTotal={invoiceTotal}
                dashboard={dashboard}
                settings={settings}
                selectedId={selectedId}
                loading={loading}
                loadingMore={loadingMore}
                error={error}
                searchText={searchText}
                search={search}
                reviewStatusFilter={reviewStatusFilter}
                onSearchTextChange={setSearchText}
                onSubmitSearch={() => setSearch(searchText.trim())}
                onFilterStatusChange={setReviewStatusFilter}
                onClearFilters={() => {
                  setSearchText('')
                  setSearch('')
                  setReviewStatusFilter('')
                }}
                onLoadMore={() => void loadMoreInvoices()}
                onOpenInvoice={openInvoiceReview}
                onNavigate={navigate}
              />
            )}

            {activeRoute === 'review' && (
              <ReviewQueueModule
                invoices={reviewQueueInvoices}
                total={reviewQueueTotal}
                loading={loading}
                error={reviewQueueError}
                selectedInvoice={selected}
                busy={busy}
                sourceFileUrl={sourceFileUrl}
                sourceFileError={sourceFileError}
                activityEntries={activityEntries}
                activityLoading={activityLoading}
                activityError={activityError}
                onSelectInvoice={(inv) => {
                  setFocusedInvoice(inv)
                  setSelectedId(inv ? inv.id : null)
                }}
                onDownloadFile={(inv) => void downloadInvoiceFile(inv)}
                onSaveInvoice={saveInvoice}
                onDecideInvoice={decideInvoice}
                onRetryExtraction={retryExtraction}
                onDeleteInvoice={deleteInvoice}
                onUpdateFindingReview={updateFindingReview}
                onNavigate={navigate}
              />
            )}

            {activeRoute === 'duplicates' && (
              <DuplicatesModule
                detections={duplicateDetections}
                error={duplicateError}
                comparison={comparison}
                comparisonLoadingId={comparisonLoadingId}
                comparisonError={comparisonError}
                onCompare={(d) => void compareDuplicate(d)}
                onCloseComparison={() => setComparison(null)}
                onOpenInvoice={openInvoiceReview}
              />
            )}

            {activeRoute === 'purchase-orders' && (
              <PurchaseOrdersModule
                purchaseOrders={purchaseOrders}
                invoices={invoices}
                settings={settings}
                loading={purchaseOrdersLoading}
                saving={purchaseOrderSaving}
                error={purchaseOrderError}
                comparison={purchaseOrderComparison}
                onSavePurchaseOrder={savePurchaseOrder}
                onDeletePurchaseOrder={deletePurchaseOrder}
                onComparePurchaseOrder={comparePurchaseOrder}
              />
            )}

            {activeRoute === 'vendor-intelligence' && (
              <VendorIntelligenceModule
                vendors={vendors}
                loading={vendorsLoading}
                error={vendorError}
                settings={settings}
                onOpenInvoiceById={(id) => void openInvoiceById(id)}
              />
            )}

            {activeRoute === 'reports' && (
              <ReportsModule
                reportData={reportData}
                settings={settings}
                loading={reportsLoading}
                error={reportsError}
                reportType={reportType}
                dateFrom={reportDateFrom}
                dateTo={reportDateTo}
                vendor={reportVendor}
                currency={reportCurrency}
                reviewStatus={reportReviewStatus}
                onSetReportType={setReportType}
                onSetDateFrom={setReportDateFrom}
                onSetDateTo={setReportDateTo}
                onSetVendor={setReportVendor}
                onSetCurrency={setReportCurrency}
                onSetReviewStatus={setReportReviewStatus}
                onGenerate={(e) => void loadReports(e)}
                onDownloadCsv={() => void downloadCsv()}
              />
            )}

            {activeRoute === 'billing' && (
              <BillingModule
                profile={profile}
                dateFormat={settings?.date_format ?? 'YYYY-MM-DD'}
                onSubscriptionChanged={() => void refreshSessionProfile()}
              />
            )}

            {activeRoute === 'privacy' && (
              <PrivacyModule
                privacyInfo={privacyInfo}
                workspaceName={profile?.workspaceName}
                userRole={profile?.role}
                error={privacyError}
                exportError={privacyExportError}
                onDownloadExport={(path, filename, label) => void downloadPrivacyExport(path, filename, label)}
                onNavigate={navigate}
                onWorkspaceDeleted={() => {
                  sessionStorage.removeItem(AUTH_TOKEN_KEY)
                  setAuthToken(null)
                  setProfile(null)
                  openLanding()
                  pushToast('info', 'Workspace permanently deleted')
                }}
              />
            )}

            {activeRoute === 'settings' && (
              <SettingsModule
                settings={settings}
                profile={profile}
                error={settingsError}
                saving={settingsSaving}
                onSave={saveSettings}
              />
            )}

            {activeRoute === 'admin' && (
              profile?.isPlatformAdmin ? (
                <AdminModule dateFormat={settings?.date_format ?? 'YYYY-MM-DD'} />
              ) : (
                <div className="module-page">
                  <div className="alert alert-error" role="alert">
                    <span>Platform administrator access is required to view this console.</span>
                  </div>
                </div>
              )
            )}

            {activeRoute === 'about' && <AboutModule />}
            {activeRoute === 'help' && <HelpModule onNavigate={navigate} />}
            {activeRoute === 'contact' && <ContactModule />}
          </main>

          <footer className="app-footer">
            <span>Invoice Detective · Intelligent Invoice Audit Platform</span>
            <nav aria-label="Product information">
              <a href="#landing" onClick={(e) => { e.preventDefault(); openLanding() }}>Home</a>
              <a href="#about" onClick={(e) => { e.preventDefault(); navigate('about') }}>About</a>
              <a href="#help" onClick={(e) => { e.preventDefault(); navigate('help') }}>Help</a>
              <a href="#contact" onClick={(e) => { e.preventDefault(); navigate('contact') }}>Contact</a>
            </nav>
            <span>Connected API: <code className="mono">{API_BASE}</code></span>
          </footer>
        </div>
      </div>
      <ToastContainer />
    </>
  )
}
