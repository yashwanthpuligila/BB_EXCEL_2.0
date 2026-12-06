import axios from 'axios'
import type {
  User,
  Customer,
  Product,
  ProductCategory,
  Invoice,
  DashboardSummary,
  BusinessSettings,
  CustomerSuggestions,
  DuplicateCustomerCandidate,
} from '@/types'
import type { InvoiceFormLayout } from '@/lib/invoiceForm/layout'

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Authentication API
export const authApi = {
  loginWithGoogle: (id_token: string, remember_me: boolean = true) =>
    api.post<User>('/auth/google', { id_token, remember_me }).then((res) => res.data),
  loginLocal: (username: string, password: string, remember_me: boolean = true) =>
    api.post<User>('/auth/login', { username, password, remember_me }).then((res) => res.data),
  getMe: () => api.get<User>('/auth/me').then((res) => res.data),
  logout: () => api.post('/auth/logout').then((res) => res.data),
  listUsers: () => api.get<User[]>('/auth/users').then((res) => res.data),
  inviteUser: (email: string, role: string) =>
    api.post('/auth/invite', { email, role }).then((res) => res.data),
  getAuthConfig: () =>
    api
      .get<{
        google_client_id: string
        google_enabled?: boolean
        google_config_problem?: 'not_configured' | 'invalid_client_id' | null
      }>('/auth/config')
      .then((res) => res.data),
}

// System health (public)
export const systemApi = {
  health: () =>
    api
      .get<{ status: 'healthy' | 'degraded'; version?: string; database: string; database_connected: boolean }>('/health')
      .then((res) => res.data),
}

// Dashboard API
export const dashboardApi = {
  getSummary: (days: number = 30) =>
    api.get<DashboardSummary>(`/dashboard/summary?days=${days}`).then((res) => res.data),
}

// Customers API
export const customersApi = {
  list: (params?: { search?: string; area?: string; sort_by?: string }) =>
    api.get<Customer[]>('/customers', { params }).then((res) => res.data),
  get: (id: string) => api.get<Customer>(`/customers/${id}`).then((res) => res.data),
  create: (data: Partial<Customer>) => api.post<Customer>('/customers', data).then((res) => res.data),
  update: (id: string, data: Partial<Customer>) =>
    api.patch<Customer>(`/customers/${id}`, data).then((res) => res.data),
  delete: (id: string) => api.delete(`/customers/${id}`).then((res) => res.data),
  /** Read-only: products this customer often buys, ranked from their invoice history. */
  /** Existing customers that look like one being typed (same name, phone, GSTIN or email). Read-only. */
  possibleDuplicates: (params: { name: string; phone?: string; email?: string; gstin?: string }) =>
    api
      .get<{ candidates: DuplicateCustomerCandidate[] }>('/customers/possible-duplicates', { params })
      .then((res) => res.data),
  suggestions: (id: string, limit = 6) =>
    api.get<CustomerSuggestions>(`/customers/${id}/suggestions`, { params: { limit } }).then((res) => res.data),
}

// Products API
export const productsApi = {
  list: (params?: { search?: string; category_id?: string }) =>
    api.get<Product[]>('/products', { params }).then((res) => res.data),
  listCategories: () =>
    api.get<ProductCategory[]>('/products/categories').then((res) => res.data),
  create: (data: Partial<Product>) => api.post<Product>('/products', data).then((res) => res.data),
  update: (id: string, data: Partial<Product>) =>
    api.patch<Product>(`/products/${id}`, data).then((res) => res.data),
  delete: (id: string) => api.delete(`/products/${id}`).then((res) => res.data),
}

// Invoices API
export const invoicesApi = {
  list: (params?: {
    search?: string
    customer_id?: string
    invoice_type?: string
    status_filter?: string
    time_range?: string
    sort_by?: string
    page?: number
    page_size?: number
  }) =>
    api
      .get<{
        items: Invoice[]
        total_count: number
        total_filtered_revenue: number
        page?: number
        page_size?: number
      }>('/invoices', { params })
      .then((res) => res.data),
  get: (id: string) => api.get<Invoice>(`/invoices/${id}`).then((res) => res.data),
  create: (data: any) => api.post<Invoice>('/invoices', data).then((res) => res.data),
  update: (id: string, data: any) => api.put<Invoice>(`/invoices/${id}`, data).then((res) => res.data),
  finalize: (id: string) => api.post<Invoice>(`/invoices/${id}/finalize`).then((res) => res.data),
  delete: (id: string) => api.delete<{ message: string; id: string }>(`/invoices/${id}`).then((res) => res.data),
  bulkDelete: (invoice_ids: string[]) => api.post<{ message: string; deleted_count: number }>('/invoices/bulk-delete', { invoice_ids }).then((res) => res.data),
  recordPayment: (id: string, data: { amount: number; payment_mode: string; notes?: string }) =>
    api.post(`/invoices/${id}/payments`, data).then((res) => res.data),
  downloadPdfUrl: (id: string) => `/api/invoices/${id}/pdf`,
}

// Create Invoice form layout (per user, with an administrator business default)
export interface InvoiceFormLayoutResponse {
  /** null: the built-in layout */
  layout: InvoiceFormLayout | null
  source: 'user' | 'business' | 'system'
  has_user_layout: boolean
  business_default: InvoiceFormLayout | null
  business_default_updated_at: string | null
  can_edit_business_default: boolean
  updated_at: string | null
  warning: string | null
}

export const invoiceFormApi = {
  getLayout: () => api.get<InvoiceFormLayoutResponse>('/invoice-form/layout').then((res) => res.data),
  saveLayout: (layout: InvoiceFormLayout) =>
    api.put<InvoiceFormLayoutResponse>('/invoice-form/layout', { layout }).then((res) => res.data),
  /** Forget this user's layout: back to the business default (or the built-in layout) */
  resetLayout: () => api.delete<InvoiceFormLayoutResponse>('/invoice-form/layout').then((res) => res.data),
  saveBusinessDefault: (layout: InvoiceFormLayout) =>
    api.put<InvoiceFormLayoutResponse>('/invoice-form/business-default', { layout }).then((res) => res.data),
  removeBusinessDefault: () =>
    api.delete<InvoiceFormLayoutResponse>('/invoice-form/business-default').then((res) => res.data),
}

// Settings API
export const settingsApi = {
  get: () => api.get<BusinessSettings>('/settings').then((res) => res.data),
  update: (data: Partial<BusinessSettings>) =>
    api.put<BusinessSettings>('/settings', data).then((res) => res.data),
  getDatabase: () => api.get('/settings/database').then((res) => res.data),
  getSetupStatus: () =>
    api
      .get<{
        business_details_complete: boolean
        customers: number
        products: number
        invoices: number
        setup_complete: boolean
      }>('/settings/setup-status')
      .then((res) => res.data),
  /** Admin only. Backs up the database, then permanently deletes business data. */
  resetBusinessData: (confirm: string, full: boolean) =>
    api
      .post<{ backup_path: string; deleted: Record<string, number>; full: boolean }>('/settings/reset-business-data', {
        confirm,
        full,
      })
      .then((res) => res.data),
}

// Reports & Excel API
export const reportsApi = {
  exportCustomersUrl: '/api/reports/customers/export',
  exportProductsUrl: '/api/reports/products/export',
  exportInvoicesUrl: '/api/reports/invoices/export',
  previewImportCustomers: (formData: FormData) =>
    api.post('/reports/import/customers/preview', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((res) => res.data),
  confirmImportCustomers: (rows: any[]) =>
    api.post('/reports/import/customers/confirm', { rows }).then((res) => res.data),
}
