import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams, useParams, Link } from 'react-router-dom'
import { Package, Trash2, FileText, ArrowLeft, Edit2, AlertTriangle, Plus, Minus, Keyboard } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customersApi, productsApi, invoicesApi } from '@/services/api'
import type { Customer, Product, ProductSuggestion } from '@/types'
import { cn, formatCurrency } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { Combobox } from '@/components/ui/Combobox'
import { CustomerSuggestions } from '@/components/invoices/CustomerSuggestions'
import { ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/States'
import { useUnsavedChangesGuard } from '@/hooks/useUiHelpers'
import { toast } from 'sonner'

/** Quantity and price are kept as typed text so fields can be cleared and retyped freely. */
interface LineItem {
  id: string
  product_id?: string
  product_name: string
  sku?: string
  quantity: string
  unit_price: string
  discount: number
}

type InvoiceType = 'CURRENT' | 'ALL_BILLS'

const newId = () => Math.random().toString(36).slice(2, 10)
const num = (v: string) => {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : NaN
}
const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

interface FormErrors {
  shopName?: string
  items?: string
  product?: string
  quantity?: string
  price?: string
  extraCharges?: string
  lines?: Record<string, string>
}

interface FormSnapshot {
  selectedCustomerId: string
  shopName: string
  area: string
  invoiceDate: string
  notes: string
  invoiceType: InvoiceType
  items: LineItem[]
  extraChargesDesc: string
  extraChargesAmount: string
}

/** Comparable fingerprint of the form, used to detect unsaved changes. */
const snapshotOf = (f: FormSnapshot) =>
  JSON.stringify({
    c: f.selectedCustomerId,
    s: f.shopName.trim(),
    a: f.area.trim(),
    d: f.invoiceDate,
    n: f.notes.trim(),
    t: f.invoiceType,
    i: f.items.map((i) => [i.product_name, String(num(i.quantity)), String(num(i.unit_price))]),
    ed: f.extraChargesDesc.trim(),
    ea: String(num(f.extraChargesAmount) || 0),
  })

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  ISSUED: 'Issued',
  PARTIALLY_PAID: 'Partly paid',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
}

export const CreateInvoicePage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const { id: routeEditId } = useParams<{ id?: string }>()
  const ids = {
    area: useId(),
    date: useId(),
    notes: useId(),
    qty: useId(),
    price: useId(),
    extraDesc: useId(),
    extraAmount: useId(),
    shop: useId(),
    product: useId(),
  }

  const editId = routeEditId || searchParams.get('edit_id') || ''
  const isEditMode = Boolean(editId)

  // Prefill from the Customers page ("Create invoice for this customer")
  const initialCustomerId = searchParams.get('customer_id') || ''
  const initialName = searchParams.get('name') || ''
  const initialArea = searchParams.get('area') || ''

  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomerId)
  const [shopName, setShopName] = useState(initialName)
  const [area, setArea] = useState(initialArea)
  const [invoiceDate, setInvoiceDate] = useState(todayIso)
  const [notes, setNotes] = useState('')
  const [invoiceType, setInvoiceType] = useState<InvoiceType>('CURRENT')

  const [productSearch, setProductSearch] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [quantity, setQuantity] = useState('1')
  const [unitPrice, setUnitPrice] = useState('')

  const [items, setItems] = useState<LineItem[]>([])
  const [extraChargesDesc, setExtraChargesDesc] = useState('')
  const [extraChargesAmount, setExtraChargesAmount] = useState('')

  const [errors, setErrors] = useState<FormErrors>({})
  const [announcement, setAnnouncement] = useState('')
  const productInputRef = useRef<HTMLInputElement>(null)

  const { data: customers = [] } = useQuery({
    queryKey: ['customersAutocomplete'],
    queryFn: () => customersApi.list(),
  })
  const { data: products = [] } = useQuery({
    queryKey: ['productsAutocomplete'],
    queryFn: () => productsApi.list(),
  })

  const {
    data: existingInvoice,
    isLoading: isLoadingExisting,
    isError: isExistingError,
    error: existingError,
    refetch: refetchExisting,
  } = useQuery({
    queryKey: ['invoiceToEdit', editId],
    queryFn: () => invoicesApi.get(editId),
    enabled: isEditMode,
  })

  // ---- Unsaved-changes tracking -------------------------------------------------
  const snapshot = useMemo(
    () =>
      snapshotOf({
        selectedCustomerId,
        shopName,
        area,
        invoiceDate,
        notes,
        invoiceType,
        items,
        extraChargesDesc,
        extraChargesAmount,
      }),
    [selectedCustomerId, shopName, area, invoiceDate, notes, invoiceType, items, extraChargesDesc, extraChargesAmount]
  )
  // Create mode: the untouched (possibly prefilled) form is the baseline; edit mode: the loaded invoice
  const [baseline, setBaseline] = useState<string | null>(() =>
    isEditMode
      ? null
      : snapshotOf({
          selectedCustomerId: initialCustomerId,
          shopName: initialName,
          area: initialArea,
          invoiceDate: todayIso(),
          notes: '',
          invoiceType: 'CURRENT',
          items: [],
          extraChargesDesc: '',
          extraChargesAmount: '',
        })
  )

  // Edit mode: load the invoice into the form
  useEffect(() => {
    if (!existingInvoice) return
    const loaded: FormSnapshot = {
      selectedCustomerId: existingInvoice.customer_id || '',
      shopName: existingInvoice.customer_name_snapshot || '',
      area: existingInvoice.customer_area_snapshot || '',
      invoiceType: (existingInvoice.invoice_type as InvoiceType) || 'CURRENT',
      invoiceDate: existingInvoice.invoice_date || todayIso(),
      notes: existingInvoice.notes || '',
      extraChargesDesc: existingInvoice.extra_charges_description || '',
      extraChargesAmount: Number(existingInvoice.extra_charges) ? String(existingInvoice.extra_charges) : '',
      items: (existingInvoice.items || []).map((it: any) => ({
        id: it.id || newId(),
        product_id: it.product_id || undefined,
        product_name: it.product_name_snapshot,
        sku: it.sku_snapshot || undefined,
        quantity: String(Number(it.quantity)),
        unit_price: String(Number(it.unit_price)),
        discount: Number(it.discount || 0),
      })),
    }
    setSelectedCustomerId(loaded.selectedCustomerId)
    setShopName(loaded.shopName)
    setArea(loaded.area)
    setInvoiceType(loaded.invoiceType)
    setInvoiceDate(loaded.invoiceDate)
    setNotes(loaded.notes)
    setExtraChargesDesc(loaded.extraChargesDesc)
    setExtraChargesAmount(loaded.extraChargesAmount)
    setItems(loaded.items)
    setBaseline(snapshotOf(loaded))
  }, [existingInvoice])

  const isDirty = baseline !== null && snapshot !== baseline
  const { allowNavigation } = useUnsavedChangesGuard(isDirty)

  // Prefilled customer id from the URL: fill the area if it was not passed
  useEffect(() => {
    if (!isEditMode && initialCustomerId && customers.length > 0 && !shopName) {
      const c = customers.find((x) => x.id === initialCustomerId)
      if (c) {
        setShopName(c.name)
        setArea(c.area)
        // a prefilled customer is not an unsaved change
        setBaseline(
          snapshotOf({
            selectedCustomerId: initialCustomerId,
            shopName: c.name,
            area: c.area,
            invoiceDate: todayIso(),
            notes: '',
            invoiceType: 'CURRENT',
            items: [],
            extraChargesDesc: '',
            extraChargesAmount: '',
          })
        )
      }
    }
  }, [isEditMode, initialCustomerId, customers, shopName])

  // ---- Totals -----------------------------------------------------------------
  const lineTotal = (it: LineItem) => {
    const q = num(it.quantity)
    const p = num(it.unit_price)
    return Number.isFinite(q) && Number.isFinite(p) ? q * p - (it.discount || 0) : 0
  }
  const productSubtotal = items.reduce((acc, it) => acc + lineTotal(it), 0)
  const extraCharges = num(extraChargesAmount) || 0
  const grandTotal = productSubtotal + extraCharges
  const totalQty = items.reduce((acc, it) => acc + (num(it.quantity) || 0), 0)

  // ---- Customer & product selection ---------------------------------------------
  const handleSelectCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id)
    setShopName(c.name)
    setArea(c.area)
    setErrors((e) => ({ ...e, shopName: undefined }))
  }

  const handleSelectProduct = (p: Product) => {
    setSelectedProduct(p)
    setProductSearch(p.name)
    setUnitPrice(String(p.selling_price))
    setErrors((e) => ({ ...e, product: undefined, price: undefined }))
    // jump straight to quantity (selected, so typing replaces it) and add the line with Enter
    const qtyInput = document.getElementById(ids.qty) as HTMLInputElement | null
    qtyInput?.focus()
    qtyInput?.select()
  }

  const handleAddProduct = () => {
    const name = productSearch.trim()
    const matched =
      selectedProduct || products.find((p) => p.name.trim().toLowerCase() === name.toLowerCase()) || null
    const qty = num(quantity)
    const price = unitPrice.trim() !== '' ? num(unitPrice) : matched ? Number(matched.selling_price) : NaN

    const next: FormErrors = {}
    if (!name) next.product = 'Enter or choose a product.'
    if (!Number.isFinite(qty) || qty <= 0) next.quantity = 'Must be more than 0.'
    if (!Number.isFinite(price) || price < 0) next.price = 'Enter a price of 0 or more.'
    setErrors((e) => ({ ...e, product: next.product, quantity: next.quantity, price: next.price }))
    if (next.product || next.quantity || next.price) {
      const firstId = next.product ? ids.product : next.quantity ? ids.qty : ids.price
      document.getElementById(firstId)?.focus()
      return
    }

    const item: LineItem = {
      id: newId(),
      product_id: matched?.id,
      product_name: matched ? matched.name : name,
      sku: matched?.sku,
      quantity: String(qty),
      unit_price: String(price),
      discount: 0,
    }
    setItems((prev) => [...prev, item])
    setErrors((e) => ({ ...e, items: undefined }))
    setProductSearch('')
    setSelectedProduct(null)
    setQuantity('1')
    setUnitPrice('')
    setAnnouncement(`Added ${item.product_name}. ${items.length + 1} products on this invoice.`)
    productInputRef.current?.focus()
  }

  // Only ever called from a click on a suggestion card
  const handleAddSuggestion = (s: ProductSuggestion) => {
    const item: LineItem = {
      id: newId(),
      product_id: s.product_id,
      product_name: s.product_name,
      sku: s.sku || undefined,
      quantity: String(Number(s.suggested_quantity)),
      unit_price: String(Number(s.unit_price)),
      discount: 0,
    }
    setItems((prev) => [...prev, item])
    setErrors((e) => ({ ...e, items: undefined }))
    setAnnouncement(`Added ${item.quantity} ${s.unit} of ${item.product_name}. ${items.length + 1} products on this invoice.`)
  }
  const addedProductIds = useMemo(
    () => new Set(items.map((i) => i.product_id).filter((id): id is string => Boolean(id))),
    [items]
  )

  const addOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleAddProduct()
    }
  }

  const updateItem = (id: string, patch: Partial<LineItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)))
    setErrors((e) => {
      if (!e.lines?.[id]) return e
      const lines = { ...e.lines }
      delete lines[id]
      return { ...e, lines }
    })
  }

  const stepQty = (it: LineItem, delta: number) => {
    const current = num(it.quantity) || 0
    const next = Math.max(1, Math.round((current + delta) * 100) / 100)
    updateItem(it.id, { quantity: String(next) })
  }

  const removeItem = (it: LineItem) => {
    setItems((prev) => prev.filter((x) => x.id !== it.id))
    setAnnouncement(`Removed ${it.product_name}.`)
  }

  const handleClearForm = () => {
    if (isDirty && !window.confirm('Clear this invoice? Everything you entered will be removed.')) return
    setItems([])
    setShopName('')
    setArea('')
    setSelectedCustomerId('')
    setNotes('')
    setExtraChargesDesc('')
    setExtraChargesAmount('')
    setInvoiceType('CURRENT')
    setInvoiceDate(todayIso())
    setErrors({})
    setBaseline(
      snapshotOf({
        selectedCustomerId: '',
        shopName: '',
        area: '',
        invoiceDate: todayIso(),
        notes: '',
        invoiceType: 'CURRENT',
        items: [],
        extraChargesDesc: '',
        extraChargesAmount: '',
      })
    )
  }

  // ---- Save ---------------------------------------------------------------------
  const onSaved = (data: any, verb: string) => {
    queryClient.invalidateQueries({ queryKey: ['invoices'] })
    queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
    queryClient.invalidateQueries({ queryKey: ['customers'] })
    queryClient.invalidateQueries({ queryKey: ['customerSuggestions'] })
    queryClient.invalidateQueries({ queryKey: ['invoiceDetails'] })
    queryClient.invalidateQueries({ queryKey: ['invoiceToEdit', editId] })
    toast.success(`Invoice ${data.invoice_number} ${verb}.`)
    allowNavigation()
    navigate('/invoices')
  }

  const createInvoiceMutation = useMutation({
    mutationFn: invoicesApi.create,
    onSuccess: (data: any) => onSaved(data, 'created'),
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not create the invoice.')),
  })
  const updateInvoiceMutation = useMutation({
    mutationFn: (payload: any) => invoicesApi.update(editId, payload),
    onSuccess: (data: any) => onSaved(data, 'updated'),
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not save the invoice.')),
  })

  const isSubmitting = createInvoiceMutation.isPending || updateInvoiceMutation.isPending
  const isCancelled = existingInvoice?.status === 'CANCELLED'

  const handleSubmitInvoice = () => {
    if (isSubmitting || isCancelled) return

    const next: FormErrors = {}
    if (!shopName.trim()) next.shopName = 'Enter or choose the customer’s shop name.'
    if (items.length === 0) next.items = 'Add at least one product.'
    const lines: Record<string, string> = {}
    for (const it of items) {
      const q = num(it.quantity)
      const p = num(it.unit_price)
      if (!Number.isFinite(q) || q <= 0) lines[it.id] = 'Quantity must be more than 0.'
      else if (!Number.isFinite(p) || p < 0) lines[it.id] = 'Price must be 0 or more.'
    }
    if (Object.keys(lines).length) next.lines = lines
    if (extraChargesAmount.trim() && (!Number.isFinite(num(extraChargesAmount)) || num(extraChargesAmount) < 0)) {
      next.extraCharges = 'Enter an amount of 0 or more.'
    }
    setErrors(next)

    if (next.shopName || next.items || next.lines || next.extraCharges) {
      toast.error('Please fix the highlighted fields.')
      const target = next.shopName
        ? ids.shop
        : next.items
          ? ids.product
          : next.lines
            ? `qty-${Object.keys(lines)[0]}`
            : ids.extraAmount
      document.getElementById(target)?.focus()
      return
    }

    const payload = {
      customer_id: selectedCustomerId || undefined,
      shop_name: shopName.trim(),
      area: area.trim() || 'Wholesale',
      invoice_type: invoiceType,
      invoice_date: invoiceDate || undefined,
      notes: notes.trim() || undefined,
      items: items.map((it) => ({
        product_id: it.product_id || undefined,
        product_name: it.product_name,
        sku: it.sku || undefined,
        quantity: num(it.quantity),
        unit_price: num(it.unit_price),
        discount: it.discount || 0,
        tax_rate: 0,
      })),
      extra_charges: extraCharges,
      extra_charges_description: extraChargesDesc.trim() || undefined,
    }

    if (isEditMode) updateInvoiceMutation.mutate(payload)
    else createInvoiceMutation.mutate(payload)
  }

  // Ctrl+S / Ctrl+Enter saves the invoice
  const submitRef = useRef(handleSubmitInvoice)
  useEffect(() => {
    submitRef.current = handleSubmitInvoice
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) {
        e.preventDefault()
        submitRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- Render -------------------------------------------------------------------
  if (isEditMode && isLoadingExisting) {
    return <LoadingState label="Loading the invoice…" className="min-h-[400px]" />
  }

  if (isEditMode && isExistingError) {
    return (
      <div className="card max-w-lg mx-auto my-12">
        <ErrorState title="This invoice couldn't be opened" error={existingError} onRetry={() => refetchExisting()} />
        <div className="pb-8 flex justify-center">
          <Link to="/invoices" className="btn-secondary">
            Back to invoices
          </Link>
        </div>
      </div>
    )
  }

  const locked = isCancelled || isSubmitting

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        leading={
          <Link to="/invoices" className="icon-btn rounded-full mt-1" aria-label="Back to invoices">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
        }
        title={
          <span className="flex items-center gap-3 flex-wrap">
            {isEditMode ? 'Edit invoice' : 'Create invoice'}
            {isEditMode && existingInvoice && (
              <span className="px-3 py-1 rounded-full text-[11px] font-mono font-bold bg-primary-soft text-primary-ink border border-primary/20">
                {existingInvoice.invoice_number}
              </span>
            )}
          </span>
        }
        description={
          isEditMode
            ? 'Change products, quantities, prices, charges or customer details.'
            : 'Choose a customer, add products and save. Totals update as you type.'
        }
        actions={
          <>
            {isEditMode && existingInvoice && (
              <span className="text-[12px] text-ink-secondary">
                Status:{' '}
                <strong className="font-semibold text-ink">
                  {STATUS_LABEL[existingInvoice.status] || existingInvoice.status}
                </strong>
              </span>
            )}
            {isDirty && !isCancelled && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-warning-soft text-warning-ink border border-warning-line">
                Unsaved changes
              </span>
            )}
          </>
        }
      />

      {isCancelled && (
        <div role="status" className="rounded-[14px] border border-danger-line bg-danger-soft p-4 flex items-center gap-3 text-danger-ink">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <p className="text-[13px]">
            <strong className="font-semibold">This invoice is cancelled.</strong> It can be viewed but not changed.
          </p>
        </div>
      )}

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 flex flex-col gap-5">
          {/* 1. Customer */}
          <section aria-labelledby="customer-heading" className="card p-5 sm:p-6">
            <h2 id="customer-heading" className="text-[15px] font-bold text-ink">
              <span className="text-primary-accent mr-1.5">1</span>Customer
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5 mb-4">
              Start typing to pick an existing customer, or enter a new shop name.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Combobox<Customer>
                id={ids.shop}
                label="Shop name *"
                value={shopName}
                onValueChange={(v) => {
                  setShopName(v)
                  setSelectedCustomerId('')
                  if (errors.shopName) setErrors((e) => ({ ...e, shopName: undefined }))
                }}
                onSelect={handleSelectCustomer}
                items={customers}
                getKey={(c) => c.id}
                getLabel={(c) => c.name}
                renderOption={(c) => (
                  <>
                    <span className="font-semibold text-ink">{c.name}</span>
                    <span className="text-[11px] text-ink-muted">{c.area}</span>
                  </>
                )}
                suppressList={Boolean(selectedCustomerId)}
                noMatchText={(t) => (
                  <>
                    No match. <strong className="text-ink">{t}</strong> will be added as a new customer.
                  </>
                )}
                placeholder="e.g. Vinayaka Sanitary"
                disabled={locked}
                error={errors.shopName}
                hint={selectedCustomerId ? 'Existing customer selected.' : undefined}
              />

              <div>
                <label htmlFor={ids.area} className="field-label">
                  Area / location
                </label>
                <input
                  id={ids.area}
                  type="text"
                  value={area}
                  disabled={locked}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Manchiryal"
                  className="field-input"
                />
              </div>

              <div>
                <label htmlFor={ids.date} className="field-label">
                  Invoice date
                </label>
                <input
                  id={ids.date}
                  type="date"
                  value={invoiceDate}
                  disabled={locked}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="field-input"
                />
              </div>

              <div>
                <label htmlFor={ids.notes} className="field-label">
                  Notes / reference <span className="font-normal text-ink-muted">(optional)</span>
                </label>
                <input
                  id={ids.notes}
                  type="text"
                  value={notes}
                  disabled={locked}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Internal remark or order reference"
                  className="field-input"
                />
              </div>
            </div>
          </section>

          {!isCancelled && (
            <CustomerSuggestions
              customerId={selectedCustomerId}
              isNewCustomer={!selectedCustomerId && shopName.trim() !== ''}
              addedProductIds={addedProductIds}
              disabled={locked}
              onAdd={handleAddSuggestion}
            />
          )}

          {/* 2. Add products */}
          {!isCancelled && (
            <section aria-labelledby="add-heading" className="card p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 id="add-heading" className="text-[15px] font-bold text-ink">
                    <span className="text-primary-accent mr-1.5">2</span>Add products
                  </h2>
                  <p className="text-[12px] text-ink-muted mt-0.5 mb-4">
                    Pick a product, set quantity and price, then press <kbd className="font-mono text-[11px]">Enter</kbd> or Add.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-5">
                  <Combobox<Product>
                    id={ids.product}
                    inputRef={productInputRef}
                    label="Product"
                    value={productSearch}
                    onValueChange={(v) => {
                      setProductSearch(v)
                      setSelectedProduct(null)
                      if (errors.product) setErrors((e) => ({ ...e, product: undefined }))
                    }}
                    onSelect={handleSelectProduct}
                    onKeyDown={addOnEnter}
                    items={products}
                    getKey={(p) => p.id}
                    getLabel={(p) => p.name}
                    renderOption={(p) => (
                      <>
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink truncate">{p.name}</span>
                          {p.sku && <span className="block text-[10.5px] text-ink-muted">{p.sku}</span>}
                        </span>
                        <span className="font-bold text-primary-ink font-mono whitespace-nowrap">
                          {formatCurrency(p.selling_price)}
                        </span>
                      </>
                    )}
                    suppressList={Boolean(selectedProduct)}
                    noMatchText={() => 'Not in the catalog. It will be added to this invoice as typed.'}
                    placeholder="Search by product name"
                    disabled={locked}
                    error={errors.product}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={ids.qty} className="field-label">
                    Quantity
                  </label>
                  <input
                    id={ids.qty}
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="any"
                    value={quantity}
                    disabled={locked}
                    onChange={(e) => {
                      setQuantity(e.target.value)
                      if (errors.quantity) setErrors((er) => ({ ...er, quantity: undefined }))
                    }}
                    onKeyDown={addOnEnter}
                    aria-invalid={errors.quantity ? true : undefined}
                    aria-describedby={errors.quantity ? `${ids.qty}-err` : undefined}
                    className="field-input"
                  />
                  {errors.quantity && (
                    <p id={`${ids.qty}-err`} className="field-error">
                      {errors.quantity}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor={ids.price} className="field-label">
                    Unit price (₹)
                  </label>
                  <input
                    id={ids.price}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={unitPrice}
                    disabled={locked}
                    onChange={(e) => {
                      setUnitPrice(e.target.value)
                      if (errors.price) setErrors((er) => ({ ...er, price: undefined }))
                    }}
                    onKeyDown={addOnEnter}
                    placeholder={selectedProduct ? String(selectedProduct.selling_price) : '0.00'}
                    aria-invalid={errors.price ? true : undefined}
                    aria-describedby={errors.price ? `${ids.price}-err` : undefined}
                    className="field-input"
                  />
                  {errors.price && (
                    <p id={`${ids.price}-err`} className="field-error">
                      {errors.price}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2 sm:pt-[25px]">
                  <button type="button" onClick={handleAddProduct} disabled={locked} className="btn-primary w-full">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Add
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 3. Line items */}
          <section aria-labelledby="items-heading" className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
              <h2 id="items-heading" className="text-[15px] font-bold text-ink">
                <span className="text-primary-accent mr-1.5">3</span>Products on this invoice{' '}
                <span className="text-ink-muted font-semibold">({items.length})</span>
              </h2>
              {items.length > 0 && !isCancelled && (
                <span className="text-[12px] text-ink-muted">Quantities and prices can be edited below.</span>
              )}
            </div>

            {items.length === 0 ? (
              <div
                className={cn(
                  'w-full py-8 rounded-[14px] border border-dashed flex flex-col items-center justify-center gap-1 text-center',
                  errors.items ? 'border-danger bg-danger-soft' : 'border-line-hover bg-surface-sunken'
                )}
              >
                <Package className="w-6 h-6 text-ink-muted" aria-hidden="true" />
                <span className="text-[13px] font-semibold text-ink">No products added yet</span>
                <span className={cn('text-[12px]', errors.items ? 'text-danger-ink font-medium' : 'text-ink-muted')} role={errors.items ? 'alert' : undefined}>
                  {errors.items || 'Use “Add products” above to build the invoice.'}
                </span>
              </div>
            ) : (
              <div className="border border-line rounded-[12px] overflow-hidden">
                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full text-left text-[12.5px] min-w-[560px]">
                    <caption className="sr-only">Products on this invoice</caption>
                    <thead className="table-head sticky top-0 z-10">
                      <tr>
                        <th scope="col" className="py-2.5 px-3">Product</th>
                        <th scope="col" className="py-2.5 px-2 text-center w-36">Qty</th>
                        <th scope="col" className="py-2.5 px-2 text-right w-32">Price (₹)</th>
                        <th scope="col" className="py-2.5 px-3 text-right w-32">Amount</th>
                        <th scope="col" className="py-2.5 px-2 w-12">
                          <span className="sr-only">Remove</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {items.map((it) => {
                        const lineError = errors.lines?.[it.id]
                        return (
                          <tr key={it.id} className={cn('align-top', lineError ? 'bg-danger-soft' : 'hover:bg-surface-muted')}>
                            <td className="py-2.5 px-3 font-semibold text-ink">
                              {it.product_name}
                              {it.sku && <span className="block text-[10.5px] text-ink-muted font-normal">{it.sku}</span>}
                              {lineError && (
                                <span id={`line-err-${it.id}`} className="block field-error">
                                  {lineError}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <div className="inline-flex items-center gap-1 bg-surface-sunken border border-line-strong rounded-lg p-0.5">
                                <button
                                  type="button"
                                  disabled={locked || (num(it.quantity) || 0) <= 1}
                                  onClick={() => stepQty(it, -1)}
                                  className="w-7 h-7 rounded flex items-center justify-center text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-40"
                                  aria-label={`Decrease quantity of ${it.product_name}`}
                                >
                                  <Minus className="w-3 h-3" aria-hidden="true" />
                                </button>
                                <input
                                  id={`qty-${it.id}`}
                                  type="number"
                                  inputMode="decimal"
                                  min="0.01"
                                  step="any"
                                  disabled={locked}
                                  value={it.quantity}
                                  onChange={(e) => updateItem(it.id, { quantity: e.target.value })}
                                  aria-label={`Quantity of ${it.product_name}`}
                                  aria-invalid={lineError ? true : undefined}
                                  aria-describedby={lineError ? `line-err-${it.id}` : undefined}
                                  className="focus-ring-none w-14 text-center text-[12.5px] font-semibold text-ink bg-transparent outline-none rounded focus:bg-surface"
                                />
                                <button
                                  type="button"
                                  disabled={locked}
                                  onClick={() => stepQty(it, 1)}
                                  className="w-7 h-7 rounded flex items-center justify-center text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-40"
                                  aria-label={`Increase quantity of ${it.product_name}`}
                                >
                                  <Plus className="w-3 h-3" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="0.01"
                                disabled={locked}
                                value={it.unit_price}
                                onChange={(e) => updateItem(it.id, { unit_price: e.target.value })}
                                aria-label={`Unit price of ${it.product_name}`}
                                aria-invalid={lineError ? true : undefined}
                                className="field-input h-8 w-28 text-right px-2 ml-auto"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-ink font-mono whitespace-nowrap">
                              {formatCurrency(lineTotal(it))}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => removeItem(it)}
                                className="icon-btn-danger"
                                aria-label={`Remove ${it.product_name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Extra charges */}
            <fieldset className="mt-5 pt-4 border-t border-line" disabled={locked}>
              <legend className="sr-only">Extra charges</legend>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8">
                  <label htmlFor={ids.extraDesc} className="field-label">
                    Extra charges <span className="font-normal text-ink-muted">(optional)</span>
                  </label>
                  <input
                    id={ids.extraDesc}
                    type="text"
                    value={extraChargesDesc}
                    onChange={(e) => setExtraChargesDesc(e.target.value)}
                    placeholder="e.g. Transport, delivery or packing"
                    className="field-input"
                  />
                </div>
                <div className="md:col-span-4">
                  <label htmlFor={ids.extraAmount} className="field-label">
                    Amount (₹)
                  </label>
                  <input
                    id={ids.extraAmount}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={extraChargesAmount}
                    onChange={(e) => {
                      setExtraChargesAmount(e.target.value)
                      if (errors.extraCharges) setErrors((er) => ({ ...er, extraCharges: undefined }))
                    }}
                    placeholder="0.00"
                    aria-invalid={errors.extraCharges ? true : undefined}
                    aria-describedby={errors.extraCharges ? `${ids.extraAmount}-err` : undefined}
                    className="field-input"
                  />
                  {errors.extraCharges && (
                    <p id={`${ids.extraAmount}-err`} className="field-error">
                      {errors.extraCharges}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>
          </section>
        </div>

        {/* Summary */}
        <aside aria-labelledby="summary-heading" className="xl:col-span-4 xl:sticky xl:top-0 card p-5 sm:p-6 flex flex-col gap-6">
          <div>
            <h2 id="summary-heading" className="text-[15px] font-bold text-ink mb-4">
              Invoice summary
            </h2>

            <dl className="flex flex-col gap-2.5 text-[13px]">
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">
                  Products <span className="text-ink-muted">({items.length} lines · {totalQty.toLocaleString('en-IN')} qty)</span>
                </dt>
                <dd className="font-semibold text-ink font-mono">{formatCurrency(productSubtotal)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">Extra charges</dt>
                <dd className="font-semibold text-ink font-mono">{formatCurrency(extraCharges)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">
                  GST <span className="text-ink-muted">(not applied)</span>
                </dt>
                <dd className="font-semibold text-ink font-mono">{formatCurrency(0)}</dd>
              </div>
              <div className="border-t border-dashed border-line-strong mt-2 pt-3 flex items-end justify-between gap-3">
                <dt className="text-[13px] font-semibold text-ink">Grand total</dt>
                <dd className="text-[28px] font-bold text-primary-ink tracking-tight font-mono leading-none" aria-live="polite">
                  {formatCurrency(grandTotal)}
                </dd>
              </div>
            </dl>
            <p className="text-[11.5px] text-ink-muted mt-2">Wholesale invoices are billed without GST.</p>

            {isEditMode && existingInvoice && Number(existingInvoice.amount_paid) > 0 && (
              <dl className="mt-4 p-3 bg-surface-sunken rounded-[10px] border border-line text-[12.5px] flex flex-col gap-1">
                <div className="flex justify-between text-ink-secondary">
                  <dt>Already paid</dt>
                  <dd className="font-semibold text-success-ink font-mono">{formatCurrency(existingInvoice.amount_paid)}</dd>
                </div>
                <div className="flex justify-between font-bold text-ink">
                  <dt>Balance after changes</dt>
                  <dd className="text-primary-ink font-mono">
                    {formatCurrency(Math.max(0, grandTotal - Number(existingInvoice.amount_paid)))}
                  </dd>
                </div>
              </dl>
            )}

            {/* Invoice type */}
            <fieldset className="mt-6" disabled={locked}>
              <legend className="text-[13px] font-bold text-ink mb-2.5">Invoice type</legend>
              <div className="flex flex-col gap-2.5">
                {(
                  [
                    { value: 'CURRENT', title: 'Current bill only', desc: "Today's order only" },
                    { value: 'ALL_BILLS', title: 'All bills (with history)', desc: "Previous orders plus today's, with a grand total" },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className={cn(
                      'p-3.5 rounded-[12px] border flex items-start gap-3 transition-colors cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary',
                      invoiceType === opt.value ? 'border-primary bg-primary-soft' : 'border-line-strong bg-surface hover:bg-surface-sunken',
                      locked && 'opacity-60 cursor-not-allowed'
                    )}
                  >
                    <input
                      type="radio"
                      name="invoice-type"
                      value={opt.value}
                      checked={invoiceType === opt.value}
                      onChange={() => setInvoiceType(opt.value)}
                      className="mt-0.5 w-4 h-4 accent-primary"
                    />
                    <span>
                      <span className="block text-[13px] font-bold text-ink">{opt.title}</span>
                      <span className="block text-[11.5px] text-ink-secondary">{opt.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={isSubmitting || isCancelled}
              aria-busy={isSubmitting}
              onClick={handleSubmitInvoice}
              className="btn-primary w-full h-[46px] text-[14px] shadow-md shadow-primary/20"
            >
              {isSubmitting ? (
                <Spinner className="w-4 h-4 border-white border-t-transparent" label="Saving" />
              ) : isEditMode ? (
                <Edit2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4" aria-hidden="true" />
              )}
              {isSubmitting ? 'Saving…' : isEditMode ? 'Save changes' : 'Create invoice'}
            </button>

            {isEditMode ? (
              <button type="button" onClick={() => navigate('/invoices')} disabled={isSubmitting} className="btn-secondary w-full h-[44px]">
                {isDirty ? 'Discard changes' : 'Back to invoices'}
              </button>
            ) : (
              <button type="button" onClick={handleClearForm} disabled={isSubmitting || !isDirty} className="btn-danger w-full h-[44px]">
                Clear form
              </button>
            )}

            <p className="flex items-center justify-center gap-1.5 text-[11.5px] text-ink-muted pt-1">
              <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Save with <kbd className="font-mono">Ctrl</kbd>+<kbd className="font-mono">S</kbd>
              </span>
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
