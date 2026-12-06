import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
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
  Keyboard,
  SlidersHorizontal,
  RotateCcw,
  Save,
  Info,
  Building2,
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { customersApi, productsApi, invoicesApi, invoiceFormApi, settingsApi, type InvoiceFormLayoutResponse } from '@/services/api'
import type { Customer, InvoiceCustomFieldValue, Product, ProductSuggestion } from '@/types'
import { cn, formatCurrency } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { Combobox } from '@/components/ui/Combobox'
import { Modal } from '@/components/ui/Modal'
import { CustomerSuggestions } from '@/components/invoices/CustomerSuggestions'
import { ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/States'
import { useUnsavedChangesGuard } from '@/hooks/useUiHelpers'
import { useAuth } from '@/hooks/useAuth'
import { BlockFrame, ZoneDropArea } from '@/components/invoices/form/BlockFrame'
import { BlockSettingsDialog } from '@/components/invoices/form/BlockSettingsDialog'
import { BlockLibraryDialog } from '@/components/invoices/form/BlockLibraryDialog'
import { ConfirmDialog, type ConfirmRequest } from '@/components/invoices/form/ConfirmDialog'
import { CustomFieldInputs } from '@/components/invoices/form/CustomFieldInputs'
import { WIDTH_SPAN, customFieldInputId } from '@/components/invoices/form/fieldLayout'
import {
  BLOCK_SPECS,
  DEFAULT_LAYOUT,
  activeFields,
  addBlock,
  blockDescription,
  blockOption,
  blockTitle,
  checkFieldValue,
  cleanLayoutForSave,
  cloneLayout,
  coreBlockWarnings,
  duplicateBlock,
  moveBlock,
  normaliseLayout,
  removeBlock,
  sameLayout,
  shiftBlock,
  updateBlock,
  validateLayout,
  type BlockType,
  type CustomFieldDef,
  type FormBlock,
  type InvoiceFormLayout,
  type SideWidth,
  type Zone,
} from '@/lib/invoiceForm/layout'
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
  customValues: Record<string, string>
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
    cf: Object.entries(f.customValues)
      .filter(([, v]) => v.trim() !== '')
      .map(([k, v]) => [k, v.trim()])
      .sort(),
  })

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  ISSUED: 'Issued',
  PARTIALLY_PAID: 'Partly paid',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
}

/** Main / side column widths on wide screens (the side column holds the summary by default). */
const COLUMN_SPANS: Record<SideWidth, [string, string]> = {
  narrow: ['xl:col-span-9', 'xl:col-span-3'],
  default: ['xl:col-span-8', 'xl:col-span-4'],
  wide: ['xl:col-span-7', 'xl:col-span-5'],
}

const INFO_TONES: Record<FormBlock['tone'], string> = {
  neutral: 'card',
  info: 'rounded-[16px] border border-accent-line bg-accent-soft text-accent-ink',
  success: 'rounded-[16px] border border-success-line bg-success-soft text-success-ink',
  warning: 'rounded-[16px] border border-warning-line bg-warning-soft text-warning-ink',
}

const DIVIDER_SPACE: Record<FormBlock['spacing'], string> = { small: 'py-1', medium: 'py-3', large: 'py-6' }

/** Blocks numbered as steps (1 Customer, 2 Add products, 3 Products on this invoice). */
const STEP_TYPES: BlockType[] = ['customer', 'add_product', 'line_items']

/** Card with a heading and optional description, as every block on the page looks. */
const BlockCard: React.FC<{
  block: FormBlock
  step: number | null
  children: React.ReactNode
  headingExtra?: React.ReactNode
  description?: React.ReactNode
}> = ({ block, step, children, headingExtra, description }) => {
  const desc = description ?? blockDescription(block)
  return (
    <section aria-labelledby={`block-${block.id}-heading`} className="card p-5 sm:p-6 h-full">
      <h2 id={`block-${block.id}-heading`} className="text-[15px] font-bold text-ink">
        {step !== null && <span className="text-primary-accent mr-1.5">{step}</span>}
        {blockTitle(block)}
        {headingExtra}
      </h2>
      {desc ? <p className="text-[12px] text-ink-muted mt-0.5 mb-4">{desc}</p> : <div className="mb-4" />}
      {children}
    </section>
  )
}

const LAYOUT_QUERY_KEY = ['invoiceFormLayout']

export const CreateInvoicePage: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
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
    sideWidth: useId(),
  }

  const editId = routeEditId || searchParams.get('edit_id') || ''
  const isEditMode = Boolean(editId)
  const canCustomise = user?.role === 'ADMIN' || user?.role === 'STAFF'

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

  /** Custom field values typed or loaded from the invoice (fields not here show their default on new invoices) */
  const [customValues, setCustomValues] = useState<Record<string, string>>({})
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({})
  /** Custom field values saved on the invoice being edited */
  const [storedCustom, setStoredCustom] = useState<InvoiceCustomFieldValue[]>([])

  const [errors, setErrors] = useState<FormErrors>({})
  const [announcement, setAnnouncement] = useState('')
  const productInputRef = useRef<HTMLInputElement>(null)

  // ---- Form layout ----------------------------------------------------------------
  const layoutQuery = useQuery({
    queryKey: LAYOUT_QUERY_KEY,
    queryFn: invoiceFormApi.getLayout,
    staleTime: 5 * 60_000,
    retry: 1,
  })
  const layoutInfo = layoutQuery.data
  const savedLayout = useMemo(() => normaliseLayout(layoutInfo?.layout ?? null), [layoutInfo])
  /** What "Reset" falls back to: the administrator's default, else the built-in layout */
  const defaultLayout = useMemo(() => normaliseLayout(layoutInfo?.business_default ?? null), [layoutInfo])

  const [customising, setCustomising] = useState(false)
  const [draft, setDraft] = useState<InvoiceFormLayout>(() => cloneLayout(DEFAULT_LAYOUT))
  const [settingsFor, setSettingsFor] = useState<string | null>(null)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ zone: Zone; beforeId: string | null } | null>(null)
  /** Collapsed required blocks the user opened while filling in the invoice */
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())

  const layout = customising ? draft : savedLayout
  const draftDirty = customising && !sameLayout(draft, savedLayout)
  const layoutErrors = useMemo(() => (customising ? validateLayout(draft) : []), [customising, draft])
  const coreWarnings = useMemo(() => coreBlockWarnings(layout), [layout])

  const { data: customers = [] } = useQuery({
    queryKey: ['customersAutocomplete'],
    queryFn: () => customersApi.list(),
  })
  const { data: products = [] } = useQuery({
    queryKey: ['productsAutocomplete'],
    queryFn: () => productsApi.list(),
  })
  const showBusinessTerms = layout.blocks.some((b) => b.type === 'terms' && blockOption(b, 'show_business_terms'))
  const { data: businessSettings } = useQuery({
    queryKey: ['businessSettings'],
    queryFn: settingsApi.get,
    enabled: showBusinessTerms,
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

  // ---- Custom fields --------------------------------------------------------------
  const fieldsShown = useMemo(() => activeFields(layout), [layout])
  const storedByKey = useMemo(() => new Map(storedCustom.map((v) => [v.key, v])), [storedCustom])
  /** Fields whose saved value has another type than the field has now: shown read-only, never sent */
  const typeChanged = useMemo(
    () =>
      new Set(
        fieldsShown
          .filter((f) => {
            const stored = storedByKey.get(f.key)
            return stored !== undefined && stored.type !== f.type
          })
          .map((f) => f.key)
      ),
    [fieldsShown, storedByKey]
  )
  /** Values on this invoice for fields this form does not show (another user's field, or a hidden one) */
  const otherSavedValues = useMemo(() => {
    const shown = new Set(fieldsShown.map((f) => f.key))
    return storedCustom.filter((v) => !shown.has(v.key))
  }, [fieldsShown, storedCustom])

  const valueOf = (f: CustomFieldDef) =>
    f.key in customValues ? customValues[f.key] : isEditMode ? '' : (f.default_value ?? '')

  const setCustomValue = (key: string, value: string) => {
    setCustomValues((prev) => ({ ...prev, [key]: value }))
    if (customErrors[key]) {
      setCustomErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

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
        customValues,
      }),
    [selectedCustomerId, shopName, area, invoiceDate, notes, invoiceType, items, extraChargesDesc, extraChargesAmount, customValues]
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
          customValues: {},
        })
  )

  // Edit mode: load the invoice into the form
  useEffect(() => {
    if (!existingInvoice) return
    const stored = existingInvoice.custom_fields || []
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
      customValues: Object.fromEntries(stored.map((v) => [v.key, v.value])),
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
    setCustomValues(loaded.customValues)
    setStoredCustom(stored)
    setBaseline(snapshotOf(loaded))
  }, [existingInvoice])

  const isDirty = baseline !== null && snapshot !== baseline
  const { allowNavigation } = useUnsavedChangesGuard(
    isDirty || draftDirty,
    draftDirty && !isDirty
      ? 'Your invoice form layout changes are not saved. Leave this page and discard them?'
      : undefined
  )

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
            customValues: {},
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
    setCustomValues({})
    setCustomErrors({})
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
        customValues: {},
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
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Could not create the invoice.'))
      // the form may have changed meanwhile (e.g. an administrator added a required field)
      queryClient.invalidateQueries({ queryKey: LAYOUT_QUERY_KEY })
    },
  })
  const updateInvoiceMutation = useMutation({
    mutationFn: (payload: any) => invoicesApi.update(editId, payload),
    onSuccess: (data: any) => onSaved(data, 'updated'),
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Could not save the invoice.'))
      // the form may have changed meanwhile (e.g. an administrator added a required field)
      queryClient.invalidateQueries({ queryKey: LAYOUT_QUERY_KEY })
    },
  })

  const isSubmitting = createInvoiceMutation.isPending || updateInvoiceMutation.isPending
  const isCancelled = existingInvoice?.status === 'CANCELLED'

  /** Open collapsed required blocks so an error inside them can be seen and fixed. */
  const blockIdOf = (type: BlockType) => layout.blocks.find((b) => b.type === type)?.id
  const revealBlocks = (types: BlockType[]) => {
    const toOpen = types.map(blockIdOf).filter((x): x is string => Boolean(x))
    if (toOpen.length) setExpanded((prev) => new Set([...prev, ...toOpen]))
  }

  const handleSubmitInvoice = () => {
    if (isSubmitting || isCancelled || customising) return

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

    // Custom fields shown on the form (values of fields not shown are left as they are)
    const cErrors: Record<string, string> = {}
    const customPayload: Record<string, string | boolean> = {}
    for (const f of fieldsShown) {
      if (typeChanged.has(f.key)) continue
      const raw = valueOf(f)
      const check = checkFieldValue(f, f.type === 'checkbox' ? raw === 'true' : raw)
      if (check.error) cErrors[f.key] = `${f.label} ${check.error}.`
      else if (f.required && check.value === null) cErrors[f.key] = f.type === 'checkbox' ? 'Tick this box to continue.' : 'This field is required.'
      customPayload[f.key] = f.type === 'checkbox' ? raw === 'true' : raw
    }
    setCustomErrors(cErrors)
    const firstCustomError = fieldsShown.find((f) => cErrors[f.key])

    if (next.shopName || next.items || next.lines || next.extraCharges || firstCustomError) {
      toast.error('Please fix the highlighted fields.')
      const reveal: BlockType[] = []
      if (next.shopName) reveal.push('customer')
      if (next.items) reveal.push('add_product', 'line_items')
      if (next.lines) reveal.push('line_items')
      revealBlocks(reveal)
      const target = next.shopName
        ? ids.shop
        : next.items
          ? ids.product
          : next.lines
            ? `qty-${Object.keys(lines)[0]}`
            : next.extraCharges
              ? ids.extraAmount
              : customFieldInputId(firstCustomError!.key)
      // after collapsed blocks have opened
      window.setTimeout(() => document.getElementById(target)?.focus(), 0)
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
      // Only sent when the form shows custom fields, so the request is unchanged for the original layout
      ...(fieldsShown.length > 0 ? { custom_fields: customPayload } : {}),
    }

    if (isEditMode) updateInvoiceMutation.mutate(payload)
    else createInvoiceMutation.mutate(payload)
  }

  // ---- Customise form -----------------------------------------------------------
  const setLayoutData = (data: InvoiceFormLayoutResponse) => queryClient.setQueryData(LAYOUT_QUERY_KEY, data)

  const exitCustomising = () => {
    setCustomising(false)
    setSettingsFor(null)
    setLibraryOpen(false)
    setResetOpen(false)
    setDragId(null)
    setDropTarget(null)
  }

  const startCustomising = () => {
    setDraft(cloneLayout(savedLayout))
    setCustomising(true)
    setAnnouncement('Customise form mode is on. Blocks can be moved, edited, hidden, added and removed.')
  }

  const cancelCustomising = () => {
    if (!draftDirty) return exitCustomising()
    setConfirmRequest({
      title: 'Discard layout changes?',
      message: 'The changes you made to the invoice form will be lost. Your saved layout stays as it was.',
      confirmLabel: 'Discard changes',
      danger: true,
      onConfirm: exitCustomising,
    })
  }

  const saveLayoutMutation = useMutation({
    mutationFn: async (clean: InvoiceFormLayout) => {
      // Saving exactly the default: follow the default (so later changes by the administrator apply)
      if (layoutInfo && sameLayout(clean, defaultLayout)) {
        return layoutInfo.has_user_layout ? invoiceFormApi.resetLayout() : layoutInfo
      }
      return invoiceFormApi.saveLayout(clean)
    },
    onSuccess: (data) => {
      setLayoutData(data)
      exitCustomising()
      toast.success(data.has_user_layout ? 'Invoice form saved.' : 'Invoice form saved. It follows the default layout.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not save the invoice form.')),
  })

  const saveBusinessDefaultMutation = useMutation({
    mutationFn: async (clean: InvoiceFormLayout) => {
      let data = await invoiceFormApi.saveBusinessDefault(clean)
      // the administrator follows the default they just set
      if (data.has_user_layout) data = await invoiceFormApi.resetLayout()
      return data
    },
    onSuccess: (data) => {
      setLayoutData(data)
      exitCustomising()
      toast.success('Saved as the business default. Everyone without their own layout now sees it.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not save the business default.')),
  })

  const removeBusinessDefaultMutation = useMutation({
    mutationFn: invoiceFormApi.removeBusinessDefault,
    onSuccess: (data) => {
      setLayoutData(data)
      toast.success('Business default removed. Users without their own layout see the original layout.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not remove the business default.')),
  })

  const restoreDefaultMutation = useMutation({
    mutationFn: invoiceFormApi.resetLayout,
    onSuccess: (data) => {
      setLayoutData(data)
      exitCustomising()
      setExpanded(new Set())
      toast.success(data.source === 'business' ? 'The business default layout is back.' : 'The original layout is back.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not restore the default layout.')),
  })

  const layoutBusy =
    saveLayoutMutation.isPending ||
    saveBusinessDefaultMutation.isPending ||
    removeBusinessDefaultMutation.isPending ||
    restoreDefaultMutation.isPending

  const readyToSave = (): InvoiceFormLayout | null => {
    const problems = validateLayout(draft)
    if (problems.length) {
      toast.error(problems[0])
      return null
    }
    return cleanLayoutForSave(draft)
  }

  const handleSaveLayout = () => {
    if (layoutBusy) return
    const clean = readyToSave()
    if (clean) saveLayoutMutation.mutate(clean)
  }

  const handleSaveBusinessDefault = () => {
    const clean = readyToSave()
    if (!clean) return
    setConfirmRequest({
      title: 'Save as the business default?',
      message:
        'Everyone who has not customised their own invoice form will see this layout, including new users. Users with their own layout keep it, and can switch to this default with Reset.',
      confirmLabel: 'Save business default',
      onConfirm: () => saveBusinessDefaultMutation.mutate(clean),
    })
  }

  const editDraft = (fn: (l: InvoiceFormLayout) => InvoiceFormLayout) => setDraft((l) => fn(l))

  const blockName = (id: string) => {
    const b = draft.blocks.find((x) => x.id === id)
    return b ? blockTitle(b) || BLOCK_SPECS[b.type].label : 'Block'
  }

  const handleDeleteBlock = (id: string) => {
    const name = blockName(id)
    const b = draft.blocks.find((x) => x.id === id)
    setConfirmRequest({
      title: `Delete “${name}”?`,
      message: (
        <>
          The block is removed from your form.
          {b && b.fields.length > 0 && ' Values already saved on invoices for its fields are kept and stay visible on those invoices.'}{' '}
          You can add it again from <strong>Add block</strong>. Nothing is saved until you press <strong>Save changes</strong>.
        </>
      ),
      confirmLabel: 'Delete block',
      danger: true,
      onConfirm: () => {
        editDraft((l) => removeBlock(l, id))
        setAnnouncement(`${name} deleted.`)
      },
    })
  }

  const scrollToBlock = (id: string) =>
    window.setTimeout(() => document.querySelector(`[data-block-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)

  const handleAddBlock = (type: BlockType) => {
    const { layout: next, id } = addBlock(draft, type)
    if (!id) return
    setDraft(next)
    setAnnouncement(`${BLOCK_SPECS[type].label} added.`)
    scrollToBlock(id)
  }

  const handleDrop = () => {
    if (dragId && dropTarget) {
      const id = dragId
      editDraft((l) => moveBlock(l, id, dropTarget.zone, dropTarget.beforeId))
      setAnnouncement(`${blockName(id)} moved.`)
    }
    setDragId(null)
    setDropTarget(null)
  }

  const handleDragOverBlock = (block: FormBlock, before: boolean) => {
    if (!dragId) return
    const zoneIds = draft.blocks.filter((b) => b.zone === block.zone).map((b) => b.id)
    const beforeId = before ? block.id : (zoneIds[zoneIds.indexOf(block.id) + 1] ?? null)
    if (dropTarget?.zone !== block.zone || dropTarget.beforeId !== beforeId) setDropTarget({ zone: block.zone, beforeId })
  }

  // Ctrl+S / Ctrl+Enter saves the invoice (or the layout while customising)
  const submitRef = useRef(handleSubmitInvoice)
  const saveLayoutRef = useRef(handleSaveLayout)
  const customisingRef = useRef(customising)
  useEffect(() => {
    submitRef.current = handleSubmitInvoice
    saveLayoutRef.current = handleSaveLayout
    customisingRef.current = customising
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) {
        e.preventDefault()
        if (customisingRef.current) {
          if (e.key === 's') saveLayoutRef.current()
        } else submitRef.current()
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

  if (layoutQuery.isLoading) {
    return <LoadingState label="Loading the invoice form…" className="min-h-[400px]" />
  }

  const locked = isCancelled || isSubmitting

  const stepNumber = (b: FormBlock) => {
    const steps = layout.blocks.filter((x) => STEP_TYPES.includes(x.type))
    const i = steps.findIndex((x) => x.id === b.id)
    return i < 0 ? null : i + 1
  }
  const summaryBlock = layout.blocks.find((b) => b.type === 'summary')
  const notesBlockShown = layout.blocks.some((b) => b.type === 'notes' && b.visible)

  const notesInput = (id: string) => (
    <div>
      <label htmlFor={id} className="field-label">
        Notes / reference <span className="font-normal text-ink-muted">(optional)</span>
      </label>
      <input
        id={id}
        type="text"
        value={notes}
        disabled={locked}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Internal remark or order reference"
        className="field-input"
      />
    </div>
  )

  const renderBlock = (block: FormBlock): React.ReactNode => {
    switch (block.type) {
      case 'customer':
        return (
          <BlockCard block={block} step={stepNumber(block)}>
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

              {blockOption(block, 'show_area') && (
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
              )}

              {blockOption(block, 'show_invoice_date') && (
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
              )}

              {blockOption(block, 'show_notes') && !notesBlockShown && notesInput(ids.notes)}
            </div>
          </BlockCard>
        )

      case 'suggestions':
        if (isCancelled) return null
        return (
          <CustomerSuggestions
            customerId={selectedCustomerId}
            isNewCustomer={!selectedCustomerId && shopName.trim() !== ''}
            addedProductIds={addedProductIds}
            disabled={locked}
            onAdd={handleAddSuggestion}
            title={blockTitle(block)}
            description={block.description || undefined}
          />
        )

      case 'add_product':
        if (isCancelled) return null
        return (
          <BlockCard
            block={block}
            step={stepNumber(block)}
            description={
              block.description !== null ? (
                block.description
              ) : blockOption(block, 'show_keyboard_hint') ? (
                <>
                  Pick a product, set quantity and price, then press <kbd className="font-mono text-[11px]">Enter</kbd> or Add.
                </>
              ) : (
                'Pick a product, set quantity and price, then choose Add.'
              )
            }
          >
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
          </BlockCard>
        )

      case 'line_items': {
        const showSku = blockOption(block, 'show_sku')
        const showStepper = blockOption(block, 'show_qty_stepper')
        return (
          <BlockCard
            block={block}
            step={stepNumber(block)}
            headingExtra={
              <>
                {' '}
                <span className="text-ink-muted font-semibold">({items.length})</span>
              </>
            }
            description={
              block.description !== null
                ? block.description
                : items.length > 0 && !isCancelled
                  ? 'Quantities and prices can be edited below.'
                  : ''
            }
          >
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
                              {showSku && it.sku && <span className="block text-[10.5px] text-ink-muted font-normal">{it.sku}</span>}
                              {lineError && (
                                <span id={`line-err-${it.id}`} className="block field-error">
                                  {lineError}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <div className="inline-flex items-center gap-1 bg-surface-sunken border border-line-strong rounded-lg p-0.5">
                                {showStepper && (
                                  <button
                                    type="button"
                                    disabled={locked || (num(it.quantity) || 0) <= 1}
                                    onClick={() => stepQty(it, -1)}
                                    className="w-7 h-7 rounded flex items-center justify-center text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-40"
                                    aria-label={`Decrease quantity of ${it.product_name}`}
                                  >
                                    <Minus className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                )}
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
                                {showStepper && (
                                  <button
                                    type="button"
                                    disabled={locked}
                                    onClick={() => stepQty(it, 1)}
                                    className="w-7 h-7 rounded flex items-center justify-center text-ink-secondary hover:bg-surface hover:text-ink disabled:opacity-40"
                                    aria-label={`Increase quantity of ${it.product_name}`}
                                  >
                                    <Plus className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                )}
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
          </BlockCard>
        )
      }

      case 'extra_charges':
        return (
          <BlockCard block={block} step={stepNumber(block)} description={block.description ?? ''}>
            <fieldset disabled={locked}>
              <legend className="sr-only">{blockTitle(block)}</legend>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8">
                  <label htmlFor={ids.extraDesc} className="field-label">
                    Description <span className="font-normal text-ink-muted">(optional)</span>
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
          </BlockCard>
        )

      case 'notes':
        return <BlockCard block={block} step={stepNumber(block)}>{notesInput(`${ids.notes}-block`)}</BlockCard>

      case 'invoice_type':
        return (
          <BlockCard block={block} step={stepNumber(block)} description={block.description ?? ''}>
            <fieldset disabled={locked}>
              <legend className="sr-only">{blockTitle(block)}</legend>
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
          </BlockCard>
        )

      case 'summary':
        return (
          <BlockCard block={block} step={stepNumber(block)} description={block.description ?? ''}>
            <dl className="flex flex-col gap-2.5 text-[13px]">
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">
                  Products{' '}
                  {blockOption(block, 'show_line_count') && (
                    <span className="text-ink-muted">
                      ({items.length} lines · {totalQty.toLocaleString('en-IN')} qty)
                    </span>
                  )}
                </dt>
                <dd className="font-semibold text-ink font-mono">{formatCurrency(productSubtotal)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-secondary">Extra charges</dt>
                <dd className="font-semibold text-ink font-mono">{formatCurrency(extraCharges)}</dd>
              </div>
              {blockOption(block, 'show_gst_row') && (
                <div className="flex items-center justify-between">
                  <dt className="text-ink-secondary">
                    GST <span className="text-ink-muted">(not applied)</span>
                  </dt>
                  <dd className="font-semibold text-ink font-mono">{formatCurrency(0)}</dd>
                </div>
              )}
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
          </BlockCard>
        )

      case 'payment':
      case 'delivery':
      case 'discount':
      case 'terms':
      case 'custom_fields': {
        const terms = block.type === 'terms' && blockOption(block, 'show_business_terms') ? businessSettings?.terms_and_conditions?.trim() : ''
        return (
          <BlockCard block={block} step={stepNumber(block)}>
            {terms && (
              <div className="mb-4 p-3 rounded-[10px] bg-surface-sunken border border-line text-[12.5px] text-ink-body whitespace-pre-line">
                {terms}
              </div>
            )}
            <CustomFieldInputs
              fields={block.fields.filter((f) => f.visible)}
              valueOf={valueOf}
              onChange={setCustomValue}
              errors={customErrors}
              readOnly={typeChanged}
              disabled={locked}
            />
          </BlockCard>
        )
      }

      case 'divider':
        return (
          <div role="separator" aria-hidden={!block.show_line} className={DIVIDER_SPACE[block.spacing]}>
            {block.show_line ? <hr className="border-line-strong" /> : customising ? <div className="h-6" /> : null}
          </div>
        )

      case 'info':
        return (
          <section aria-labelledby={`block-${block.id}-heading`} className={cn('p-5 h-full', INFO_TONES[block.tone])}>
            <h2 id={`block-${block.id}-heading`} className="text-[14px] font-bold flex items-center gap-2">
              <Info className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
              {blockTitle(block)}
            </h2>
            {block.text && <p className="text-[12.5px] mt-1.5 whitespace-pre-line leading-relaxed">{block.text}</p>}
          </section>
        )

      default:
        return null
    }
  }

  /** A required block the user collapsed: title bar only, opened on demand. */
  const renderCollapsed = (block: FormBlock) => (
    <section className="card px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-[14px] font-bold text-ink">
        {stepNumber(block) !== null && <span className="text-primary-accent mr-1.5">{stepNumber(block)}</span>}
        {blockTitle(block)}
        {block.type === 'summary' && <span className="ml-2 font-mono text-primary-ink">{formatCurrency(grandTotal)}</span>}
        {block.type === 'line_items' && <span className="ml-1 text-ink-muted font-semibold">({items.length})</span>}
      </h2>
      <button
        type="button"
        className="btn-secondary btn-sm"
        aria-expanded={false}
        onClick={() => setExpanded((prev) => new Set([...prev, block.id]))}
      >
        Show
      </button>
    </section>
  )

  const renderFramed = (block: FormBlock, zoneBlocks: FormBlock[]) => {
    const spec = BLOCK_SPECS[block.type]
    let content: React.ReactNode
    if (!customising && !block.visible) {
      if (!spec.core) return null
      content = expanded.has(block.id) ? renderBlock(block) : renderCollapsed(block)
    } else {
      content = renderBlock(block)
    }
    if (content === null || content === undefined) {
      if (!customising) return null
      content = (
        <div className="card p-5 text-[12.5px] text-ink-muted">
          <strong className="text-ink">{blockTitle(block)}</strong> is not shown on cancelled invoices.
        </div>
      )
    }
    const pos = zoneBlocks.indexOf(block)
    return (
      <BlockFrame
        key={block.id}
        block={block}
        editing={customising}
        className={cn('col-span-1 min-w-0', WIDTH_SPAN[block.width])}
        isFirstInZone={pos === 0}
        isLastInZone={pos === zoneBlocks.length - 1}
        dragging={dragId === block.id}
        dropBefore={Boolean(dragId) && dragId !== block.id && dropTarget?.beforeId === block.id}
        onDragStart={setDragId}
        onDragEnd={() => {
          setDragId(null)
          setDropTarget(null)
        }}
        onDragOverBlock={handleDragOverBlock}
        onDrop={handleDrop}
        onMove={(id, delta) => {
          editDraft((l) => shiftBlock(l, id, delta))
          setAnnouncement(`${blockName(id)} moved ${delta < 0 ? 'up' : 'down'}.`)
        }}
        onSwitchColumn={(id) => {
          const b = draft.blocks.find((x) => x.id === id)
          if (!b) return
          const zone: Zone = b.zone === 'main' ? 'side' : 'main'
          editDraft((l) => moveBlock(l, id, zone, null))
          setAnnouncement(`${blockName(id)} moved to the ${zone} column.`)
          scrollToBlock(id)
        }}
        onSettings={setSettingsFor}
        onToggleVisible={(id) => {
          const b = draft.blocks.find((x) => x.id === id)
          if (!b) return
          editDraft((l) => updateBlock(l, id, { visible: !b.visible }))
          setAnnouncement(`${blockName(id)} ${b.visible ? (BLOCK_SPECS[b.type].core ? 'collapsed' : 'hidden') : 'shown'}.`)
        }}
        onDuplicate={(id) => {
          const { layout: next, id: copyId } = duplicateBlock(draft, id)
          if (!copyId) return
          setDraft(next)
          setAnnouncement(`${blockName(id)} duplicated.`)
          scrollToBlock(copyId)
        }}
        onDelete={handleDeleteBlock}
      >
        {content}
      </BlockFrame>
    )
  }

  const mainBlocks = layout.blocks.filter((b) => b.zone === 'main')
  const sideBlocks = layout.blocks.filter((b) => b.zone === 'side')
  const hasSide = sideBlocks.length > 0 || customising
  const [mainSpan, sideSpan] = COLUMN_SPANS[layout.side_width]

  const zoneDrop = (zone: Zone, empty: boolean) =>
    customising && (dragId || empty) ? (
      <ZoneDropArea
        active={Boolean(dragId) && dropTarget?.zone === zone && dropTarget.beforeId === null}
        empty={empty}
        label={empty ? `Drop a block here to use the ${zone} column` : `Drop at the end of the ${zone} column`}
        onDragOver={() => {
          if (dragId && (dropTarget?.zone !== zone || dropTarget.beforeId !== null)) setDropTarget({ zone, beforeId: null })
        }}
        onDrop={handleDrop}
      />
    ) : null

  // Values saved on this invoice for fields this form does not show: kept, and shown read-only
  const otherSavedCard =
    otherSavedValues.length > 0 ? (
      <section aria-labelledby="other-details-heading" className="col-span-1 sm:col-span-6 card p-5 sm:p-6">
        <h2 id="other-details-heading" className="text-[15px] font-bold text-ink">
          Other details on this invoice
        </h2>
        <p className="text-[12px] text-ink-muted mt-0.5 mb-3">
          Saved with fields your form does not show. They are kept when you save this invoice.
        </p>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px]">
          {otherSavedValues.map((v) => (
            <div key={v.key} className="min-w-0">
              <dt className="text-ink-muted">{v.label}</dt>
              <dd className="font-semibold text-ink whitespace-pre-line break-words">
                {v.type === 'checkbox' ? (v.value === 'true' ? 'Yes' : 'No') : v.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null

  // Always on the page, outside every configurable block: no layout can remove the way to save
  const actions = (
    <div className="col-span-1 sm:col-span-6 card p-5 sm:p-6 flex flex-col gap-2.5">
      {customising && (
        <p className="text-[12px] text-ink-muted text-center">Finish customising the form to create the invoice.</p>
      )}
      <button
        type="button"
        disabled={isSubmitting || isCancelled || customising}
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
        <button type="button" onClick={handleClearForm} disabled={isSubmitting || !isDirty || customising} className="btn-danger w-full h-[44px]">
          Clear form
        </button>
      )}

      {(!summaryBlock || blockOption(summaryBlock, 'show_shortcut_hint')) && (
        <p className="flex items-center justify-center gap-1.5 text-[11.5px] text-ink-muted pt-1">
          <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            Save with <kbd className="font-mono">Ctrl</kbd>+<kbd className="font-mono">S</kbd>
          </span>
        </p>
      )}
    </div>
  )

  const hiddenCoreNames = coreWarnings.hidden.map((b) => blockTitle(b)).join(', ')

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
            {canCustomise && !customising && (
              <button type="button" className="btn-secondary btn-sm" onClick={startCustomising}>
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                Customise form
              </button>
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

      {(layoutQuery.isError || layoutInfo?.warning) && !customising && (
        <div role="status" className="rounded-[14px] border border-warning-line bg-warning-soft p-4 flex items-start gap-3 text-warning-ink">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[13px]">
            {layoutInfo?.warning || 'Your invoice form layout could not be loaded, so the original layout is shown.'}
          </p>
        </div>
      )}

      {!customising && coreWarnings.hidden.length > 0 && (
        <div role="status" className="rounded-[14px] border border-warning-line bg-warning-soft p-4 flex flex-wrap items-center gap-3 text-warning-ink">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
          <p className="text-[13px] flex-1 min-w-[16rem]">
            <strong className="font-semibold">Collapsed: {hiddenCoreNames}.</strong> These are needed to create an invoice, so they
            are shown as bars you can open.
          </p>
          {canCustomise && layoutInfo?.has_user_layout && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={layoutBusy}
              onClick={() =>
                setConfirmRequest({
                  title: 'Restore the default layout?',
                  message: `Your own invoice form layout is removed and you get the ${layoutInfo.business_default ? 'business default' : 'original'} layout again.`,
                  confirmLabel: 'Restore default',
                  onConfirm: () => restoreDefaultMutation.mutate(),
                })
              }
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Restore default layout
            </button>
          )}
        </div>
      )}

      {customising && (
        <div
          role="region"
          aria-labelledby="customise-heading"
          className="md:sticky top-0 z-30 card px-4 py-3 border-primary/40 shadow-lg flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5"
        >
          <h2 id="customise-heading" className="text-[14px] font-bold text-ink flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-primary-accent" aria-hidden="true" />
            Customise the invoice form
            {draftDirty && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-warning-soft text-warning-ink border border-warning-line">
                Not saved
              </span>
            )}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setLibraryOpen(true)} disabled={layoutBusy}>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add block
            </button>
            <label htmlFor={ids.sideWidth} className="sr-only">
              Side column width
            </label>
            <select
              id={ids.sideWidth}
              className="hidden xl:block field-input h-8 w-auto text-[12px]"
              value={draft.side_width}
              onChange={(e) => setDraft((l) => ({ ...l, side_width: e.target.value as SideWidth }))}
              title="Side column width on wide screens"
            >
              <option value="narrow">Narrow side column</option>
              <option value="default">Standard side column</option>
              <option value="wide">Wide side column</option>
            </select>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setResetOpen(true)} disabled={layoutBusy}>
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset…
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={cancelCustomising} disabled={layoutBusy}>
              Cancel
            </button>
            {layoutInfo?.can_edit_business_default && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={handleSaveBusinessDefault}
                disabled={layoutBusy || layoutErrors.length > 0}
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                Save as business default
              </button>
            )}
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={handleSaveLayout}
              disabled={layoutBusy || layoutErrors.length > 0}
              aria-busy={saveLayoutMutation.isPending}
            >
              {saveLayoutMutation.isPending ? (
                <Spinner className="w-3.5 h-3.5 border-white border-t-transparent" label="Saving" />
              ) : (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Save changes
            </button>
          </div>
        </div>
      )}

      {customising && (
        <section aria-label="Customise form help" className="flex flex-col gap-3 -mt-3">
          <p className="text-[12px] text-ink-muted px-1">
            Drag blocks by their bar, or use the arrow buttons. Below is a live preview: nothing is saved until you press{' '}
            <strong>Save changes</strong>.
            {layoutInfo && (
              <>
                {' '}
                You are editing{' '}
                {layoutInfo.source === 'user' ? 'your own layout' : layoutInfo.source === 'business' ? 'the business default' : 'the original layout'}.
              </>
            )}
          </p>
          {layoutErrors.length > 0 && (
            <div role="alert" className="rounded-[12px] border border-danger-line bg-danger-soft px-3.5 py-2.5 text-[12.5px] text-danger-ink">
              <strong className="font-semibold">Fix before saving:</strong>
              <ul className="list-disc pl-5 mt-1">
                {layoutErrors.slice(0, 5).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
          {(coreWarnings.hidden.length > 0 || coreWarnings.moved.length > 0) && (
            <div role="status" className="rounded-[12px] border border-warning-line bg-warning-soft px-3.5 py-2.5 text-[12.5px] text-warning-ink flex gap-2.5">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                {coreWarnings.hidden.length > 0 && (
                  <p>
                    <strong className="font-semibold">{hiddenCoreNames}</strong>{' '}
                    {coreWarnings.hidden.length === 1 ? 'is' : 'are'} needed to create an invoice. When hidden,{' '}
                    {coreWarnings.hidden.length === 1 ? 'it shows' : 'they show'} as a collapsed bar that can be opened.
                  </p>
                )}
                {coreWarnings.moved.length > 0 && (
                  <p>
                    <strong className="font-semibold">{coreWarnings.moved.map((b) => blockTitle(b)).join(', ')}</strong>{' '}
                    {coreWarnings.moved.length === 1 ? 'is' : 'are'} not in the usual place. The form still works; use Reset to bring
                    back the original layout.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={cn(hasSide ? mainSpan : 'xl:col-span-12', 'grid grid-cols-1 sm:grid-cols-6 gap-5 items-start min-w-0')}>
          {mainBlocks.map((b) => renderFramed(b, mainBlocks))}
          {zoneDrop('main', mainBlocks.length === 0)}
          {otherSavedCard}
          {!hasSide && actions}
        </div>

        {hasSide && (
          <div className={cn(sideSpan, 'xl:sticky xl:top-0 grid grid-cols-1 sm:grid-cols-6 gap-5 items-start min-w-0')}>
            {sideBlocks.map((b) => renderFramed(b, sideBlocks))}
            {zoneDrop('side', sideBlocks.length === 0)}
            {actions}
          </div>
        )}
      </div>

      {customising && (
        <>
          <BlockSettingsDialog
            layout={draft}
            blockId={settingsFor}
            onClose={() => setSettingsFor(null)}
            onApply={(block) => {
              setDraft((l) => {
                const zoneChanged = l.blocks.find((b) => b.id === block.id)?.zone !== block.zone
                const updated = updateBlock(l, block.id, block)
                return zoneChanged ? moveBlock(updated, block.id, block.zone, null) : updated
              })
              setAnnouncement(`${blockTitle(block)} updated.`)
            }}
          />
          <BlockLibraryDialog open={libraryOpen} layout={draft} onClose={() => setLibraryOpen(false)} onAdd={handleAddBlock} />
          <Modal
            open={resetOpen}
            onClose={() => setResetOpen(false)}
            size="md"
            title="Reset the layout?"
            description="Choose a layout to start from. It replaces your changes in the preview; nothing is saved until you press Save changes."
            footer={
              <button type="button" className="btn-secondary btn-sm" onClick={() => setResetOpen(false)}>
                Cancel
              </button>
            }
          >
            <div className="flex flex-col gap-2.5">
              {layoutInfo?.business_default && (
                <button
                  type="button"
                  className="text-left p-3.5 rounded-[12px] border border-line-strong hover:bg-surface-sunken"
                  onClick={() => {
                    setDraft(normaliseLayout(layoutInfo.business_default))
                    setResetOpen(false)
                    toast.info('Previewing the business default. Press Save changes to use it.')
                  }}
                >
                  <span className="block text-[13px] font-bold text-ink">Business default</span>
                  <span className="block text-[12px] text-ink-secondary">The layout your administrator set for everyone.</span>
                </button>
              )}
              <button
                type="button"
                className="text-left p-3.5 rounded-[12px] border border-line-strong hover:bg-surface-sunken"
                onClick={() => {
                  setDraft(cloneLayout(DEFAULT_LAYOUT))
                  setResetOpen(false)
                  toast.info('Previewing the original layout. Press Save changes to use it.')
                }}
              >
                <span className="block text-[13px] font-bold text-ink">Original layout</span>
                <span className="block text-[12px] text-ink-secondary">The Create Invoice page as BB_EXL ships it.</span>
              </button>
              {layoutInfo?.can_edit_business_default && layoutInfo.business_default && (
                <button
                  type="button"
                  className="text-left p-3.5 rounded-[12px] border border-danger-line hover:bg-danger-soft"
                  onClick={() => {
                    setResetOpen(false)
                    setConfirmRequest({
                      title: 'Remove the business default?',
                      message:
                        'Users without their own layout will see the original layout again. Users with their own layout are not affected.',
                      confirmLabel: 'Remove business default',
                      danger: true,
                      onConfirm: () => removeBusinessDefaultMutation.mutate(),
                    })
                  }}
                >
                  <span className="block text-[13px] font-bold text-danger-ink">Remove the business default</span>
                  <span className="block text-[12px] text-ink-secondary">Administrators only. Saved immediately.</span>
                </button>
              )}
            </div>
          </Modal>
        </>
      )}
      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </div>
  )
}
