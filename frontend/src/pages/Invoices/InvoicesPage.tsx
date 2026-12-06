import React, { useEffect, useId, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Search,
  Plus,
  RotateCcw,
  Eye,
  Edit2,
  Printer,
  Download,
  Trash2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { invoicesApi, customersApi } from '@/services/api'
import type { Invoice } from '@/types'
import { cn, formatCurrency, formatDate, amountToWordsINR } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner, TableSkeleton } from '@/components/ui/States'
import { useDebouncedValue } from '@/hooks/useUiHelpers'
import { toast } from 'sonner'

const PAGE_SIZE = 25

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  DRAFT: { label: 'Draft', className: 'bg-surface-hover text-ink-body border-line-strong' },
  ISSUED: { label: 'Issued', className: 'bg-primary-soft text-primary-ink border-primary-muted' },
  PARTIALLY_PAID: { label: 'Partly paid', className: 'bg-warning-soft text-warning-ink border-warning-line' },
  PAID: { label: 'Paid', className: 'bg-success-soft text-success-ink border-success-line' },
  CANCELLED: { label: 'Cancelled', className: 'bg-danger-soft text-danger-ink border-danger-line' },
}

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = STATUS_STYLES[status] || { label: status, className: 'bg-surface-hover text-ink-body border-line-strong' }
  return (
    <span className={cn('inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap', s.className)}>
      {s.label}
    </span>
  )
}

const FilterSelect: React.FC<{
  label: string
  value: string
  onChange: (v: string) => void
  children: React.ReactNode
}> = ({ label, value, onChange, children }) => {
  const id = useId()
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 pl-4 pr-9 bg-surface border border-line-strong hover:border-line-hover rounded-full text-[12.5px] font-medium text-ink outline-none cursor-pointer appearance-none transition-colors"
      >
        {children}
      </select>
      <ChevronDown className="w-3.5 h-3.5 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
    </div>
  )
}

const canTakePayment = (inv: Invoice) => inv.status !== 'CANCELLED' && Number(inv.balance_due) > 0

export const InvoicesPage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const searchId = useId()
  const paymentAmountId = useId()
  const paymentModeId = useId()

  // The header search sends ?search=…; keep it in sync with the box
  const [search, setSearch] = useState(() => searchParams.get('search') || '')
  useEffect(() => {
    const fromUrl = searchParams.get('search') || ''
    setSearch((cur) => (cur === fromUrl ? cur : fromUrl))
  }, [searchParams])

  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [timeRange, setTimeRange] = useState('')
  const [sortBy, setSortBy] = useState('created_desc')
  const [page, setPage] = useState(1)
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([])

  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null)
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<Invoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentMode, setPaymentMode] = useState('CASH')
  const [paymentError, setPaymentError] = useState('')

  const debouncedSearch = useDebouncedValue(search.trim(), 300)
  const filtersKey = [debouncedSearch, selectedCustomerId, selectedType, statusFilter, timeRange, sortBy].join('|')

  // New filters start again at page 1 and clear the selection
  useEffect(() => {
    setPage(1)
    setSelectedInvoiceIds([])
  }, [filtersKey])

  const {
    data: invoicesData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['invoices', debouncedSearch, selectedCustomerId, selectedType, statusFilter, timeRange, sortBy, page],
    queryFn: () =>
      invoicesApi.list({
        search: debouncedSearch || undefined,
        customer_id: selectedCustomerId || undefined,
        invoice_type: selectedType || undefined,
        status_filter: statusFilter || undefined,
        time_range: timeRange || undefined,
        sort_by: sortBy,
        page,
        page_size: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  })

  const { data: fullInvoiceData, isLoading: isDetailsLoading } = useQuery({
    queryKey: ['invoiceDetails', viewInvoice?.id],
    queryFn: () => invoicesApi.get(viewInvoice!.id),
    enabled: !!viewInvoice?.id,
  })

  const { data: customers = [] } = useQuery({
    queryKey: ['customersDropdown'],
    queryFn: () => customersApi.list(),
  })

  const refreshAfterChange = () => {
    queryClient.invalidateQueries({ queryKey: ['invoices'] })
    queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
    queryClient.invalidateQueries({ queryKey: ['invoiceDetails'] })
  }

  const deleteMutation = useMutation({
    mutationFn: (id: string) => invoicesApi.delete(id),
    onSuccess: (data: any) => {
      refreshAfterChange()
      toast.success(data?.message || 'Invoice removed.')
      setSelectedInvoiceIds((prev) => prev.filter((id) => id !== data?.id))
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not remove the invoice.')),
  })

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => invoicesApi.bulkDelete(ids),
    onSuccess: (data: any) => {
      refreshAfterChange()
      toast.success(data?.message || 'Selected invoices removed.')
      setSelectedInvoiceIds([])
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not remove the selected invoices.')),
  })

  const paymentMutation = useMutation({
    mutationFn: (v: { id: string; amount: number; payment_mode: string }) =>
      invoicesApi.recordPayment(v.id, { amount: v.amount, payment_mode: v.payment_mode }),
    onSuccess: () => {
      refreshAfterChange()
      toast.success('Payment recorded.')
      closePayment()
    },
    onError: (err) => setPaymentError(getApiErrorMessage(err, 'Could not record the payment.')),
  })

  const openPayment = (inv: Invoice) => {
    setPaymentModalInvoice(inv)
    setPaymentAmount(String(Number(inv.balance_due)))
    setPaymentMode('CASH')
    setPaymentError('')
  }
  const closePayment = () => {
    setPaymentModalInvoice(null)
    setPaymentAmount('')
    setPaymentError('')
  }
  const submitPayment = () => {
    if (!paymentModalInvoice) return
    const amount = parseFloat(paymentAmount)
    const balance = Number(paymentModalInvoice.balance_due)
    if (!Number.isFinite(amount) || amount <= 0) return setPaymentError('Enter an amount greater than 0.')
    if (amount > balance + 0.001) return setPaymentError(`The amount can't be more than the balance of ${formatCurrency(balance)}.`)
    setPaymentError('')
    paymentMutation.mutate({ id: paymentModalInvoice.id, amount, payment_mode: paymentMode })
  }

  const confirmRemove = (inv: Invoice) => {
    const paid = Number(inv.amount_paid) > 0
    if (paid) {
      toast.error(`Invoice ${inv.invoice_number} has payments recorded and can't be removed.`)
      return
    }
    const what =
      inv.status === 'DRAFT'
        ? `Delete draft ${inv.invoice_number}? This can't be undone.`
        : `Cancel invoice ${inv.invoice_number}?\n\nIt stays on record as Cancelled and no longer counts in totals.`
    if (window.confirm(what)) deleteMutation.mutate(inv.id)
  }

  const handleResetFilters = () => {
    setSearch('')
    if (searchParams.get('search')) setSearchParams({}, { replace: true })
    setSelectedCustomerId('')
    setSelectedType('')
    setStatusFilter('')
    setTimeRange('')
    setSortBy('created_desc')
  }

  const pdfUrl = (id: string) => `/api/invoices/${id}/pdf`

  const invoices = invoicesData?.items || []
  const totalCount = invoicesData?.total_count ?? 0
  const totalFilteredRevenue = invoicesData?.total_filtered_revenue || 0
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const firstRow = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const lastRow = Math.min(page * PAGE_SIZE, totalCount)
  const hasFilters = Boolean(debouncedSearch || selectedCustomerId || selectedType || statusFilter || timeRange)
  const allOnPageSelected = invoices.length > 0 && invoices.every((inv) => selectedInvoiceIds.includes(inv.id))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Invoices"
        description="Search, filter and manage every saved customer invoice."
        actions={
          <button type="button" onClick={() => navigate('/create-invoice')} className="btn-primary">
            <Plus className="w-4 h-4" aria-hidden="true" />
            New invoice
          </button>
        }
      />

      {/* Filters */}
      <div className="card p-4 flex items-center gap-3 flex-wrap" role="search" aria-label="Filter invoices">
        <div className="flex-1 min-w-[240px] h-10 px-4 bg-surface-sunken border border-line-strong rounded-full flex items-center gap-2.5 focus-within:border-primary focus-within:bg-surface focus-within:ring-4 focus-within:ring-primary/10 transition-all">
          <Search className="w-4 h-4 text-ink-muted flex-shrink-0" aria-hidden="true" />
          <label htmlFor={searchId} className="sr-only">
            Search invoices
          </label>
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Invoice no., customer, area or product"
            className="focus-ring-none w-full text-[12.5px] text-ink placeholder-ink-faint bg-transparent outline-none"
          />
          {isFetching && !isLoading && <Spinner className="w-3.5 h-3.5" label="Updating results" />}
        </div>

        <FilterSelect label="Customer" value={selectedCustomerId} onChange={setSelectedCustomerId}>
          <option value="">All customers</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Status" value={statusFilter} onChange={setStatusFilter}>
          <option value="">All statuses</option>
          <option value="ISSUED">Issued</option>
          <option value="PARTIALLY_PAID">Partly paid</option>
          <option value="PAID">Paid</option>
          <option value="DRAFT">Draft</option>
          <option value="CANCELLED">Cancelled</option>
        </FilterSelect>
        <FilterSelect label="Date range" value={timeRange} onChange={setTimeRange}>
          <option value="">All time</option>
          <option value="30days">Last 30 days</option>
          <option value="this_month">This month</option>
          <option value="last_month">Last month</option>
        </FilterSelect>
        <FilterSelect label="Invoice type" value={selectedType} onChange={setSelectedType}>
          <option value="">All types</option>
          <option value="CURRENT">Current bill</option>
          <option value="ALL_BILLS">All bills</option>
        </FilterSelect>
        <FilterSelect label="Sort by" value={sortBy} onChange={setSortBy}>
          <option value="created_desc">Recently created</option>
          <option value="date_desc">Invoice date, newest first</option>
          <option value="date_asc">Invoice date, oldest first</option>
          <option value="amount_desc">Amount, highest first</option>
          <option value="amount_asc">Amount, lowest first</option>
        </FilterSelect>

        <button type="button" onClick={handleResetFilters} disabled={!hasFilters && sortBy === 'created_desc'} className="btn-secondary">
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      {/* Result summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]" aria-live="polite">
        <span className="font-semibold text-ink">
          {isLoading ? 'Loading invoices…' : totalCount === 0 ? 'No invoices' : `Showing ${firstRow}–${lastRow} of ${totalCount} ${totalCount === 1 ? 'invoice' : 'invoices'}`}
        </span>
        {!isLoading && totalCount > 0 && (
          <span className="font-semibold text-primary-ink">
            {hasFilters ? 'Filtered' : 'Total'} revenue: {formatCurrency(totalFilteredRevenue)}
          </span>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {isError ? (
          <ErrorState title="Couldn't load invoices" error={error} onRetry={() => refetch()} />
        ) : !isLoading && invoices.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={Search}
              title="No invoices match these filters"
              description="Try a different search or clear the filters."
              action={
                <button type="button" onClick={handleResetFilters} className="btn-secondary btn-sm">
                  Clear filters
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={FileText}
              title="No invoices yet"
              description="Create your first invoice to see it here."
              action={
                <button type="button" onClick={() => navigate('/create-invoice')} className="btn-primary btn-sm">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New invoice
                </button>
              }
            />
          )
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', isFetching && !isLoading && 'opacity-70')}>
            <table className="w-full text-left border-collapse min-w-[980px]">
              <caption className="sr-only">Invoices</caption>
              <thead>
                <tr className="table-head">
                  <th scope="col" className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all invoices on this page"
                      checked={allOnPageSelected}
                      disabled={invoices.length === 0}
                      onChange={() =>
                        setSelectedInvoiceIds(allOnPageSelected ? [] : invoices.map((inv) => inv.id))
                      }
                      className="w-4 h-4 rounded border-line-hover accent-primary cursor-pointer"
                    />
                  </th>
                  <th scope="col" className="py-3 px-3">Invoice #</th>
                  <th scope="col" className="py-3 px-4">Customer</th>
                  <th scope="col" className="py-3 px-3">Date</th>
                  <th scope="col" className="py-3 px-3">Type</th>
                  <th scope="col" className="py-3 px-3">Status</th>
                  <th scope="col" className="py-3 px-3 text-right">Items</th>
                  <th scope="col" className="py-3 px-4 text-right">Total</th>
                  <th scope="col" className="py-3 px-4 text-right">Balance</th>
                  <th scope="col" className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-[12.5px]">
                {isLoading ? (
                  <TableSkeleton columns={10} />
                ) : (
                  invoices.map((inv) => {
                    const isSelected = selectedInvoiceIds.includes(inv.id)
                    const cancelled = inv.status === 'CANCELLED'
                    return (
                      <tr key={inv.id} className={cn('table-row-hover', isSelected && 'bg-primary-soft/50', cancelled && 'text-ink-muted')}>
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            aria-label={`Select invoice ${inv.invoice_number}`}
                            checked={isSelected}
                            onChange={() =>
                              setSelectedInvoiceIds((prev) =>
                                prev.includes(inv.id) ? prev.filter((x) => x !== inv.id) : [...prev, inv.id]
                              )
                            }
                            className="w-4 h-4 rounded border-line-hover accent-primary cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => setViewInvoice(inv)}
                            className="font-bold text-primary-ink hover:underline font-mono cursor-pointer rounded text-left whitespace-nowrap"
                          >
                            {inv.invoice_number}
                          </button>
                        </td>
                        <td className="py-3 px-4">
                          <span className={cn('font-semibold', cancelled ? 'text-ink-muted line-through' : 'text-ink')}>
                            {inv.customer_name_snapshot}
                          </span>
                          {inv.customer_area_snapshot && (
                            <span className="block text-[11px] text-ink-muted">{inv.customer_area_snapshot}</span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-ink">{formatDate(inv.invoice_date)}</td>
                        <td className="py-3 px-3 whitespace-nowrap text-ink-body">
                          {inv.invoice_type === 'CURRENT' ? 'Current' : 'All bills'}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge status={inv.status} />
                        </td>
                        <td className="py-3 px-3 text-right text-ink-secondary">{inv.items_count}</td>
                        <td className="py-3 px-4 text-right font-bold text-[13px] text-ink font-mono whitespace-nowrap">
                          {formatCurrency(inv.grand_total)}
                        </td>
                        <td
                          className={cn(
                            'py-3 px-4 text-right font-mono whitespace-nowrap',
                            Number(inv.balance_due) > 0 && !cancelled ? 'font-semibold text-warning-ink' : 'text-ink-muted'
                          )}
                        >
                          {cancelled ? '—' : formatCurrency(inv.balance_due)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button type="button" onClick={() => setViewInvoice(inv)} className="icon-btn" aria-label={`View invoice ${inv.invoice_number}`} title="View details">
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/invoices/edit/${inv.id}`)}
                              disabled={cancelled}
                              className="icon-btn"
                              aria-label={`Edit invoice ${inv.invoice_number}`}
                              title={cancelled ? 'Cancelled invoices cannot be edited' : 'Edit'}
                            >
                              <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openPayment(inv)}
                              disabled={!canTakePayment(inv)}
                              className="icon-btn"
                              aria-label={`Record payment for ${inv.invoice_number}`}
                              title={canTakePayment(inv) ? 'Record payment' : 'Nothing left to pay'}
                            >
                              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <a
                              href={pdfUrl(inv.id)}
                              target="_blank"
                              rel="noopener"
                              className="icon-btn"
                              aria-label={`Open PDF of ${inv.invoice_number} to print or download`}
                              title="PDF (print or download)"
                            >
                              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                            <button
                              type="button"
                              onClick={() => confirmRemove(inv)}
                              disabled={cancelled || deleteMutation.isPending}
                              className="icon-btn-danger"
                              aria-label={`${inv.status === 'DRAFT' ? 'Delete' : 'Cancel'} invoice ${inv.invoice_number}`}
                              title={cancelled ? 'Already cancelled' : inv.status === 'DRAFT' ? 'Delete draft' : 'Cancel invoice'}
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {!isError && totalCount > PAGE_SIZE && (
          <nav aria-label="Invoice pages" className="flex items-center justify-between gap-3 px-4 py-3 border-t border-line bg-surface-muted">
            <span className="text-[12px] text-ink-secondary">
              Page {page} of {pageCount}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary btn-sm" disabled={page <= 1 || isFetching} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Previous
              </button>
              <button type="button" className="btn-secondary btn-sm" disabled={page >= pageCount || isFetching} onClick={() => setPage((p) => p + 1)}>
                Next
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </nav>
        )}
      </div>

      {/* Bulk actions */}
      {selectedInvoiceIds.length > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 glass-dropdown rounded-full px-5 py-2.5 shadow-float flex items-center gap-3 z-40 animate-fade-up max-w-[calc(100vw-32px)] flex-wrap justify-center"
        >
          <span className="text-[13px] font-bold text-ink">
            {selectedInvoiceIds.length} selected
          </span>
          <span className="h-4 w-px bg-surface-strong" aria-hidden="true"></span>
          <button
            type="button"
            onClick={() => {
              selectedInvoiceIds.forEach((id) => window.open(pdfUrl(id), '_blank'))
            }}
            className="btn-primary btn-sm"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Open PDFs
          </button>
          <button
            type="button"
            disabled={bulkDeleteMutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Remove ${selectedInvoiceIds.length} selected invoice(s)?\n\nUnpaid invoices are cancelled and kept on record, drafts are deleted, and invoices with payments are skipped.`
                )
              ) {
                bulkDeleteMutation.mutate(selectedInvoiceIds)
              }
            }}
            className="btn-danger btn-sm"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            {bulkDeleteMutation.isPending ? 'Removing…' : 'Remove'}
          </button>
          <button type="button" onClick={() => setSelectedInvoiceIds([])} className="text-[12px] font-semibold text-ink-secondary hover:text-ink px-2 rounded">
            Clear selection
          </button>
        </div>
      )}

      {/* Invoice details */}
      <Modal
        open={!!viewInvoice}
        onClose={() => setViewInvoice(null)}
        size="xl"
        title={viewInvoice ? `Invoice ${viewInvoice.invoice_number}` : ''}
        headerExtra={viewInvoice ? <StatusBadge status={viewInvoice.status} /> : null}
        description={viewInvoice ? `Dated ${formatDate(viewInvoice.invoice_date)} · Sri Laxmi Gayatri Traders` : undefined}
        footer={
          viewInvoice && (
            <>
              <a href={pdfUrl(viewInvoice.id)} target="_blank" rel="noopener" className="btn-secondary btn-sm">
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print / PDF
              </a>
              {viewInvoice.status !== 'CANCELLED' && (
                <button
                  type="button"
                  onClick={() => {
                    const id = viewInvoice.id
                    setViewInvoice(null)
                    navigate(`/invoices/edit/${id}`)
                  }}
                  className="btn-secondary btn-sm"
                >
                  <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Edit
                </button>
              )}
              {canTakePayment(viewInvoice) && (
                <button
                  type="button"
                  onClick={() => {
                    const inv = viewInvoice
                    setViewInvoice(null)
                    openPayment(inv)
                  }}
                  className="btn-primary btn-sm"
                >
                  <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                  Record payment
                </button>
              )}
            </>
          )
        }
      >
        {viewInvoice && (
          <div className="space-y-4">
            <dl className="border border-line rounded-[14px] bg-surface-muted p-4 grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6 text-[12.5px]">
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Bill to</dt>
                <dd className="font-bold text-ink text-[13.5px]">{viewInvoice.customer_name_snapshot}</dd>
                {viewInvoice.customer_area_snapshot && <dd className="text-ink-secondary">{viewInvoice.customer_area_snapshot}</dd>}
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Invoice type</dt>
                <dd className="font-semibold text-ink">
                  {viewInvoice.invoice_type === 'CURRENT' ? 'Current bill only' : 'All bills (with history)'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Paid</dt>
                <dd className="font-semibold text-success-ink font-mono">{formatCurrency(viewInvoice.amount_paid)}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Balance due</dt>
                <dd className="font-semibold text-ink font-mono">
                  {viewInvoice.status === 'CANCELLED' ? '—' : formatCurrency(viewInvoice.balance_due)}
                </dd>
              </div>
            </dl>

            {isDetailsLoading ? (
              <LoadingState label="Loading line items…" className="py-8" />
            ) : (
              <div className="border border-line rounded-[14px] overflow-x-auto">
                <table className="w-full text-left text-[12.5px] min-w-[520px]">
                  <caption className="sr-only">Line items</caption>
                  <thead className="table-head">
                    <tr>
                      <th scope="col" className="py-2.5 px-3.5 text-center w-14">#</th>
                      <th scope="col" className="py-2.5 px-4">Description</th>
                      <th scope="col" className="py-2.5 px-3 text-right w-20">Qty</th>
                      <th scope="col" className="py-2.5 px-4 text-right w-32">Unit price</th>
                      <th scope="col" className="py-2.5 px-4 text-right w-32">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {(fullInvoiceData?.items || []).map((it: any, idx: number) => {
                      const qty = Number(it.quantity || 0)
                      const unit = Number(it.unit_price || 0)
                      return (
                        <tr key={it.id || idx}>
                          <td className="py-2.5 px-3.5 text-center text-ink-muted">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-semibold text-ink">{it.product_name_snapshot}</td>
                          <td className="py-2.5 px-3 text-right text-ink-body">{qty}</td>
                          <td className="py-2.5 px-4 text-right text-ink-body font-mono">{formatCurrency(unit)}</td>
                          <td className="py-2.5 px-4 text-right font-bold text-ink font-mono">
                            {formatCurrency(it.line_total ?? qty * unit)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    {Number(fullInvoiceData?.extra_charges) > 0 && (
                      <tr className="border-t border-line text-[12.5px]">
                        <td colSpan={4} className="py-2.5 px-4 text-right text-ink-secondary">
                          {fullInvoiceData?.extra_charges_description || 'Extra charges'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold font-mono text-ink">
                          {formatCurrency(fullInvoiceData?.extra_charges)}
                        </td>
                      </tr>
                    )}
                    <tr className="bg-surface-emphasis text-ink-inverse">
                      <td colSpan={4} className="py-3 px-4 text-right text-[11px] font-bold uppercase tracking-wider text-ink-inverse/75">
                        Grand total
                      </td>
                      <td className="py-3 px-4 text-right text-[16px] font-extrabold font-mono">
                        {formatCurrency(viewInvoice.grand_total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {(fullInvoiceData?.custom_fields?.length ?? 0) > 0 && (
              <div className="border border-line rounded-[14px] p-4">
                <span className="text-[11px] font-bold text-ink-muted uppercase tracking-wider block mb-2">Additional details</span>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px]">
                  {fullInvoiceData!.custom_fields!.map((f) => (
                    <div key={f.key} className="min-w-0">
                      <dt className="text-ink-muted">
                        {f.label}
                        {!f.show_on_pdf && <span className="ml-1 text-[10.5px]">(not printed)</span>}
                      </dt>
                      <dd className="font-semibold text-ink whitespace-pre-line break-words">
                        {f.type === 'checkbox' ? (f.value === 'true' ? 'Yes' : 'No') : f.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="border border-accent-line bg-accent-soft rounded-[14px] p-4">
              <span className="text-[11px] font-bold text-accent-ink uppercase tracking-wider block mb-1">Amount in words</span>
              <span className="text-[13px] font-bold text-accent-ink leading-snug">{amountToWordsINR(viewInvoice.grand_total)}</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Record payment */}
      <Modal
        open={!!paymentModalInvoice}
        onClose={closePayment}
        busy={paymentMutation.isPending}
        size="sm"
        title="Record payment"
        description={paymentModalInvoice ? `${paymentModalInvoice.invoice_number} · ${paymentModalInvoice.customer_name_snapshot}` : undefined}
        footer={
          <>
            <button type="button" onClick={closePayment} disabled={paymentMutation.isPending} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" form="payment-form" disabled={paymentMutation.isPending} aria-busy={paymentMutation.isPending} className="btn-primary">
              {paymentMutation.isPending ? 'Saving…' : 'Record payment'}
            </button>
          </>
        }
      >
        {paymentModalInvoice && (
          <form
            id="payment-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              submitPayment()
            }}
            className="flex flex-col gap-4"
          >
            <dl className="rounded-[12px] bg-surface-sunken border border-line p-3 text-[13px] flex flex-col gap-1">
              <div className="flex justify-between text-ink-secondary">
                <dt>Invoice total</dt>
                <dd className="font-semibold text-ink font-mono">{formatCurrency(paymentModalInvoice.grand_total)}</dd>
              </div>
              <div className="flex justify-between text-ink-secondary">
                <dt>Balance due</dt>
                <dd className="font-bold text-primary-ink font-mono">{formatCurrency(paymentModalInvoice.balance_due)}</dd>
              </div>
            </dl>

            <div>
              <label htmlFor={paymentAmountId} className="field-label">
                Amount received (₹)
              </label>
              <input
                id={paymentAmountId}
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                max={paymentModalInvoice.balance_due}
                value={paymentAmount}
                onChange={(e) => {
                  setPaymentAmount(e.target.value)
                  setPaymentError('')
                }}
                aria-invalid={paymentError ? true : undefined}
                aria-describedby={paymentError ? `${paymentAmountId}-err` : undefined}
                className="field-input"
              />
              {paymentError && (
                <p id={`${paymentAmountId}-err`} role="alert" className="field-error">
                  {paymentError}
                </p>
              )}
            </div>

            <div>
              <label htmlFor={paymentModeId} className="field-label">
                Payment mode
              </label>
              <select id={paymentModeId} value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="field-input">
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="NEFT">Bank transfer (NEFT/RTGS)</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
