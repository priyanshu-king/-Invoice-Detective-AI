export type CurrencyValue = {
  currency: string
  amount: number
}

export type Finding = {
  id: number
  finding_type: string
  severity: string
  risk_category: string
  confidence_score: number
  title: string
  description: string
  suggested_action: string
  affected_fields: string[] | null
  evidence: Record<string, unknown> | null
  review_status: string
}

export type RiskAnalysis = {
  score: number
  category: string
  analysis_mode: string
  provider_status: string
  ai_insights: { title?: string; description?: string; recommended_action?: string }[]
  factors: {
    finding_type: string
    title: string
    description: string
    severity: string
    risk_category: string
    confidence_score: number
    contribution: number
    evidence: Record<string, unknown>
    recommended_action: string
    review_status: string
  }[]
  explanation: string
}

export type LineItem = {
  id?: number
  description: string | null
  quantity: number | null
  unit_price: number | null
  amount: number | null
  tax_rate: number | null
  tax_amount: number | null
  item_order: number
}

export type EditableLineItem = {
  key: string
  id?: number
  description: string
  quantity: string
  unit_price: string
  amount: string
  tax_rate: string
  tax_amount: string
}

export type InvoiceActivityEntry = {
  id: number
  event_type: string
  summary: string
  changed_fields: string[]
  created_at: string
}

export type Invoice = {
  id: number
  vendor_name: string | null
  invoice_number: string | null
  invoice_date: string | null
  due_date: string | null
  currency: string
  subtotal: number | null
  tax_amount: number | null
  cgst_amount: number | null
  sgst_amount: number | null
  igst_amount: number | null
  tax_rate: number | null
  total_amount: number | null
  discount_amount: number | null
  vendor_address: string | null
  gstin: string | null
  notes: string | null
  raw_extracted_text: string | null
  extraction_confidence: string
  extraction_method: string | null
  processing_status: string
  processing_error: string | null
  processing_attempts: number
  last_processing_attempt_at: string | null
  review_status: string
  original_filename: string
  file_type: string
  uploaded_at: string
  line_items: LineItem[]
  findings: Finding[]
  risk_analysis: RiskAnalysis
}

export type DuplicateDetection = {
  id: number
  source_invoice_id: number | null
  matched_invoice_id: number
  match_type: string
  confidence: number
  created_at: string
}

export type DuplicateComparison = {
  detection: DuplicateDetection
  source: Invoice | null
  matched: Invoice
}

export type PurchaseOrderLineItem = {
  id?: number
  description: string
  quantity: number
  unit_price: number
  amount: number
  item_order: number
}

export type EditablePOLineItem = {
  key: string
  description: string
  quantity: string
  unit_price: string
}

export type PurchaseOrder = {
  id: number
  po_number: string
  vendor_name: string
  currency: string
  subtotal: number
  tax_rate: number
  tax_amount: number
  total_amount: number
  order_date: string | null
  expected_delivery_date: string | null
  status: 'open' | 'fulfilled' | 'cancelled'
  line_items: PurchaseOrderLineItem[]
  created_at: string
  updated_at: string
}

export type PurchaseOrderComparison = {
  id: number
  invoice_id: number
  po_number: string
  po_vendor: string
  po_currency: string
  po_total: number
  comparison_result: Record<string, unknown>[]
}

export type VendorProfile = {
  name: string
  invoice_count: number
  total_value_by_currency: CurrencyValue[]
  average_value_by_currency: CurrencyValue[]
  average_risk_score: number
  highest_risk_score: number
  highest_risk_category: string
  risk_invoice_count: number
  risk_basis: string
  invoice_frequency: { month: string; count: number }[]
  findings_by_severity: Record<string, number>
  recent_findings: { invoice_id: number; title: string; severity: string; created_at: string }[]
  duplicate_matches: number
  price_changes: {
    description: string
    currency: string
    entries: { invoice_id: number; date: string | null; unit_price: number }[]
  }[]
  recent_invoices: {
    id: number
    invoice_number: string | null
    invoice_date: string | null
    due_date: string | null
    currency: string
    total_amount: number | null
    review_status: string
    risk_score?: number
    risk_category?: string
  }[]
  contact_details_available: boolean
  payment_tracking_available: boolean
}

export type ReportData = {
  invoice_count: number
  total_value_by_currency: CurrencyValue[]
  review_status_counts: Record<string, number>
  findings_by_severity: Record<string, number>
  duplicate_matches: number
  monthly_invoice_volume: { month: string; count: number }[]
  vendor_spending: { vendor: string; currency: string; amount: number }[]
  items: {
    id: number
    invoice_number: string | null
    vendor_name: string | null
    invoice_date: string | null
    due_date: string | null
    currency: string
    total_amount: number | null
    review_status: string
    finding_count: number
    duplicate_matches: number
  }[]
}

export type Dashboard = {
  total_invoices: number
  total_findings: number
  invoices_by_status: Record<string, number>
  findings_by_severity: Record<string, number>
  findings_by_type?: Record<string, number>
  invoice_value_by_currency: CurrencyValue[]
  potential_duplicate_value_by_currency: CurrencyValue[]
  invoice_volume_by_month: { month: string; count: number }[]
  spend_by_month: { month: string; currency: string; amount: number }[]
  vendor_spend: { vendor: string; currency: string; amount: number; invoice_count: number }[]
  recent_invoices: Invoice[]
}

export type PrivacyInfo = {
  data_stored: string[]
  file_types_accepted: string[]
  storage_location: string
  data_retention: string
  third_party_sharing: string
  max_file_size_bytes: number
  external_ai_services: string
  database: { path: string; status: string; size_bytes: number }
  uploads: { path: string; status: string; file_count: number; size_bytes: number; error: string | null }
  reports: { path: string; status: string; file_count: number; size_bytes: number; error: string | null }
  workspace_data: { invoice_count: number; finding_count: number }
  authentication: {
    required: boolean
    scope: string
    session_lifetime_hours: number
    password_hashing: string
    rate_limiting_enabled: boolean
    email_verification_enabled: boolean
  }
  data_management: {
    invoice_metadata_export: string
    audit_findings_export: string
    invoice_deletion: string
  }
}

export type WorkspaceSettings = {
  workspace_name: string
  business_name: string
  default_currency: string
  date_format: string
  time_zone: string
  language: string
  default_tax_rate: number | null
  invoice_number_prefix: string
  default_review_status: string
  notifications: {
    audit_completion: boolean
    duplicate_detection: boolean
    failed_upload: boolean
    review_reminders: boolean
  }
  profile: { display_name: string; email: string }
  appearance: 'light' | 'dark' | 'system'
  retention_days?: number
  authentication: {
    status: string
    session_information: string
    password_management: string
  }
}

export type AuthResponse = {
  access_token: string
  expires_at: string
  user: {
    id: number
    email: string
    role: string
    email_verified?: boolean
    is_platform_admin?: boolean
  }
  workspace: {
    id: number
    name: string
    plan_code?: string
    subscription_status?: string
  }
}

export type UserProfile = {
  email: string
  role: string
  workspaceName: string
  emailVerified: boolean
  isPlatformAdmin: boolean
  planCode: string
  subscriptionStatus: string
}

export type BillingPlan = {
  code: string
  name: string
  description: string
  monthly_price_inr: number
  yearly_price_inr: number
  monthly_invoice_limit: number
  max_members: number
  features: string[]
}

export type BillingPlansResponse = {
  currency: string
  billing_mode: string
  gateway: string
  live_payments_enabled: boolean
  plans: BillingPlan[]
}

export type BillingTransaction = {
  id: number
  razorpay_order_id: string | null
  razorpay_payment_id: string | null
  plan_code: string
  billing_cycle: string
  amount_paise: number
  currency: string
  status: string
  gateway_mode: string
  signature_verified: boolean
  failure_reason: string | null
  invoice_reference?: string | null
  paid_at?: string | null
  created_at: string
}

export type BillingRefund = {
  id: number
  razorpay_refund_id: string | null
  razorpay_payment_id: string | null
  amount_paise: number
  currency: string
  status: string
  reason: string | null
  created_at: string
}

export type BillingOverview = {
  subscription: {
    id: number
    plan_code: string
    plan_name: string
    billing_cycle: string
    status: string
    currency: string
    amount_paise: number
    gateway: string
    gateway_mode: string
    current_period_start: string | null
    current_period_end: string | null
    cancelled_at: string | null
  }
  usage: {
    invoices_this_month: number
    monthly_invoice_limit: number
    max_members: number
  }
  billing_mode: string
  gateway_configured: boolean
  transactions: BillingTransaction[]
  refunds: BillingRefund[]
}

export type BillingOrderResponse = {
  order_id: string
  amount_paise: number
  currency: string
  key_id: string
  gateway_mode: string
  plan_code: string
  billing_cycle: string
}

export type WorkspaceMember = {
  id: number
  user_id: number
  email: string
  role: string
  email_verified: boolean
  created_at: string | null
}

export type ContactEnquiry = {
  id: number
  workspace_id?: number | null
  name?: string
  email?: string
  company?: string | null
  category: string
  subject: string
  message: string
  status: string
  admin_note?: string | null
  created_at: string | null
}

export type AdminOverview = {
  total_users: number
  verified_users: number
  total_workspaces: number
  total_invoices: number
  active_paid_subscriptions: number
  captured_revenue_paise: number
  captured_revenue_inr: number
  failed_payments_count: number
  refunds_count: number
  refunded_inr: number
  open_enquiries: number
}

export type AdminCustomer = {
  user_id: number
  email: string
  role: string
  email_verified: boolean
  is_platform_admin: boolean
  workspace_id: number
  workspace_name: string
  plan_code: string
  subscription_status: string
  billing_cycle: string
  invoice_count: number
  created_at: string | null
}

export type AdminPaymentsResponse = {
  transactions: (BillingTransaction & { workspace_id: number })[]
  refunds: (BillingRefund & { workspace_id: number })[]
}

export type AuditLogEntry = {
  id: number
  workspace_id: number | null
  user_id: number | null
  actor_email: string | null
  action: string
  resource_type: string | null
  resource_id: number | null
  ip_address: string | null
  details?: Record<string, unknown> | null
  created_at: string | null
}

export type EmailLogEntry = {
  id: number
  workspace_id: number | null
  recipient_email: string
  template_name: string
  subject: string
  provider: string
  status: string
  error_message: string | null
  created_at: string | null
}

export type AppRoute =
  | 'overview'
  | 'upload'
  | 'invoices'
  | 'review'
  | 'duplicates'
  | 'purchase-orders'
  | 'vendor-intelligence'
  | 'reports'
  | 'billing'
  | 'privacy'
  | 'settings'
  | 'admin'
  | 'about'
  | 'help'
  | 'contact'

export const APP_ROUTES: AppRoute[] = [
  'overview',
  'upload',
  'invoices',
  'review',
  'duplicates',
  'purchase-orders',
  'vendor-intelligence',
  'reports',
  'billing',
  'privacy',
  'settings',
  'admin',
  'about',
  'help',
  'contact',
]
