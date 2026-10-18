import React, { useState, useEffect } from 'react'
import { useNavigate, useSearchParams, useParams, Link } from 'react-router-dom'
import {
  Package,
  Trash2,
  FileText,
  ArrowLeft,
  Edit2,
  AlertTriangle,
  Plus,
  Minus,
  CheckCircle2,
  Calendar,
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customersApi, productsApi, invoicesApi } from '@/services/api'
import type { Customer, Product } from '@/types'
import { formatCurrency, formatDate } from '@/lib/utils'
import { toast } from 'sonner'

interface AddedItem {
  id: string
  product_id?: string
  product_name: string
  sku?: string
  quantity: number
  unit_price: number
  discount: number
  tax_rate: number
  line_total: number
}

export const CreateInvoicePage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const { id: routeEditId } = useParams<{ id?: string }>()

  // Edit Mode detection
  const editId = routeEditId || searchParams.get('edit_id') || ''
  const isEditMode = Boolean(editId)

  // Pre-filled customer from query params if coming from Customers page
  const initialCustomerId = searchParams.get('customer_id') || ''
  const initialName = searchParams.get('name') || ''
  const initialArea = searchParams.get('area') || ''

  // Form States
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(initialCustomerId)
  const [shopName, setShopName] = useState<string>(initialName)
  const [area, setArea] = useState<string>(initialArea)
  const [invoiceDate, setInvoiceDate] = useState<string>(() => {
    const d = new Date()
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  })
  const [notes, setNotes] = useState<string>('')

  // Product Selection Form States
  const [productSearch, setProductSearch] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [quantity, setQuantity] = useState<string>('1')
  const [unitPrice, setUnitPrice] = useState<string>('')

  // Added Products List
  const [items, setItems] = useState<AddedItem[]>([])

  // Extra charges
  const [extraChargesDesc, setExtraChargesDesc] = useState('')
  const [extraChargesAmount, setExtraChargesAmount] = useState('')

  // Invoice Type
  const [invoiceType, setInvoiceType] = useState<'CURRENT' | 'ALL_BILLS'>('CURRENT')

  // Fetch Customers & Products for autocomplete
  const { data: customers = [] } = useQuery({
    queryKey: ['customersAutocomplete'],
    queryFn: () => customersApi.list(),
  })

  const { data: products = [] } = useQuery({
    queryKey: ['productsAutocomplete'],
    queryFn: () => productsApi.list(),
  })

  // Fetch Existing Invoice if in Edit Mode
  const {
    data: existingInvoice,
    isLoading: isLoadingExisting,
    isError: isExistingError,
  } = useQuery({
    queryKey: ['invoiceToEdit', editId],
    queryFn: () => invoicesApi.get(editId),
    enabled: isEditMode,
  })

  // Populate data when existingInvoice is loaded
  useEffect(() => {
    if (existingInvoice) {
      setSelectedCustomerId(existingInvoice.customer_id || '')
      setShopName(existingInvoice.customer_name_snapshot || '')
      setArea(existingInvoice.customer_area_snapshot || '')
      setInvoiceType(existingInvoice.invoice_type || 'CURRENT')
      setInvoiceDate(existingInvoice.invoice_date || '')
      setNotes(existingInvoice.notes || '')
      setExtraChargesDesc(existingInvoice.extra_charges_description || '')
      setExtraChargesAmount(
        existingInvoice.extra_charges ? String(existingInvoice.extra_charges) : ''
      )

      if (existingInvoice.items && existingInvoice.items.length > 0) {
        setItems(
          existingInvoice.items.map((it: any) => {
            const qty = Number(it.quantity)
            const price = Number(it.unit_price)
            const tax =
              Number(it.cgst_rate || 0) +
                Number(it.sgst_rate || 0) +
                Number(it.igst_rate || 0) || 18
            const taxable = qty * price
            const lineTotal = taxable + (taxable * tax) / 100
            return {
              id: it.id || Math.random().toString(36).substring(2, 9),
              product_id: it.product_id || undefined,
              product_name: it.product_name_snapshot,
              sku: it.sku_snapshot || undefined,
              quantity: qty,
              unit_price: price,
              discount: Number(it.discount || 0),
              tax_rate: tax,
              line_total: lineTotal,
            }
          })
        )
      }
    }
  }, [existingInvoice])

  // Set initial customer if passed in URL for create mode
  useEffect(() => {
    if (!isEditMode && initialCustomerId && customers.length > 0 && !shopName) {
      const c = customers.find((x) => x.id === initialCustomerId)
      if (c) {
        setShopName(c.name)
        setArea(c.area)
      }
    }
  }, [isEditMode, initialCustomerId, customers, shopName])

  // Select customer from suggestions
  const handleSelectCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id)
    setShopName(c.name)
    setArea(c.area)
  }

  // Select product from suggestions
  const handleSelectProduct = (p: Product) => {
    setSelectedProduct(p)
    setProductSearch(p.name)
    setUnitPrice(p.selling_price.toString())
  }

  // Add Product to Invoice
  const handleAddProduct = () => {
    const trimmedSearch = productSearch.trim()
    if (!trimmedSearch) {
      toast.error('Please enter or select a product name.')
      return
    }

    // Auto-match against catalog if typed exact name without clicking suggestion
    const matched = selectedProduct || products.find(
      (p) => p.name.trim().toLowerCase() === trimmedSearch.toLowerCase()
    )

    const effectivePrice = unitPrice !== '' ? parseFloat(unitPrice) : (matched ? Number(matched.selling_price) : NaN)
    const qty = parseFloat(quantity)

    if (isNaN(qty) || qty <= 0) {
      toast.error('Quantity must be greater than zero.')
      return
    }
    if (isNaN(effectivePrice) || effectivePrice < 0) {
      toast.error('Unit price must be a valid amount.')
      return
    }

    const taxRate = matched && matched.tax_rate !== undefined ? Number(matched.tax_rate) : 18.0
    const taxable = qty * effectivePrice
    const taxAmt = taxable * (taxRate / 100)
    const lineTotal = taxable + taxAmt

    const newItem: AddedItem = {
      id: Math.random().toString(36).substring(2, 9),
      product_id: matched?.id,
      product_name: matched ? matched.name : trimmedSearch,
      sku: matched?.sku,
      quantity: qty,
      unit_price: effectivePrice,
      discount: 0,
      tax_rate: taxRate,
      line_total: lineTotal,
    }

    setItems((prev) => [...prev, newItem])
    setProductSearch('')
    setSelectedProduct(null)
    setQuantity('1')
    setUnitPrice('')
    toast.success(`Added ${newItem.product_name} to invoice.`)
  }

  const handleRemoveItem = (id: string) => {
    setItems((prev) => prev.filter((x) => x.id !== id))
  }

  // Direct adjustments to added items
  const handleUpdateItemQty = (id: string, delta: number) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const newQty = Math.max(1, Math.round((item.quantity + delta) * 100) / 100)
          const taxable = newQty * item.unit_price
          const taxAmt = (taxable * item.tax_rate) / 100
          return {
            ...item,
            quantity: newQty,
            line_total: taxable + taxAmt,
          }
        }
        return item
      })
    )
  }

  const handleUpdateItemQtyInput = (id: string, val: string) => {
    const num = parseFloat(val)
    if (isNaN(num) || num <= 0) return
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const taxable = num * item.unit_price
          const taxAmt = (taxable * item.tax_rate) / 100
          return {
            ...item,
            quantity: num,
            line_total: taxable + taxAmt,
          }
        }
        return item
      })
    )
  }

  const handleUpdateItemPriceInput = (id: string, val: string) => {
    const num = parseFloat(val)
    if (isNaN(num) || num < 0) return
    setItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const taxable = item.quantity * num
          const taxAmt = (taxable * item.tax_rate) / 100
          return {
            ...item,
            unit_price: num,
            line_total: taxable + taxAmt,
          }
        }
        return item
      })
    )
  }

  const handleClearAll = () => {
    if (isEditMode) {
      if (confirm('Discard your unsaved edits and return to invoices?')) {
        navigate('/invoices')
      }
      return
    }

    if (items.length > 0 && !confirm('Are you sure you want to clear all added products?')) {
      return
    }
    setItems([])
    setShopName('')
    setArea('')
    setSelectedCustomerId('')
    setExtraChargesDesc('')
    setExtraChargesAmount('')
  }

  // Financial Calculations
  const productSubtotal = items.reduce((acc, curr) => acc + curr.quantity * curr.unit_price, 0)
  const totalTaxAmount = items.reduce(
    (acc, curr) => acc + (curr.quantity * curr.unit_price * curr.tax_rate) / 100,
    0
  )
  const extraCharges = parseFloat(extraChargesAmount) || 0
  const grandTotal = productSubtotal + totalTaxAmount + extraCharges

  // Create Invoice Mutation
  const createInvoiceMutation = useMutation({
    mutationFn: invoicesApi.create,
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      toast.success(`Invoice ${data.invoice_number} generated successfully!`)
      navigate('/invoices')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to generate invoice.')
    },
  })

  // Update Invoice Mutation
  const updateInvoiceMutation = useMutation({
    mutationFn: (payload: any) => invoicesApi.update(editId, payload),
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      queryClient.invalidateQueries({ queryKey: ['invoiceDetails', editId] })
      toast.success(`Invoice ${data.invoice_number} updated successfully!`)
      navigate('/invoices')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to update invoice.')
    },
  })

  const isSubmitting = createInvoiceMutation.isPending || updateInvoiceMutation.isPending
  const isCancelled = existingInvoice?.status === 'CANCELLED'

  const handleSubmitInvoice = () => {
    if (isCancelled) {
      toast.error('Cannot edit a cancelled invoice.')
      return
    }

    if (!shopName.trim()) {
      toast.error('Please enter or select a customer shop name.')
      return
    }
    if (items.length === 0) {
      toast.error('Please add at least one product to the invoice.')
      return
    }

    const payload: any = {
      customer_id: selectedCustomerId || undefined,
      shop_name: shopName.trim(),
      area: area.trim() || 'Wholesale',
      invoice_type: invoiceType,
      invoice_date: invoiceDate || undefined,
      notes: notes || undefined,
      items: items.map((it) => ({
        product_id: it.product_id || undefined,
        product_name: it.product_name,
        sku: it.sku || undefined,
        quantity: it.quantity,
        unit_price: it.unit_price,
        discount: it.discount || 0,
        tax_rate: it.tax_rate !== undefined ? it.tax_rate : 18,
      })),
      extra_charges: extraCharges,
      extra_charges_description: extraChargesDesc || undefined,
    }

    if (isEditMode) {
      updateInvoiceMutation.mutate(payload)
    } else {
      createInvoiceMutation.mutate(payload)
    }
  }

  if (isEditMode && isLoadingExisting) {
    return (
      <div className="min-h-[400px] flex flex-col items-center justify-center gap-3">
        <div className="w-9 h-9 border-3 border-[#2F66F6] border-t-transparent rounded-full animate-spin"></div>
        <p className="text-[13px] font-semibold text-[#6B7280]">
          Loading invoice details for editing…
        </p>
      </div>
    )
  }

  if (isEditMode && isExistingError) {
    return (
      <div className="bg-white border border-[#FCA5A5] rounded-[16px] p-8 text-center max-w-lg mx-auto my-12 shadow-sm">
        <AlertTriangle className="w-10 h-10 text-[#E11D48] mx-auto mb-3" />
        <h2 className="text-[18px] font-bold text-[#111827]">Invoice not found</h2>
        <p className="text-[13px] text-[#6B7280] mt-1 mb-6">
          The invoice you are trying to edit could not be loaded or may have been deleted.
        </p>
        <button
          onClick={() => navigate('/invoices')}
          className="px-6 py-2.5 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4]"
        >
          Return to Invoices
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <Link
              to="/invoices"
              className="w-8 h-8 rounded-full border border-[#EEF0F4] bg-white hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280] hover:text-[#111827] transition-all"
              title="Back to invoices"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <h1 className="text-[26px] font-bold text-[#111827] tracking-tight">
              {isEditMode ? `Edit invoice` : `Create invoice`}
            </h1>
            {isEditMode && existingInvoice && (
              <span className="px-3 py-1 rounded-full text-[11px] font-mono font-bold bg-[#EAF1FF] text-[#2F66F6] border border-[#2F66F6]/20">
                {existingInvoice.invoice_number}
              </span>
            )}
          </div>
          <p className="text-[12px] text-[#6B7280] mt-0.5 ml-11">
            {isEditMode
              ? `Modify products, quantities, prices, extra charges or customer details`
              : `Generate a professional A4 tax invoice`}
          </p>
        </div>

        {isEditMode && existingInvoice && (
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-[#6B7280]">Status:</span>
            <span
              className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                existingInvoice.status === 'PAID'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : existingInvoice.status === 'CANCELLED'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-blue-50 text-blue-700 border border-blue-200'
              }`}
            >
              {existingInvoice.status}
            </span>
          </div>
        )}
      </div>

      {/* Cancelled Warning Banner */}
      {isCancelled && (
        <div className="bg-rose-50 border border-rose-200 rounded-[14px] p-4 flex items-center gap-3 text-rose-800">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 text-rose-600" />
          <div className="text-[13px]">
            <strong className="font-semibold">Notice:</strong> This invoice has been cancelled.
            Changes cannot be saved to cancelled invoices.
          </div>
        </div>
      )}

      {/* 2-Column Grid matching UI */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (8 cols): Customer Info, Add Products, Added Products */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Card 1: Customer Information */}
          <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-xs interactive-card">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-[15px] font-bold text-[#111827]">Customer information</h2>
              {isEditMode && (
                <span className="text-[11px] text-[#2F66F6] font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Edit mode active
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#6B7280] mb-4">
              Select or enter customer and shop details
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Shop Name */}
              <div className="relative">
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Shop name
                </label>
                <input
                  type="text"
                  value={shopName}
                  disabled={isCancelled}
                  onChange={(e) => {
                    setShopName(e.target.value)
                    setSelectedCustomerId('')
                  }}
                  placeholder="Enter shop name"
                  className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all disabled:opacity-60"
                />

                {/* Autocomplete Dropdown if typing and matches exist */}
                {shopName && !selectedCustomerId && !isCancelled && (
                  <div className="absolute left-0 right-0 top-[66px] bg-white border border-[#EEF0F4] rounded-[12px] shadow-lg max-h-40 overflow-y-auto z-20 py-1">
                    {customers
                      .filter((c) => c.name.toLowerCase().includes(shopName.toLowerCase()))
                      .slice(0, 5)
                      .map((c) => (
                        <div
                          key={c.id}
                          onClick={() => handleSelectCustomer(c)}
                          className="px-3.5 py-2 text-[12px] hover:bg-[#F9FAFB] cursor-pointer flex justify-between items-center"
                        >
                          <span className="font-semibold text-[#111827]">{c.name}</span>
                          <span className="text-[11px] text-[#6B7280]">{c.area}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Area / Location */}
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Area / location
                </label>
                <input
                  type="text"
                  value={area}
                  disabled={isCancelled}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Enter area or location"
                  className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all disabled:opacity-60"
                />
              </div>

              {/* Invoice Date (Optional override) */}
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Invoice date
                </label>
                <input
                  type="date"
                  value={invoiceDate}
                  disabled={isCancelled}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all disabled:opacity-60"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Notes / Reference
                </label>
                <input
                  type="text"
                  value={notes}
                  disabled={isCancelled}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional internal remarks or reference"
                  className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          {/* Card 2: Add Products */}
          {!isCancelled && (
            <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-xs interactive-card">
              <h2 className="text-[15px] font-bold text-[#111827]">
                {isEditMode ? 'Add more products' : 'Add products'}
              </h2>
              <p className="text-[11px] text-[#6B7280] mt-0.5 mb-4">
                Add or modify items and prices for this invoice
              </p>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                {/* Product Name */}
                <div className="md:col-span-5 relative">
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Product name
                  </label>
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => {
                      setProductSearch(e.target.value)
                      setSelectedProduct(null)
                    }}
                    placeholder="Enter product name"
                    className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all"
                  />

                  {/* Products dropdown suggestions */}
                  {productSearch && !selectedProduct && (
                    <div className="absolute left-0 right-0 top-[66px] bg-white border border-[#EEF0F4] rounded-[12px] shadow-lg max-h-48 overflow-y-auto z-20 py-1">
                      {products
                        .filter((p) => p.name.toLowerCase().includes(productSearch.toLowerCase()))
                        .slice(0, 6)
                        .map((p) => (
                          <div
                            key={p.id}
                            onClick={() => handleSelectProduct(p)}
                            className="px-3.5 py-2 text-[12px] hover:bg-[#F9FAFB] cursor-pointer flex justify-between items-center"
                          >
                            <div>
                              <div className="font-semibold text-[#111827]">{p.name}</div>
                              <div className="text-[10px] text-[#9CA3AF]">{p.sku}</div>
                            </div>
                            <span className="font-bold text-[#2F66F6]">₹{p.selling_price}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                {/* Quantity */}
                <div className="md:col-span-2">
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="Qty"
                    className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all"
                  />
                </div>

                {/* Unit Price */}
                <div className="md:col-span-3">
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Unit price
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    placeholder="₹ 0.00"
                    className="w-full h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] focus:bg-white transition-all"
                  />
                </div>

                {/* Add Button */}
                <div className="md:col-span-2">
                  <button
                    type="button"
                    onClick={handleAddProduct}
                    className="w-full h-[40px] bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white font-semibold text-[13px] rounded-full flex items-center justify-center transition-all shadow-sm cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Card 3: Products Added */}
          <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-sm flex flex-col justify-between min-h-[270px]">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-[15px] font-bold text-[#111827]">
                  Products in invoice ({items.length})
                </h2>
                <span className="text-[11px] text-[#6B7280]">
                  You can edit quantities & rates inline below
                </span>
              </div>
              <p className="text-[11px] text-[#6B7280] mb-4">
                Review items or modify quantities and rates directly
              </p>

              {items.length === 0 ? (
                /* Empty state */
                <div className="w-full h-[110px] rounded-[14px] bg-[#F9FAFB] border border-dashed border-[#D1D5DB] flex flex-col items-center justify-center gap-1">
                  <Package className="w-6 h-6 text-[#9CA3AF]" />
                  <span className="text-[13px] font-semibold text-[#111827]">
                    No products added yet
                  </span>
                  <span className="text-[11px] text-[#6B7280]">
                    Add products using the form above
                  </span>
                </div>
              ) : (
                /* Added Items Table with Inline Editing */
                <div className="border border-[#EEF0F4] rounded-[12px] overflow-hidden mb-4">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-[#F7F8FA] text-[10px] font-bold text-[#9CA3AF] uppercase">
                      <tr>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-2 text-center w-32">Qty</th>
                        <th className="py-2.5 px-2 text-right w-24">Price (₹)</th>
                        <th className="py-2.5 px-2 text-right w-24">Taxable (₹)</th>
                        <th className="py-2.5 px-2 text-right">GST</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-2 text-center w-12"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF0F4]">
                      {items.map((it) => (
                        <tr key={it.id} className="hover:bg-[#F9FAFB]/60 transition-colors">
                          <td className="py-2.5 px-3 font-semibold text-[#111827]">
                            {it.product_name}
                            {it.sku && (
                              <span className="block text-[10px] text-[#9CA3AF] font-normal">
                                {it.sku}
                              </span>
                            )}
                          </td>

                          {/* Editable Quantity */}
                          <td className="py-2.5 px-2 text-center">
                            <div className="inline-flex items-center gap-1 bg-[#F9FAFB] border border-[#EEF0F4] rounded-lg p-0.5">
                              <button
                                type="button"
                                disabled={isCancelled || it.quantity <= 1}
                                onClick={() => handleUpdateItemQty(it.id, -1)}
                                className="w-6 h-6 rounded flex items-center justify-center text-[#6B7280] hover:bg-white hover:text-[#111827] disabled:opacity-40"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                disabled={isCancelled}
                                value={it.quantity}
                                onChange={(e) => handleUpdateItemQtyInput(it.id, e.target.value)}
                                className="w-12 text-center text-[12px] font-semibold text-[#111827] bg-transparent outline-none"
                              />
                              <button
                                type="button"
                                disabled={isCancelled}
                                onClick={() => handleUpdateItemQty(it.id, 1)}
                                className="w-6 h-6 rounded flex items-center justify-center text-[#6B7280] hover:bg-white hover:text-[#111827] disabled:opacity-40"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>

                          {/* Editable Price */}
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              disabled={isCancelled}
                              value={it.unit_price}
                              onChange={(e) => handleUpdateItemPriceInput(it.id, e.target.value)}
                              className="w-24 text-right px-2 py-1 bg-[#F9FAFB] border border-[#EEF0F4] rounded-md text-[12px] font-medium text-[#111827] outline-none focus:border-[#2F66F6]"
                            />
                          </td>

                          <td className="py-2.5 px-2 text-right text-[#6B7280] font-mono">
                            {formatCurrency(it.quantity * it.unit_price)}
                          </td>

                          <td className="py-2.5 px-2 text-right text-[#6B7280]">{it.tax_rate}%</td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#111827] font-mono">
                            {formatCurrency(it.line_total)}
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            <button
                              type="button"
                              disabled={isCancelled}
                              onClick={() => handleRemoveItem(it.id)}
                              className="text-[#E11D48] hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-50 transition-colors disabled:opacity-40"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Extra charges (optional) row */}
            <div className="mt-4 pt-3 border-t border-[#EEF0F4]">
              <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                Extra charges (optional)
              </label>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <input
                  type="text"
                  disabled={isCancelled}
                  value={extraChargesDesc}
                  onChange={(e) => setExtraChargesDesc(e.target.value)}
                  placeholder="e.g. Transport, delivery or packing charge"
                  className="md:col-span-8 h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] disabled:opacity-60"
                />
                <input
                  type="number"
                  step="0.01"
                  disabled={isCancelled}
                  value={extraChargesAmount}
                  onChange={(e) => setExtraChargesAmount(e.target.value)}
                  placeholder="₹ 0.00"
                  className="md:col-span-4 h-[39px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] placeholder-[#9CA3AF] outline-none focus:border-[#2F66F6] disabled:opacity-60"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (4 cols): Summary Card */}
        <div className="lg:col-span-4 bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-sm flex flex-col justify-between gap-6">
          <div>
            <h2 className="text-[15px] font-bold text-[#111827] mb-4">Invoice summary</h2>

            <div className="flex flex-col gap-2.5 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280]">Product subtotal</span>
                <span className="font-semibold text-[#111827]">
                  {formatCurrency(productSubtotal)}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[#6B7280]">GST Taxes</span>
                <span className="font-semibold text-[#111827]">
                  {formatCurrency(totalTaxAmount)}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[#6B7280]">Extra charges</span>
                <span className="font-semibold text-[#111827]">
                  {formatCurrency(extraCharges)}
                </span>
              </div>

              <div className="border-t border-dashed border-[#EEF0F4] my-2 pt-2 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-[#111827]">Grand total</span>
                <span className="text-[30px] font-bold text-[#2F66F6] tracking-tight font-mono">
                  {formatCurrency(grandTotal)}
                </span>
              </div>

              {isEditMode && existingInvoice && existingInvoice.amount_paid > 0 && (
                <div className="mt-2 p-3 bg-[#F9FAFB] rounded-[10px] border border-[#EEF0F4] text-[12px] flex flex-col gap-1">
                  <div className="flex justify-between text-[#6B7280]">
                    <span>Amount already paid:</span>
                    <span className="font-semibold text-emerald-600">
                      {formatCurrency(existingInvoice.amount_paid)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-[#111827]">
                    <span>Revised balance due:</span>
                    <span className="text-[#2F66F6]">
                      {formatCurrency(Math.max(0, grandTotal - existingInvoice.amount_paid))}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Invoice Type Radio Cards */}
            <div className="mt-6 flex flex-col gap-2.5">
              <span className="text-[13px] font-bold text-[#111827]">Invoice type</span>

              {/* Option 1: Current bill only */}
              <div
                onClick={() => !isCancelled && setInvoiceType('CURRENT')}
                className={`p-3.5 rounded-[12px] border cursor-pointer flex items-center gap-3 transition-all ${
                  invoiceType === 'CURRENT'
                    ? 'border-[#2F66F6] bg-[#EAF1FF]'
                    : 'border-[#EEF0F4] bg-white hover:bg-[#F9FAFB]'
                } ${isCancelled ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    invoiceType === 'CURRENT' ? 'border-[#2F66F6]' : 'border-[#D1D5DB]'
                  }`}
                >
                  {invoiceType === 'CURRENT' && (
                    <div className="w-2 h-2 rounded-full bg-[#2F66F6]"></div>
                  )}
                </div>
                <div>
                  <div className="text-[13px] font-bold text-[#111827]">Current bill only</div>
                  <div className="text-[11px] text-[#6B7280]">Today's order only</div>
                </div>
              </div>

              {/* Option 2: All bills (with history) */}
              <div
                onClick={() => !isCancelled && setInvoiceType('ALL_BILLS')}
                className={`p-3.5 rounded-[12px] border cursor-pointer flex items-center gap-3 transition-all ${
                  invoiceType === 'ALL_BILLS'
                    ? 'border-[#2F66F6] bg-[#EAF1FF]'
                    : 'border-[#EEF0F4] bg-white hover:bg-[#F9FAFB]'
                } ${isCancelled ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <div
                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                    invoiceType === 'ALL_BILLS' ? 'border-[#2F66F6]' : 'border-[#D1D5DB]'
                  }`}
                >
                  {invoiceType === 'ALL_BILLS' && (
                    <div className="w-2 h-2 rounded-full bg-[#2F66F6]"></div>
                  )}
                </div>
                <div>
                  <div className="text-[13px] font-bold text-[#111827]">All bills (with history)</div>
                  <div className="text-[11px] text-[#6B7280]">
                    Previous orders plus today's, with grand total
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2.5 pt-4">
            <button
              type="button"
              disabled={isSubmitting || items.length === 0 || isCancelled}
              onClick={handleSubmitInvoice}
              className="w-full h-[46px] rounded-full bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white font-semibold text-[14px] flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 btn-press transition-all disabled:opacity-60 cursor-pointer"
            >
              {isEditMode ? (
                <Edit2 className="w-4 h-4 text-white" />
              ) : (
                <FileText className="w-4 h-4 text-white" />
              )}
              {isSubmitting
                ? isEditMode
                  ? 'Saving changes…'
                  : 'Generating…'
                : isEditMode
                ? 'Save & update invoice'
                : 'Generate invoice'}
            </button>

            <button
              type="button"
              onClick={handleClearAll}
              className="w-full h-[44px] rounded-full bg-white border border-[#FCA5A5] hover:bg-[#FDE7EA]/50 text-[#E11D48] font-semibold text-[13px] flex items-center justify-center transition-all cursor-pointer"
            >
              {isEditMode ? 'Discard changes & return' : 'Clear all'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
