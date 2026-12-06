export type UserRole = 'ADMIN' | 'STAFF' | 'VIEWER'
export type UserStatus = 'ACTIVE' | 'PENDING' | 'SUSPENDED'

export interface User {
  id: string
  email: string
  name: string
  picture?: string | null
  role: UserRole
  status: UserStatus
  created_at: string
}

export interface Customer {
  id: string
  customer_code: string
  name: string
  business_name: string
  phone?: string | null
  email?: string | null
  gstin?: string | null
  area: string
  billing_address?: string | null
  shipping_address?: string | null
  state: string
  state_code: string
  notes?: string | null
  is_archived: boolean
  total_spend: number
  invoices_count: number
  last_order_date?: string | null
  recent_products: string[]
  outstanding_balance?: number
}

export interface ProductCategory {
  id: string
  name: string
  description?: string | null
}

export interface Product {
  id: string
  sku: string
  name: string
  category_id?: string | null
  category_name?: string | null
  description?: string | null
  unit: string
  selling_price: number
  tax_rate: number
  hsn_code?: string | null
  is_archived: boolean
  sold_count: number
  total_revenue: number
}

export type InvoiceType = 'CURRENT' | 'ALL_BILLS'
export type InvoiceStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED'

export interface InvoiceItem {
  id: string
  product_id?: string | null
  product_name_snapshot: string
  sku_snapshot?: string | null
  quantity: number
  unit_price: number
  discount: number
  taxable_value: number
  cgst_rate: number
  cgst_amount: number
  sgst_rate: number
  sgst_amount: number
  igst_rate: number
  igst_amount: number
  line_total: number
}

export interface Invoice {
  id: string
  invoice_number: string
  invoice_date: string
  invoice_type: InvoiceType
  status: InvoiceStatus
  customer_id: string
  customer_name_snapshot: string
  customer_area_snapshot?: string | null
  customer_phone_snapshot?: string | null
  customer_gstin_snapshot?: string | null
  customer_address_snapshot?: string | null
  items_count: number
  subtotal: number
  taxable_value: number
  cgst_amount: number
  sgst_amount: number
  igst_amount: number
  total_tax: number
  extra_charges: number
  extra_charges_description?: string | null
  grand_total: number
  amount_paid: number
  balance_due: number
  notes?: string | null
  created_at: string
  items?: InvoiceItem[]
  /** Values of custom invoice fields (detail responses only) */
  custom_fields?: InvoiceCustomFieldValue[]
  /** Create/update responses: a customer saved together with this invoice */
  created_customer?: string | null
  /** Create/update responses: catalog products saved together with this invoice */
  created_products?: string[]
}

/** A record that probably already exists (HTTP 409 when saving an invoice). */
export interface DuplicateCustomerCandidate {
  id: string
  name: string
  area: string
  phone?: string | null
  gstin?: string | null
  email?: string | null
  reasons: string[]
}

export interface DuplicateProductCandidate {
  id: string
  name: string
  sku: string
  unit: string
  selling_price: string
  tax_rate: string
  hsn_code?: string | null
  reasons: string[]
}

export interface PossibleDuplicates {
  code: 'possible_duplicates'
  message: string
  customer: { name: string; candidates: DuplicateCustomerCandidate[] } | null
  products: { line: number; name: string; candidates: DuplicateProductCandidate[] }[]
}

export interface InvoiceCustomFieldValue {
  key: string
  /** Label and type as they were when the value was saved */
  label: string
  type: string
  value: string
  show_on_pdf: boolean
}

export interface DashboardSummary {
  total_revenue: number
  recent_invoices_count: number
  total_invoices_count: number
  total_customers_count: number
  total_products_count: number
  revenue_days_count: number
  daily_sales_points: {
    date: string
    full_date: string
    revenue: number
    formatted_revenue: string
  }[]
  area_breakdown: {
    area: string
    count: number
    color: string
  }[]
  customer_revenue: {
    name: string
    amount: number
    formatted_amount: string
    bar_height_percentage: number
  }[]
  repeat_customer_rate: number
  repeat_customer_count: number
  repeat_customer_total: number
  best_selling_products: {
    product_name: string
    sold_quantity: number
    revenue: number
    avg_price: number
  }[]
  recent_invoices: {
    id: string
    invoice_number: string
    customer_name: string
    date: string
    amount: number
    status: string
    initial: string
    color_bg: string
  }[]
}

export interface BusinessSettings {
  id: number
  business_name: string
  owner_name?: string | null
  gstin?: string | null
  phone?: string | null
  email?: string | null
  address?: string | null
  city?: string | null
  state: string
  state_code: string
  bank_name?: string | null
  account_number?: string | null
  ifsc_code?: string | null
  invoice_prefix: string
  terms_and_conditions?: string | null
}

/** A product suggested for a customer from their own invoice history (see backend suggestion_service). */
export interface ProductSuggestion {
  product_id: string
  product_name: string
  sku?: string | null
  unit: string
  category?: string | null
  /** Decimals arrive as strings from the API */
  unit_price: number | string
  suggested_quantity: number | string
  score: number
  times_purchased: number
  last_purchased_on: string
  days_since_last_purchase: number
  last_quantity: number | string
  average_quantity: number | string
  usual_quantity: number | string
  /** Short, human-readable explanations, e.g. "Purchased 8 times" */
  reasons: string[]
}

export interface CustomerSuggestions {
  customer_id: string
  strategy: string
  invoices_considered: number
  suggestions: ProductSuggestion[]
}
