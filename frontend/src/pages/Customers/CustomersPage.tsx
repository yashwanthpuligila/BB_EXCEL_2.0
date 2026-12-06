import React, { useId, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Plus, MapPin, Trash2, ChevronDown, ExternalLink, Users } from 'lucide-react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { customersApi, invoicesApi } from '@/services/api'
import type { Customer, Invoice } from '@/types'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/States'
import { useDebouncedValue } from '@/hooks/useUiHelpers'
import { StatusBadge } from '@/pages/Invoices/InvoicesPage'
import { toast } from 'sonner'

const EMPTY_CUSTOMER = {
  name: '',
  business_name: '',
  phone: '',
  email: '',
  gstin: '',
  area: 'Wholesale',
  billing_address: '',
}

const AVATAR_TONES = [
  'bg-primary-soft text-primary-ink',
  'bg-success-soft text-success-ink',
  'bg-warning-soft text-warning-ink',
  'bg-accent-soft text-accent-ink',
  'bg-danger-soft text-danger-ink',
  'bg-surface-strong text-ink-body',
]

export const CustomersPage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const searchId = useId()
  const sortId = useId()
  const f = {
    name: useId(),
    area: useId(),
    phone: useId(),
    email: useId(),
    gstin: useId(),
    address: useId(),
  }

  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('spend')
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [newCustomer, setNewCustomer] = useState(EMPTY_CUSTOMER)
  const [formErrors, setFormErrors] = useState<{ name?: string; area?: string }>({})

  const debouncedSearch = useDebouncedValue(search.trim(), 300)

  const {
    data: customers = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['customers', debouncedSearch, sortBy],
    queryFn: () => customersApi.list({ search: debouncedSearch || undefined, sort_by: sortBy }),
    placeholderData: keepPreviousData,
  })

  const { data: customerInvoices, isLoading: isHistoryLoading } = useQuery({
    queryKey: ['customerInvoices', selectedCustomer?.id],
    queryFn: () => invoicesApi.list({ customer_id: selectedCustomer?.id }),
    enabled: !!selectedCustomer?.id,
  })

  const closeAdd = () => {
    setIsAddModalOpen(false)
    setNewCustomer(EMPTY_CUSTOMER)
    setFormErrors({})
  }

  const createMutation = useMutation({
    mutationFn: customersApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['customersAutocomplete'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(`Customer ${newCustomer.name.trim()} added.`)
      closeAdd()
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not add the customer.')),
  })

  const deleteMutation = useMutation({
    mutationFn: customersApi.delete,
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(data?.message || 'Customer removed.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not remove the customer.')),
  })

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const errs: typeof formErrors = {}
    if (!newCustomer.name.trim()) errs.name = 'Enter the customer or shop name.'
    if (!newCustomer.area.trim()) errs.area = 'Enter an area or location.'
    setFormErrors(errs)
    if (errs.name || errs.area) {
      document.getElementById(errs.name ? f.name : f.area)?.focus()
      return
    }
    createMutation.mutate({
      ...newCustomer,
      name: newCustomer.name.trim(),
      area: newCustomer.area.trim(),
      business_name: newCustomer.business_name.trim() || newCustomer.name.trim(),
      gstin: newCustomer.gstin.trim().toUpperCase() || undefined,
      email: newCustomer.email.trim() || undefined,
    } as any)
  }

  const newInvoiceFor = (c: Customer) =>
    navigate(`/create-invoice?customer_id=${c.id}&name=${encodeURIComponent(c.name)}&area=${encodeURIComponent(c.area)}`)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Customers"
        description="Your customer directory with order history and total spend."
        actions={
          <>
            <button type="button" onClick={() => setIsAddModalOpen(true)} className="btn-secondary">
              <Plus className="w-4 h-4 text-primary-accent" aria-hidden="true" />
              Add customer
            </button>
            <button type="button" onClick={() => navigate('/create-invoice')} className="btn-primary">
              <Plus className="w-4 h-4" aria-hidden="true" />
              New invoice
            </button>
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-full sm:w-[320px] h-10 px-3.5 bg-surface border border-line-strong rounded-full flex items-center gap-2.5 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10 shadow-sm transition-all">
            <Search className="w-4 h-4 text-ink-muted" aria-hidden="true" />
            <label htmlFor={searchId} className="sr-only">
              Search customers
            </label>
            <input
              id={searchId}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or area"
              className="focus-ring-none w-full text-[12.5px] text-ink placeholder-ink-faint bg-transparent outline-none"
            />
            {isFetching && !isLoading && <Spinner className="w-3.5 h-3.5" label="Updating results" />}
          </div>
          {!isLoading && !isError && (
            <span className="px-3.5 py-1.5 rounded-full bg-primary-soft text-primary-ink text-[11.5px] font-semibold" aria-live="polite">
              {customers.length} {customers.length === 1 ? 'customer' : 'customers'}
            </span>
          )}
        </div>

        <div className="relative">
          <label htmlFor={sortId} className="sr-only">
            Sort customers
          </label>
          <select
            id={sortId}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="h-10 px-4 pr-9 bg-surface border border-line-strong hover:border-line-hover rounded-full text-[12.5px] font-medium text-ink outline-none shadow-sm cursor-pointer appearance-none"
          >
            <option value="spend">Sort: Total spend</option>
            <option value="name">Sort: Name</option>
            <option value="recent">Sort: Recent order</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        </div>
      </div>

      {isLoading ? (
        <div className="card">
          <LoadingState label="Loading customers…" />
        </div>
      ) : isError ? (
        <div className="card">
          <ErrorState title="Couldn't load customers" error={error} onRetry={() => refetch()} />
        </div>
      ) : customers.length === 0 ? (
        <div className="card">
          {debouncedSearch ? (
            <EmptyState
              icon={Search}
              title={`No customers match “${debouncedSearch}”`}
              description="Check the spelling or search by area instead."
              action={
                <button type="button" onClick={() => setSearch('')} className="btn-secondary btn-sm">
                  Clear search
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              title="No customers yet"
              description="Add a customer, or create an invoice and the customer is added automatically."
              action={
                <button type="button" onClick={() => setIsAddModalOpen(true)} className="btn-primary btn-sm">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add customer
                </button>
              }
            />
          )}
        </div>
      ) : (
        <ul className={cn('grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 transition-opacity', isFetching && 'opacity-70')} aria-label="Customers">
          {customers.map((c, idx) => (
            <li key={c.id} className="card p-5 flex flex-col justify-between gap-3 min-h-[210px] interactive-card overflow-hidden">
              <div>
                <div className="flex items-center gap-3">
                  <div
                    aria-hidden="true"
                    className={cn(
                      'w-10 h-10 rounded-full flex items-center justify-center font-bold text-[14px] flex-shrink-0',
                      AVATAR_TONES[idx % AVATAR_TONES.length]
                    )}
                  >
                    {c.name ? c.name[0].toUpperCase() : '?'}
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-bold text-[14px] text-ink truncate">{c.name}</h2>
                    <p className="flex items-center gap-1 text-[11.5px] text-ink-secondary mt-0.5">
                      <MapPin className="w-3 h-3 text-ink-muted" aria-hidden="true" />
                      <span className="truncate">{c.area}</span>
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-3 gap-2 mt-3">
                  <div>
                    <dt className="text-[11px] text-ink-muted">Total spend</dt>
                    <dd className="text-[14px] font-bold text-ink truncate font-mono">{formatCurrency(c.total_spend)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-ink-muted">Invoices</dt>
                    <dd className="text-[14px] font-bold text-ink font-mono">{c.invoices_count}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-ink-muted">Last order</dt>
                    <dd className="text-[12px] font-semibold text-ink truncate">
                      {c.last_order_date ? formatDate(c.last_order_date) : '—'}
                    </dd>
                  </div>
                </dl>

                {c.recent_products && c.recent_products.length > 0 && (
                  <div className="flex items-center gap-1.5 mt-2.5 overflow-hidden" aria-label="Recently bought">
                    {c.recent_products.slice(0, 2).map((tag, tagIdx) => (
                      <span key={tagIdx} className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-primary-soft text-primary-ink truncate max-w-[170px]">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-line">
                <button type="button" onClick={() => setSelectedCustomer(c)} className="btn-secondary btn-sm">
                  History
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => newInvoiceFor(c)}
                    className="btn-sm btn bg-primary-soft text-primary-ink hover:bg-primary-soft-strong"
                  >
                    New invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Remove ${c.name}? Customers with invoices are archived so their history is kept.`)) {
                        deleteMutation.mutate(c.id)
                      }
                    }}
                    disabled={deleteMutation.isPending}
                    className="icon-btn-danger rounded-full"
                    aria-label={`Remove customer ${c.name}`}
                    title="Remove or archive"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Customer history */}
      <Modal
        open={!!selectedCustomer}
        onClose={() => setSelectedCustomer(null)}
        size="lg"
        title={selectedCustomer?.name}
        description={selectedCustomer ? `${selectedCustomer.customer_code} · ${selectedCustomer.area}` : undefined}
        footer={
          selectedCustomer && (
            <button
              type="button"
              onClick={() => {
                const c = selectedCustomer
                setSelectedCustomer(null)
                newInvoiceFor(c)
              }}
              className="btn-primary btn-sm"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New invoice for this customer
            </button>
          )
        }
      >
        {selectedCustomer && (
          <>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-line text-[13px]">
              <div>
                <dt className="text-[11px] text-ink-muted">Business name</dt>
                <dd className="font-semibold text-ink">{selectedCustomer.business_name || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Area / location</dt>
                <dd className="font-semibold text-ink">{selectedCustomer.area || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Phone</dt>
                <dd className="font-semibold text-ink">{selectedCustomer.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Email</dt>
                <dd className="font-semibold text-ink break-all">{selectedCustomer.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">GSTIN</dt>
                <dd className="font-semibold text-ink font-mono">{selectedCustomer.gstin || '—'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">State</dt>
                <dd className="font-semibold text-ink">
                  {selectedCustomer.state ? `${selectedCustomer.state} (${selectedCustomer.state_code})` : '—'}
                </dd>
              </div>
              {selectedCustomer.billing_address && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] text-ink-muted">Address</dt>
                  <dd className="font-semibold text-ink whitespace-pre-line">{selectedCustomer.billing_address}</dd>
                </div>
              )}
              {selectedCustomer.notes && (
                <div className="sm:col-span-2">
                  <dt className="text-[11px] text-ink-muted">Notes</dt>
                  <dd className="font-semibold text-ink whitespace-pre-line">{selectedCustomer.notes}</dd>
                </div>
              )}
            </dl>

            <div className="pt-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[14px] font-bold text-ink">Invoice history</h3>
                <span className="text-[12.5px] font-semibold text-primary-ink">
                  Total spend: {formatCurrency(selectedCustomer.total_spend)}
                </span>
              </div>

              {isHistoryLoading ? (
                <LoadingState label="Loading invoices…" className="py-8" />
              ) : customerInvoices?.items && customerInvoices.items.length > 0 ? (
                <ul className="divide-y divide-line border border-line rounded-[14px] overflow-hidden">
                  {customerInvoices.items.map((inv: Invoice) => (
                    <li key={inv.id} className="p-3 flex flex-wrap items-center justify-between gap-2 hover:bg-surface-sunken transition-colors">
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustomer(null)
                            navigate(`/invoices?search=${encodeURIComponent(inv.invoice_number)}`)
                          }}
                          className="text-[13px] font-bold text-primary-ink hover:underline flex items-center gap-1 rounded"
                        >
                          {inv.invoice_number}
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <span className="text-[11.5px] text-ink-secondary">{formatDate(inv.invoice_date)}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={inv.status} />
                        <span className="text-[13px] font-bold text-ink font-mono">{formatCurrency(inv.grand_total)}</span>
                        <a
                          href={`/api/invoices/${inv.id}/pdf`}
                          target="_blank"
                          rel="noopener"
                          className="icon-btn"
                          aria-label={`Open PDF of ${inv.invoice_number}`}
                          title="Open PDF"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No invoices for this customer yet" className="py-8" />
              )}
            </div>
          </>
        )}
      </Modal>

      {/* Add customer */}
      <Modal
        open={isAddModalOpen}
        onClose={closeAdd}
        busy={createMutation.isPending}
        title="Add customer"
        description="Only the name and area are required."
        footer={
          <>
            <button type="button" onClick={closeAdd} disabled={createMutation.isPending} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" form="add-customer-form" disabled={createMutation.isPending} aria-busy={createMutation.isPending} className="btn-primary">
              {createMutation.isPending ? 'Saving…' : 'Save customer'}
            </button>
          </>
        }
      >
        <form id="add-customer-form" noValidate onSubmit={handleAddSubmit} className="flex flex-col gap-4">
          <div>
            <label htmlFor={f.name} className="field-label">
              Customer / shop name *
            </label>
            <input
              id={f.name}
              type="text"
              value={newCustomer.name}
              onChange={(e) => {
                setNewCustomer({ ...newCustomer, name: e.target.value })
                if (formErrors.name) setFormErrors({ ...formErrors, name: undefined })
              }}
              placeholder="e.g. Laxmi Hardware"
              aria-invalid={formErrors.name ? true : undefined}
              aria-describedby={formErrors.name ? `${f.name}-err` : undefined}
              className="field-input"
            />
            {formErrors.name && (
              <p id={`${f.name}-err`} className="field-error">
                {formErrors.name}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={f.area} className="field-label">
                Area / location *
              </label>
              <input
                id={f.area}
                type="text"
                value={newCustomer.area}
                onChange={(e) => {
                  setNewCustomer({ ...newCustomer, area: e.target.value })
                  if (formErrors.area) setFormErrors({ ...formErrors, area: undefined })
                }}
                placeholder="e.g. Hyderabad"
                aria-invalid={formErrors.area ? true : undefined}
                aria-describedby={formErrors.area ? `${f.area}-err` : undefined}
                className="field-input"
              />
              {formErrors.area && (
                <p id={`${f.area}-err`} className="field-error">
                  {formErrors.area}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={f.phone} className="field-label">
                Phone
              </label>
              <input
                id={f.phone}
                type="tel"
                autoComplete="tel"
                value={newCustomer.phone}
                onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                placeholder="+91 98765 43210"
                className="field-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={f.email} className="field-label">
                Email <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <input
                id={f.email}
                type="email"
                value={newCustomer.email}
                onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
                placeholder="customer@example.com"
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor={f.gstin} className="field-label">
                GSTIN <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <input
                id={f.gstin}
                type="text"
                value={newCustomer.gstin}
                onChange={(e) => setNewCustomer({ ...newCustomer, gstin: e.target.value })}
                placeholder="36ABCDE1234F1Z5"
                maxLength={15}
                className="field-input uppercase placeholder:normal-case"
              />
            </div>
          </div>

          <div>
            <label htmlFor={f.address} className="field-label">
              Billing address
            </label>
            <textarea
              id={f.address}
              rows={2}
              value={newCustomer.billing_address}
              onChange={(e) => setNewCustomer({ ...newCustomer, billing_address: e.target.value })}
              placeholder="Street, market or complex"
              className="field-input h-auto py-2.5"
            />
          </div>
        </form>
      </Modal>
    </div>
  )
}
