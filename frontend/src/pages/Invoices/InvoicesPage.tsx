import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
  X,
  CreditCard,
  Package
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { invoicesApi, customersApi } from '@/services/api'
import type { Invoice } from '@/types'
import { formatCurrency, formatDate, amountToWordsINR } from '@/lib/utils'
import { toast } from 'sonner'

export const InvoicesPage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('')
  const [selectedType, setSelectedType] = useState<string>('')
  const [timeRange, setTimeRange] = useState<string>('')
  const [sortBy, setSortBy] = useState<string>('created_desc')
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([])

  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null)
  const [paymentModalInvoice, setPaymentModalInvoice] = useState<Invoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState<string>('')
  const [paymentMode, setPaymentMode] = useState<string>('CASH')

  // Fetch invoices with filters
  const { data: invoicesData } = useQuery({
    queryKey: ['invoices', search, selectedCustomerId, selectedType, timeRange, sortBy],
    queryFn: () =>
      invoicesApi.list({
        search: search || undefined,
        customer_id: selectedCustomerId || undefined,
        invoice_type: selectedType || undefined,
        time_range: timeRange || undefined,
        sort_by: sortBy,
      }),
  })

  // Fetch detailed invoice for modal view
  const { data: fullInvoiceData, isLoading: isDetailsLoading } = useQuery({
    queryKey: ['invoiceDetails', viewInvoice?.id],
    queryFn: () => invoicesApi.get(viewInvoice!.id),
    enabled: !!viewInvoice?.id,
  })

  // Fetch customers for filter dropdown
  const { data: customers = [] } = useQuery({
    queryKey: ['customersDropdown'],
    queryFn: () => customersApi.list(),
  })

  // Delete invoice mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => invoicesApi.delete(id),
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(data?.message || 'Invoice removed.')
      setSelectedInvoiceIds((prev) => prev.filter((id) => id !== data?.id))
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to delete invoice.')
    },
  })

  // Bulk delete mutation
  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => invoicesApi.bulkDelete(ids),
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(data?.message || 'Selected invoices removed.')
      setSelectedInvoiceIds([])
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to delete selected invoices.')
    },
  })

  // Record payment mutation
  const paymentMutation = useMutation({
    mutationFn: (variables: { id: string; amount: number; payment_mode: string }) =>
      invoicesApi.recordPayment(variables.id, {
        amount: variables.amount,
        payment_mode: variables.payment_mode,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success('Payment recorded successfully!')
      setPaymentModalInvoice(null)
      setPaymentAmount('')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to record payment.')
    },
  })

  const handleResetFilters = () => {
    setSearch('')
    setSelectedCustomerId('')
    setSelectedType('')
    setTimeRange('')
    setSortBy('created_desc')
  }

  const handleDownloadPdf = (id: string, invNum: string) => {
    toast.info(`Generating A4 PDF for ${invNum}…`)
    window.open(`/api/invoices/${id}/pdf`, '_blank')
  }

  const handlePrint = (id: string) => {
    window.open(`/api/invoices/${id}/pdf`, '_blank')
  }

  const invoices = invoicesData?.items || []
  const totalCount = invoicesData?.total_count || invoices.length
  const totalFilteredRevenue = invoicesData?.total_filtered_revenue || 0

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-[#111827] tracking-tight">Invoices</h1>
          <p className="text-[12px] text-[#6B7280] mt-0.5">
            Searchable, filterable directory of all saved customer invoices
          </p>
        </div>

        <div>
          <button
            onClick={() => navigate('/create-invoice')}
            className="h-[40px] px-5 bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white rounded-full text-[12px] font-semibold flex items-center gap-2 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 text-white" />
            New invoice
          </button>
        </div>
      </div>

      {/* Filter Card matching light-invoices.svg */}
      <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-4 shadow-sm flex items-center gap-3 flex-wrap">
        {/* Search Input */}
        <div className="flex-1 min-w-[260px] h-[43px] px-4 bg-[#F9FAFB] border border-[#EEF0F4] rounded-full flex items-center gap-2.5 focus-within:border-[#2F66F6]">
          <Search className="w-4 h-4 text-[#6B7280]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice no., customer, area, product"
            className="w-full text-[12px] text-[#111827] placeholder-[#9CA3AF] bg-transparent outline-none"
          />
        </div>

        {/* Customer Select */}
        <div className="relative">
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="h-[43px] pl-4 pr-9 bg-white border border-[#EEF0F4] rounded-full text-[12px] font-medium text-[#111827] outline-none cursor-pointer appearance-none"
          >
            <option value="">All customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Time Select */}
        <div className="relative">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="h-[43px] pl-4 pr-9 bg-white border border-[#EEF0F4] rounded-full text-[12px] font-medium text-[#111827] outline-none cursor-pointer appearance-none"
          >
            <option value="">All time</option>
            <option value="30days">Last 30 days</option>
            <option value="this_month">This month</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Type Select */}
        <div className="relative">
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            className="h-[43px] pl-4 pr-9 bg-white border border-[#EEF0F4] rounded-full text-[12px] font-medium text-[#111827] outline-none cursor-pointer appearance-none"
          >
            <option value="">All types</option>
            <option value="CURRENT">Current bill</option>
            <option value="ALL_BILLS">All bills</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Sort Select */}
        <div className="relative">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="h-[43px] pl-4 pr-9 bg-white border border-[#EEF0F4] rounded-full text-[12px] font-medium text-[#111827] outline-none cursor-pointer appearance-none"
          >
            <option value="created_desc">Recently created</option>
            <option value="date_desc">Invoice date, newest first</option>
            <option value="date_asc">Invoice date, oldest first</option>
            <option value="amount_desc">Amount, highest first</option>
            <option value="amount_asc">Amount, lowest first</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Reset Button */}
        <button
          onClick={handleResetFilters}
          className="h-[42px] px-6 bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] rounded-full text-[12px] font-semibold text-[#111827] flex items-center gap-1.5 transition-all shadow-sm"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#6B7280]" />
          Reset
        </button>
      </div>

      {/* Summary Banner */}
      <div className="flex items-center justify-between text-[13px] font-bold">
        <span className="text-[#111827]">Showing {totalCount} invoices</span>
        <span className="text-[#2F66F6]">
          Total filtered revenue: {formatCurrency(totalFilteredRevenue)}
        </span>
      </div>

      {/* Table Card matching light-invoices.svg */}
      <div className="bg-white border border-[#EEF0F4] rounded-[16px] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-[#EEF0F4] text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={invoices.length > 0 && selectedInvoiceIds.length === invoices.length}
                    onChange={() => {
                      if (selectedInvoiceIds.length === invoices.length) {
                        setSelectedInvoiceIds([])
                      } else {
                        setSelectedInvoiceIds(invoices.map((inv) => inv.id))
                      }
                    }}
                    className="w-3.5 h-3.5 rounded border-gray-300 text-[#2F66F6] focus:ring-[#2F66F6] cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3">Invoice #</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-3">Area</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Items</th>
                <th className="py-3 px-4 text-right">Total Amount</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0F4] text-[12px]">
              {invoices.map((inv) => {
                const isSelected = selectedInvoiceIds.includes(inv.id)
                return (
                    <tr
                      key={inv.id}
                      className={`table-row-hover ${
                        isSelected ? 'bg-[#EAF1FF]/50' : ''
                      }`}
                    >
                    <td className="py-3.5 px-4">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {
                          setSelectedInvoiceIds((prev) =>
                            prev.includes(inv.id)
                              ? prev.filter((item) => item !== inv.id)
                              : [...prev, inv.id]
                          )
                        }}
                        className="w-3.5 h-3.5 rounded border-gray-300 text-[#2F66F6] focus:ring-[#2F66F6] cursor-pointer"
                      />
                    </td>

                    {/* Invoice # */}
                    <td className="py-3.5 px-3">
                      <button
                        onClick={() => setViewInvoice(inv)}
                        className="font-bold text-[#2F66F6] hover:underline font-mono cursor-pointer"
                      >
                        {inv.invoice_number}
                      </button>
                    </td>

                    {/* Customer */}
                    <td className="py-3.5 px-4 font-semibold text-[#111827]">
                      {inv.customer_name_snapshot}
                    </td>

                    {/* Area */}
                    <td className="py-3.5 px-3">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#F3F4F6] text-[#6B7280]">
                        {inv.customer_area_snapshot || 'Main'}
                      </span>
                    </td>

                    {/* Date */}
                    <td className="py-3.5 px-3 text-[#111827]">
                      {formatDate(inv.invoice_date)}
                    </td>

                    {/* Type */}
                    <td className="py-3.5 px-3">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#EAF1FF] text-[#2F66F6]">
                        {inv.invoice_type === 'CURRENT' ? 'Current' : 'All bills'}
                      </span>
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          inv.status === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : inv.status === 'CANCELLED'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : inv.status === 'PARTIALLY_PAID'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>

                    {/* Items */}
                    <td className="py-3.5 px-3 text-[#6B7280]">
                      {inv.items_count} {inv.items_count === 1 ? 'item' : 'items'}
                    </td>

                    {/* Total Amount */}
                    <td className="py-3.5 px-4 text-right font-bold text-[13px] text-[#111827] font-mono">
                      {formatCurrency(inv.grand_total)}
                    </td>

                    {/* 5 Actions matching SVG */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* 1. View Eye */}
                        <button
                          onClick={() => setViewInvoice(inv)}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/30 text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="View invoice details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {/* 1.5 Edit Invoice */}
                        <button
                          onClick={() => navigate(`/invoices/edit/${inv.id}`)}
                          disabled={inv.status === 'CANCELLED'}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/30 text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs disabled:opacity-40 disabled:cursor-not-allowed"
                          title={inv.status === 'CANCELLED' ? 'Cancelled invoice cannot be edited' : 'Edit invoice'}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        {/* 2. Record Payment / CreditCard */}
                        <button
                          onClick={() => {
                            setPaymentModalInvoice(inv)
                            setPaymentAmount(inv.balance_due.toString())
                          }}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/30 text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="Record payment"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                        </button>

                        {/* 3. Print */}
                        <button
                          onClick={() => handlePrint(inv.id)}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/30 text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="Print invoice"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {/* 4. Download PDF */}
                        <button
                          onClick={() => handleDownloadPdf(inv.id, inv.invoice_number)}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/30 text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="Download A4 PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        {/* 5. Delete Invoice */}
                        <button
                          onClick={() => {
                            if (confirm(`Remove invoice ${inv.invoice_number}?\n\nUnpaid invoices are cancelled and kept on record (drafts are deleted). Invoices with recorded payments cannot be removed.`)) {
                              deleteMutation.mutate(inv.id)
                            }
                          }}
                          className="w-7 h-7 rounded-[8px] bg-[#FDE7EA] hover:bg-rose-200 text-[#E11D48] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="Cancel or delete invoice"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Bulk Actions Bar */}
      {selectedInvoiceIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 glass-dropdown rounded-full px-6 py-3 shadow-float flex items-center gap-4 z-40 animate-fade-up">
          <span className="text-[13px] font-bold text-[#111827]">
            {selectedInvoiceIds.length} {selectedInvoiceIds.length === 1 ? 'invoice' : 'invoices'} selected
          </span>
          <div className="h-4 w-[1px] bg-[#EEF0F4]"></div>
          <button
            onClick={() => {
              selectedInvoiceIds.forEach((id) => {
                window.open(`/api/invoices/${id}/pdf`, '_blank')
              })
              toast.success(`Opening ${selectedInvoiceIds.length} PDF invoices for download`)
            }}
            className="px-4 py-1.5 rounded-full bg-[#2F66F6] text-white text-[12px] font-semibold hover:bg-[#2554D4] flex items-center gap-1.5 btn-press cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDFs
          </button>
          <button
            onClick={() => {
              if (confirm(`Remove ${selectedInvoiceIds.length} selected invoice(s)?\n\nUnpaid invoices are cancelled and kept on record (drafts are deleted). Invoices with recorded payments are skipped.`)) {
                bulkDeleteMutation.mutate(selectedInvoiceIds)
              }
            }}
            className="px-4 py-1.5 rounded-full bg-rose-600 text-white text-[12px] font-semibold hover:bg-rose-700 flex items-center gap-1.5 btn-press cursor-pointer shadow-xs"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete ({selectedInvoiceIds.length})
          </button>
          <button
            onClick={() => setSelectedInvoiceIds([])}
            className="text-[12px] font-semibold text-[#6B7280] hover:text-[#111827] btn-press cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Invoice Details Modal */}
      {viewInvoice && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex justify-center items-start sm:items-center"
          onClick={() => setViewInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[24px] max-w-3xl w-full shadow-2xl border border-[#EEF0F4] flex flex-col max-h-[92vh] my-auto overflow-hidden modal-animate-enter"
          >
            {/* Pinned Header */}
            <div className="flex items-center justify-between p-5 sm:p-6 pb-4 border-b border-[#EEF0F4] flex-shrink-0 bg-white">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-[18px] font-bold text-[#111827]">
                    Invoice: {viewInvoice.invoice_number}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#EAF1FF] text-[#2F66F6]">
                    {viewInvoice.status}
                  </span>
                  {viewInvoice.status !== 'CANCELLED' && (
                    <button
                      onClick={() => {
                        const id = viewInvoice.id
                        setViewInvoice(null)
                        navigate(`/invoices/edit/${id}`)
                      }}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EAF1FF] text-[#2F66F6] hover:bg-blue-100 flex items-center gap-1 transition-all cursor-pointer"
                      title="Edit this invoice"
                    >
                      <Edit2 className="w-3 h-3" />
                      Edit
                    </button>
                  )}
                </div>
                <p className="text-[12px] text-[#6B7280] mt-0.5">
                  Issued on {formatDate(viewInvoice.invoice_date)} • Sri Laxmi Gayatri Traders
                </p>
              </div>
              <button
                onClick={() => setViewInvoice(null)}
                className="w-8 h-8 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280] cursor-pointer flex-shrink-0 ml-2"
                title="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Modal Content */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 min-h-0">
              {/* BILL TO / BUYER DETAILS Card */}
              <div className="border border-[#E2E8F0] rounded-[16px] bg-[#F8FAFC] overflow-hidden shadow-xs">
                <div className="bg-[#F1F5F9] px-4 py-2 border-b border-[#E2E8F0] text-[10.5px] font-bold uppercase tracking-wider text-[#475569]">
                  BILL TO / BUYER DETAILS
                </div>
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-y-3 gap-x-6 text-[12.5px]">
                  <div className="flex items-baseline justify-between md:justify-start gap-2">
                    <span className="text-[#64748B] font-medium text-[11px] uppercase tracking-wide min-w-[110px]">Shop Name:</span>
                    <span className="font-bold text-[#0F172A] text-[13.5px]">{viewInvoice.customer_name_snapshot}</span>
                  </div>
                  <div className="flex items-baseline justify-between md:justify-start gap-2">
                    <span className="text-[#64748B] font-medium text-[11px] uppercase tracking-wide min-w-[110px]">State:</span>
                    <span className="font-semibold text-[#0F172A]">Telangana (Code: 36)</span>
                  </div>
                  <div className="flex items-baseline justify-between md:justify-start gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-[#F1F5F9]">
                    <span className="text-[#64748B] font-medium text-[11px] uppercase tracking-wide min-w-[110px]">Area / Location:</span>
                    <span className="font-semibold text-[#0F172A]">{viewInvoice.customer_area_snapshot || 'Hyderabad'}</span>
                  </div>
                  <div className="flex items-baseline justify-between md:justify-start gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-[#F1F5F9]">
                    <span className="text-[#64748B] font-medium text-[11px] uppercase tracking-wide min-w-[110px]">Payment Mode:</span>
                    <span className="font-semibold text-[#0F172A]">Cash / Credit (Wholesale)</span>
                  </div>
                </div>
              </div>

              {/* Line Items Table */}
              <div>
                {isDetailsLoading ? (
                  <div className="py-8 text-center text-[12px] text-[#6B7280]">
                    Loading invoice line items…
                  </div>
                ) : (
                  <div className="border border-[#E2E8F0] rounded-[16px] overflow-hidden shadow-xs">
                    <table className="w-full text-left text-[12.5px]">
                      <thead className="bg-[#F8FAFC] text-[10px] uppercase font-bold text-[#475569] border-b border-[#CBD5E1]">
                        <tr>
                          <th className="py-3 px-3.5 text-center w-14">S.No.</th>
                          <th className="py-3 px-4">Description of Goods</th>
                          <th className="py-3 px-3 text-center w-20">Qty</th>
                          <th className="py-3 px-4 text-right w-36">Unit Price (₹)</th>
                          <th className="py-3 px-4 text-right w-36">Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {fullInvoiceData?.items && fullInvoiceData.items.length > 0 ? (
                          fullInvoiceData.items.map((it: any, idx: number) => {
                            const qty = Number(it.quantity || 0)
                            const unitPrice = Number(it.unit_price || 0)
                            const lineAmt = qty * unitPrice
                            return (
                              <tr key={it.id || idx} className="hover:bg-[#F8FAFC]/70 transition-colors">
                                <td className="py-3 px-3.5 text-center text-[#64748B] font-medium">{idx + 1}</td>
                                <td className="py-3 px-4 font-semibold text-[#0F172A]">
                                  {it.product_name_snapshot}
                                </td>
                                <td className="py-3 px-3 text-center text-[#334155] font-medium">
                                  {qty}
                                </td>
                                <td className="py-3 px-4 text-right text-[#334155] font-mono">
                                  {formatCurrency(unitPrice)}
                                </td>
                                <td className="py-3 px-4 text-right font-bold text-[#0F172A] font-mono">
                                  {formatCurrency(lineAmt)}
                                </td>
                              </tr>
                            )
                          })
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-[#64748B] text-[12px]">
                              {viewInvoice.items_count} items recorded
                            </td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        {(() => {
                          const items = fullInvoiceData?.items || []
                          const totalQty = items.reduce((acc: number, it: any) => acc + Number(it.quantity || 0), 0)
                          return (
                            <tr className="bg-[#F8FAFC] border-t-2 border-[#CBD5E1] text-[12px] font-bold text-[#0F172A]">
                              <td colSpan={2} className="py-3 px-4 text-left">
                                Total Items: {items.length || viewInvoice.items_count}
                              </td>
                              <td className="py-3 px-3 text-center font-bold">
                                {totalQty > 0 ? totalQty : ''}
                              </td>
                              <td className="py-3 px-4 text-right text-[#475569] font-semibold">
                                Current Order Total:
                              </td>
                              <td className="py-3 px-4 text-right font-extrabold text-[#0F172A] font-mono">
                                {formatCurrency(viewInvoice.grand_total)}
                              </td>
                            </tr>
                          )
                        })()}
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {/* Bottom Section: Amount in Words + Grand Total */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Left Column (7 cols): Amount Chargeable in Words */}
                <div className="md:col-span-7 border border-[#DDD6FE] bg-[#FAF5FF] rounded-[16px] p-4 flex flex-col justify-center shadow-xs">
                  <span className="text-[10px] font-bold text-[#7C3AED] uppercase tracking-wider block mb-1">
                    AMOUNT CHARGEABLE (IN WORDS):
                  </span>
                  <span className="text-[13px] font-bold text-[#1E1B4B] leading-snug">
                    {amountToWordsINR(viewInvoice.grand_total)}
                  </span>
                </div>

                {/* Right Column (5 cols): Order Total & Grand Total */}
                <div className="md:col-span-5 border border-[#E2E8F0] bg-white rounded-[16px] overflow-hidden shadow-xs flex flex-col justify-between">
                  <div className="p-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex justify-between items-center text-[12px]">
                    <span className="text-[#475569] font-medium">Current Order Total:</span>
                    <span className="font-bold text-[#0F172A] font-mono">
                      {formatCurrency(viewInvoice.grand_total)}
                    </span>
                  </div>
                  <div className="p-3.5 bg-[#0F172A] text-white flex justify-between items-center">
                    <span className="text-[11px] font-extrabold text-[#CBD5E1] tracking-wider uppercase">
                      GRAND TOTAL:
                    </span>
                    <span className="text-[20px] font-extrabold text-white font-mono">
                      {formatCurrency(viewInvoice.grand_total)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pinned Footer with Action Buttons */}
            <div className="p-4 sm:p-5 border-t border-[#EEF0F4] flex flex-wrap items-center justify-between gap-3 flex-shrink-0 bg-[#F8FAFC] rounded-b-[24px]">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => handleDownloadPdf(viewInvoice.id, viewInvoice.invoice_number)}
                  className="px-4 py-2 rounded-full border border-[#EEF0F4] bg-white text-[#111827] hover:bg-[#F9FAFB] text-[12px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer btn-press"
                >
                  <Download className="w-3.5 h-3.5 text-[#2F66F6]" />
                  Download PDF
                </button>
                <button
                  onClick={() => handlePrint(viewInvoice.id)}
                  className="px-4 py-2 rounded-full border border-[#EEF0F4] bg-white text-[#111827] hover:bg-[#F9FAFB] text-[12px] font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer btn-press"
                >
                  <Printer className="w-3.5 h-3.5 text-[#6B7280]" />
                  Print
                </button>
                {viewInvoice.status !== 'CANCELLED' && (
                  <button
                    onClick={() => {
                      const id = viewInvoice.id
                      setViewInvoice(null)
                      navigate(`/invoices/edit/${id}`)
                    }}
                    className="px-4 py-2 rounded-full border border-[#2F66F6]/30 bg-[#EAF1FF] text-[#2F66F6] hover:bg-blue-100 text-[12px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer btn-press"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Edit Invoice
                  </button>
                )}
                {viewInvoice.balance_due > 0 && (
                  <button
                    onClick={() => {
                      const inv = viewInvoice
                      setViewInvoice(null)
                      setPaymentModalInvoice(inv)
                      setPaymentAmount(inv.balance_due.toString())
                    }}
                    className="px-4 py-2 rounded-full bg-[#EAF1FF] text-[#2F66F6] hover:bg-blue-100 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer btn-press"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Record Payment
                  </button>
                )}
              </div>
              <button
                onClick={() => setViewInvoice(null)}
                className="px-6 py-2 rounded-full bg-[#2F66F6] text-white text-[12px] font-semibold hover:bg-[#2554D4] shadow-xs cursor-pointer btn-press ml-auto"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModalInvoice && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto p-4 flex justify-center items-start sm:items-center"
          onClick={() => setPaymentModalInvoice(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[24px] max-w-md w-full p-6 shadow-2xl border border-[#EEF0F4] my-auto animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EEF0F4]">
              <h2 className="text-[16px] font-bold text-[#111827]">
                Record Payment - {paymentModalInvoice.invoice_number}
              </h2>
              <button
                onClick={() => setPaymentModalInvoice(null)}
                className="w-7 h-7 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="py-3 text-[13px]">
              <div className="flex justify-between py-1 text-[#6B7280]">
                <span>Total Amount:</span>
                <span className="font-semibold text-[#111827]">{formatCurrency(paymentModalInvoice.grand_total)}</span>
              </div>
              <div className="flex justify-between py-1 text-[#6B7280]">
                <span>Outstanding Balance:</span>
                <span className="font-bold text-[#2F66F6]">{formatCurrency(paymentModalInvoice.balance_due)}</span>
              </div>
            </div>

            <div className="flex flex-col gap-3 mt-2">
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Payment Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  max={paymentModalInvoice.balance_due}
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Payment Mode
                </label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="NEFT">Bank Transfer (NEFT/RTGS)</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3 pt-3 border-t border-[#EEF0F4]">
              <button
                type="button"
                onClick={() => setPaymentModalInvoice(null)}
                className="px-4 py-2 rounded-full border border-[#EEF0F4] text-[13px] font-semibold text-[#111827] hover:bg-[#F9FAFB] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={paymentMutation.isPending || !paymentAmount}
                onClick={() => {
                  paymentMutation.mutate({
                    id: paymentModalInvoice.id,
                    amount: parseFloat(paymentAmount),
                    payment_mode: paymentMode,
                  })
                }}
                className="px-6 py-2 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4] cursor-pointer"
              >
                {paymentMutation.isPending ? 'Processing…' : 'Record Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
