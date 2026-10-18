import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search,
  Plus,
  MapPin,
  Trash2,
  ChevronDown,
  X,
  Download,
  ExternalLink
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customersApi, invoicesApi } from '@/services/api'
import type { Customer, Invoice } from '@/types'
import { formatCurrency, formatDate } from '@/lib/utils'
import { toast } from 'sonner'

export const CustomersPage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('spend')
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)

  // New Customer Form state
  const [newCustomer, setNewCustomer] = useState({
    name: '',
    business_name: '',
    phone: '',
    email: '',
    gstin: '',
    area: 'Wholesale',
    billing_address: '',
  })

  // Fetch customers
  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['customers', search, sortBy],
    queryFn: () => customersApi.list({ search, sort_by: sortBy }),
  })

  // Fetch invoices for selected customer in modal
  const { data: customerInvoices } = useQuery({
    queryKey: ['customerInvoices', selectedCustomer?.id],
    queryFn: () => invoicesApi.list({ customer_id: selectedCustomer?.id }),
    enabled: !!selectedCustomer?.id,
  })

  // Create customer mutation
  const createMutation = useMutation({
    mutationFn: customersApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success('Customer added successfully!')
      setIsAddModalOpen(false)
      setNewCustomer({
        name: '',
        business_name: '',
        phone: '',
        email: '',
        gstin: '',
        area: 'Wholesale',
        billing_address: '',
      })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to create customer.')
    },
  })

  // Delete/Archive mutation
  const deleteMutation = useMutation({
    mutationFn: customersApi.delete,
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(data.message || 'Customer deleted or archived.')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to delete customer.')
    },
  })

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCustomer.name || !newCustomer.area) {
      toast.error('Customer name and area are required.')
      return
    }
    createMutation.mutate({
      ...newCustomer,
      business_name: newCustomer.business_name || newCustomer.name,
    })
  }

  const avatarColors = ['#E0E7FF', '#DCFCE7', '#FDE7D7', '#FEF3C7', '#F3E8FF', '#FCE7F3']

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-[#111827] tracking-tight">Customers</h1>
          <p className="text-[12px] text-[#6B7280] mt-0.5">
            Customer directory, purchase frequency and total spend
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="h-[40px] px-5 bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] text-[#111827] rounded-full text-[12px] font-semibold flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 text-[#2F66F6]" />
            Add customer
          </button>

          <button
            onClick={() => navigate('/create-invoice')}
            className="h-[40px] px-5 bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white rounded-full text-[12px] font-semibold flex items-center gap-2 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 text-white" />
            New invoice
          </button>
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          {/* Search Input */}
          <div className="w-[320px] h-[39px] px-3.5 bg-white border border-[#EEF0F4] rounded-full flex items-center gap-2.5 focus-within:border-[#2F66F6] shadow-sm">
            <Search className="w-4 h-4 text-[#6B7280]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or area"
              className="w-full text-[12px] text-[#111827] placeholder-[#9CA3AF] bg-transparent outline-none"
            />
          </div>

          {/* Total accounts badge */}
          <div className="px-3.5 py-1.5 rounded-full bg-[#EAF1FF] text-[#2F66F6] text-[11px] font-semibold">
            Total accounts: {customers.length}
          </div>
        </div>

        {/* Sort Dropdown */}
        <div className="relative">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="h-[39px] px-4 pr-9 bg-white border border-[#EEF0F4] rounded-full text-[12px] font-medium text-[#111827] outline-none shadow-sm cursor-pointer appearance-none"
          >
            <option value="spend">Sort: Total spend</option>
            <option value="name">Sort: Name</option>
            <option value="recent">Sort: Recent order</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {/* Customer Cards Grid matching light-customers.svg */}
      {isLoading ? (
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-12 text-center text-[#6B7280]">
          Loading customers…
        </div>
      ) : customers.length === 0 ? (
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-12 text-center text-[#6B7280]">
          No customers found matching your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {customers.map((c, idx) => {
          const initial = c.name ? c.name[0].toUpperCase() : 'C'
          const bgCol = avatarColors[idx % avatarColors.length]

          return (
            <div
              key={c.id}
              className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs flex flex-col justify-between h-[210px] interactive-card group overflow-hidden"
            >
              <div>
                {/* Header with Avatar, Name, Area */}
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-[14px] text-[#111827] flex-shrink-0"
                    style={{ backgroundColor: bgCol }}
                  >
                    {initial}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-[14px] text-[#111827] truncate">{c.name}</h3>
                    <div className="flex items-center gap-1 text-[11px] text-[#6B7280] mt-0.5">
                      <MapPin className="w-3 h-3 text-[#6B7280]" />
                      <span className="truncate">{c.area}</span>
                    </div>
                  </div>
                </div>

                {/* Metrics */}
                <div className="grid grid-cols-3 gap-2 mt-3 pt-1">
                  <div>
                    <span className="text-[10px] text-[#9CA3AF] block">Total spend</span>
                    <span className="text-[14px] font-bold text-[#111827] block truncate font-mono">
                      {formatCurrency(c.total_spend)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#9CA3AF] block">Invoices</span>
                    <span className="text-[14px] font-bold text-[#111827] block font-mono">
                      {c.invoices_count}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#9CA3AF] block">Last order</span>
                    <span className="text-[12px] font-semibold text-[#111827] block truncate font-mono">
                      {c.last_order_date ? formatDate(c.last_order_date) : '—'}
                    </span>
                  </div>
                </div>

                {/* Product Tags */}
                <div className="flex items-center gap-1.5 mt-2.5 overflow-hidden">
                  {c.recent_products?.slice(0, 2).map((tag, tagIdx) => (
                    <span
                      key={tagIdx}
                      className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#EAF1FF] text-[#2F66F6] truncate max-w-[170px]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Bottom Card Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-[#EEF0F4] mt-2">
                <button
                  onClick={() => setSelectedCustomer(c)}
                  className="px-3.5 py-1.5 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/40 text-[11px] font-semibold text-[#111827] btn-press transition-all cursor-pointer shadow-xs"
                >
                  History &amp; insights
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => navigate(`/create-invoice?customer_id=${c.id}&name=${encodeURIComponent(c.name)}&area=${encodeURIComponent(c.area)}`)}
                    className="px-3 py-1.5 rounded-full bg-[#EAF1FF] hover:bg-blue-100 text-[11px] font-semibold text-[#2F66F6] btn-press transition-all cursor-pointer"
                  >
                    New invoice
                  </button>

                  <button
                    onClick={() => {
                      if (confirm(`Are you sure you want to delete or archive ${c.name}?`)) {
                        deleteMutation.mutate(c.id)
                      }
                    }}
                    className="w-7 h-7 rounded-full bg-[#FDE7EA] hover:bg-rose-200 text-[#E11D48] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                    title="Archive / Delete customer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      )}

      {/* Customer Details Modal (History & Insights) */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-2xl w-full p-6 shadow-2xl border border-[#EEF0F4] max-h-[85vh] overflow-y-auto modal-animate-enter">
            <div className="flex items-center justify-between pb-4 border-b border-[#EEF0F4]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#EAF1FF] text-[#2F66F6] flex items-center justify-center font-bold text-[16px]">
                  {selectedCustomer.name[0].toUpperCase()}
                </div>
                <div>
                  <h2 className="text-[18px] font-bold text-[#111827]">{selectedCustomer.name}</h2>
                  <p className="text-[12px] text-[#6B7280]">
                    {selectedCustomer.customer_code} • {selectedCustomer.area}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedCustomer(null)}
                className="w-8 h-8 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Customer Details Info */}
            <div className="grid grid-cols-2 gap-4 py-4 border-b border-[#EEF0F4] text-[13px]">
              <div>
                <span className="text-[11px] text-[#9CA3AF] block">Business Name</span>
                <span className="font-semibold text-[#111827]">{selectedCustomer.business_name}</span>
              </div>
              <div>
                <span className="text-[11px] text-[#9CA3AF] block">GSTIN</span>
                <span className="font-semibold text-[#111827]">{selectedCustomer.gstin || 'Unregistered'}</span>
              </div>
              <div>
                <span className="text-[11px] text-[#9CA3AF] block">Phone Number</span>
                <span className="font-semibold text-[#111827]">{selectedCustomer.phone || 'N/A'}</span>
              </div>
              <div>
                <span className="text-[11px] text-[#9CA3AF] block">Email</span>
                <span className="font-semibold text-[#111827]">{selectedCustomer.email || 'N/A'}</span>
              </div>
            </div>

            {/* Invoices List */}
            <div className="pt-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-[14px] font-bold text-[#111827]">Invoice History</h3>
                <span className="text-[12px] font-semibold text-[#2F66F6]">
                  Total: {formatCurrency(selectedCustomer.total_spend)}
                </span>
              </div>

              {customerInvoices?.items && customerInvoices.items.length > 0 ? (
                <div className="divide-y divide-[#EEF0F4] border border-[#EEF0F4] rounded-[14px] overflow-hidden">
                  {customerInvoices.items.map((inv: Invoice) => (
                    <div key={inv.id} className="p-3 flex items-center justify-between hover:bg-[#F9FAFB] transition-colors">
                      <div>
                        <button
                          onClick={() => {
                            setSelectedCustomer(null)
                            navigate(`/invoices?search=${encodeURIComponent(inv.invoice_number)}`)
                          }}
                          className="text-[13px] font-bold text-[#2F66F6] hover:underline flex items-center gap-1"
                        >
                          {inv.invoice_number}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                        <span className="text-[11px] text-[#6B7280]">{formatDate(inv.invoice_date)}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EAF1FF] text-[#2F66F6]">
                          {inv.status}
                        </span>
                        <span className="text-[13px] font-bold text-[#111827]">
                          {formatCurrency(inv.grand_total)}
                        </span>
                        <button
                          onClick={() => {
                            toast.info(`Downloading A4 PDF for ${inv.invoice_number}…`)
                            window.open(`/api/invoices/${inv.id}/pdf`, '_blank')
                          }}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center transition-all"
                          title="Download A4 PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center text-[13px] text-[#6B7280]">No linked invoices found.</div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setSelectedCustomer(null)}
                className="px-5 py-2 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Customer Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-lg w-full p-6 shadow-2xl border border-[#EEF0F4] animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-[#EEF0F4]">
              <h2 className="text-[18px] font-bold text-[#111827]">Add New Customer</h2>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="w-8 h-8 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="flex flex-col gap-4 mt-4">
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Customer / Shop Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCustomer.name}
                  onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
                  placeholder="e.g. Laxmi Hardware"
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Area / Location *
                  </label>
                  <input
                    type="text"
                    required
                    value={newCustomer.area}
                    onChange={(e) => setNewCustomer({ ...newCustomer, area: e.target.value })}
                    placeholder="e.g. Hyderabad, Wholesale"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={newCustomer.phone}
                    onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    GSTIN (Optional)
                  </label>
                  <input
                    type="text"
                    value={newCustomer.gstin}
                    onChange={(e) => setNewCustomer({ ...newCustomer, gstin: e.target.value.toUpperCase() })}
                    placeholder="36ABCDE1234F1Z5"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={newCustomer.email}
                    onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
                    placeholder="customer@domain.com"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Billing Address
                </label>
                <textarea
                  rows={2}
                  value={newCustomer.billing_address}
                  onChange={(e) => setNewCustomer({ ...newCustomer, billing_address: e.target.value })}
                  placeholder="Street address, Market complex..."
                  className="w-full p-2.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EEF0F4]">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#EEF0F4] text-[13px] font-semibold text-[#111827] hover:bg-[#F9FAFB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-6 py-2 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4]"
                >
                  {createMutation.isPending ? 'Saving…' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
