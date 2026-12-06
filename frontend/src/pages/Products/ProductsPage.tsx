import React, { useId, useState } from 'react'
import { Search, Plus, Edit2, Trash2, Package, ChevronDown, Download } from 'lucide-react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { productsApi, reportsApi } from '@/services/api'
import type { Product } from '@/types'
import { cn, formatCurrency } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, ErrorState, PageHeader, Spinner, TableSkeleton } from '@/components/ui/States'
import { useDebouncedValue } from '@/hooks/useUiHelpers'
import { gstRateError, hsnError } from '@/lib/parties'
import { toast } from 'sonner'

const EMPTY_FORM = {
  sku: '',
  name: '',
  category_id: '',
  unit: 'pcs',
  selling_price: '',
  tax_rate: '0',
  hsn_code: '',
  description: '',
}

type FormErrors = { sku?: string; name?: string; selling_price?: string; tax_rate?: string; hsn_code?: string }

export const ProductsPage: React.FC = () => {
  const queryClient = useQueryClient()
  const searchId = useId()
  const categoryFilterId = useId()
  const f = { sku: useId(), category: useId(), name: useId(), unit: useId(), price: useId(), desc: useId(), gst: useId(), hsn: useId() }

  const [search, setSearch] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [productForm, setProductForm] = useState(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState<FormErrors>({})

  const debouncedSearch = useDebouncedValue(search.trim(), 300)

  const {
    data: products = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['products', debouncedSearch, selectedCategoryId],
    queryFn: () =>
      productsApi.list({
        search: debouncedSearch || undefined,
        category_id: selectedCategoryId || undefined,
      }),
    placeholderData: keepPreviousData,
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: productsApi.listCategories,
  })

  const closeForm = () => {
    setIsFormOpen(false)
    setEditingProduct(null)
    setProductForm(EMPTY_FORM)
    setFormErrors({})
  }

  const onSaved = (message: string) => {
    queryClient.invalidateQueries({ queryKey: ['products'] })
    queryClient.invalidateQueries({ queryKey: ['productsAutocomplete'] })
    queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
    toast.success(message)
    closeForm()
  }

  const createMutation = useMutation({
    mutationFn: productsApi.create,
    onSuccess: () => onSaved('Product added.'),
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not add the product.')),
  })

  const updateMutation = useMutation({
    mutationFn: (v: { id: string; data: Partial<Product> }) => productsApi.update(v.id, v.data),
    onSuccess: () => onSaved('Product updated.'),
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not save the product.')),
  })

  const archiveMutation = useMutation({
    mutationFn: productsApi.delete,
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['productsAutocomplete'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(data?.message || 'Product archived.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not archive the product.')),
  })

  const isSaving = createMutation.isPending || updateMutation.isPending

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const price = parseFloat(productForm.selling_price)
    const errs: FormErrors = {}
    if (!productForm.sku.trim()) errs.sku = 'Enter a SKU code.'
    if (!productForm.name.trim()) errs.name = 'Enter the product name.'
    if (!productForm.selling_price.trim() || !Number.isFinite(price) || price < 0) errs.selling_price = 'Enter a price of 0 or more.'
    if (gstRateError(productForm.tax_rate)) errs.tax_rate = gstRateError(productForm.tax_rate)
    if (hsnError(productForm.hsn_code)) errs.hsn_code = hsnError(productForm.hsn_code)
    setFormErrors(errs)
    if (errs.sku || errs.name || errs.selling_price || errs.tax_rate || errs.hsn_code) {
      document
        .getElementById(errs.sku ? f.sku : errs.name ? f.name : errs.selling_price ? f.price : errs.tax_rate ? f.gst : f.hsn)
        ?.focus()
      return
    }

    const payload = {
      sku: productForm.sku.trim().toUpperCase(),
      name: productForm.name.trim(),
      category_id: productForm.category_id || undefined,
      unit: productForm.unit.trim() || 'pcs',
      selling_price: price,
      // kept as saved (e.g. from an invoice); never reset to 0 by an edit
      tax_rate: Number(productForm.tax_rate.trim() || '0'),
      hsn_code: productForm.hsn_code.replace(/\s+/g, '') || null,
      description: productForm.description.trim(),
    }
    if (editingProduct) updateMutation.mutate({ id: editingProduct.id, data: payload as any })
    else createMutation.mutate(payload as any)
  }

  const openAdd = () => {
    setEditingProduct(null)
    setProductForm(EMPTY_FORM)
    setFormErrors({})
    setIsFormOpen(true)
  }

  const openEdit = (p: Product) => {
    setEditingProduct(p)
    setProductForm({
      sku: p.sku,
      name: p.name,
      category_id: p.category_id || '',
      unit: p.unit,
      selling_price: String(p.selling_price),
      tax_rate: String(Number(p.tax_rate ?? 0)),
      hsn_code: p.hsn_code || '',
      description: p.description || '',
    })
    setFormErrors({})
    setIsFormOpen(true)
  }

  const field = (key: keyof typeof EMPTY_FORM, value: string) => {
    setProductForm((pf) => ({ ...pf, [key]: value }))
    if (key in formErrors) setFormErrors((fe) => ({ ...fe, [key]: undefined }))
  }

  const hasFilters = Boolean(debouncedSearch || selectedCategoryId)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Products"
        description="Your catalog: SKUs, units and selling prices."
        actions={
          <>
            <a href={reportsApi.exportProductsUrl} download className="btn-secondary">
              <Download className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              Export (.xlsx)
            </a>
            <button type="button" onClick={openAdd} className="btn-primary">
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add product
            </button>
          </>
        }
      />

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap" role="search" aria-label="Filter products">
        <div className="w-full sm:w-[320px] h-10 px-3.5 bg-surface border border-line-strong rounded-full flex items-center gap-2.5 focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/10 shadow-sm transition-all">
          <Search className="w-4 h-4 text-ink-muted" aria-hidden="true" />
          <label htmlFor={searchId} className="sr-only">
            Search products
          </label>
          <input
            id={searchId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by SKU or product name"
            className="focus-ring-none w-full text-[12.5px] text-ink placeholder-ink-faint bg-transparent outline-none"
          />
          {isFetching && !isLoading && <Spinner className="w-3.5 h-3.5" label="Updating results" />}
        </div>

        <div className="relative">
          <label htmlFor={categoryFilterId} className="sr-only">
            Category
          </label>
          <select
            id={categoryFilterId}
            value={selectedCategoryId}
            onChange={(e) => setSelectedCategoryId(e.target.value)}
            className="h-10 pl-4 pr-9 bg-surface border border-line-strong hover:border-line-hover rounded-full text-[12.5px] font-medium text-ink outline-none shadow-sm cursor-pointer appearance-none"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
        </div>

        {!isLoading && !isError && (
          <span className="px-3.5 py-1.5 rounded-full bg-primary-soft text-primary-ink text-[11.5px] font-semibold" aria-live="polite">
            {products.length} {products.length === 1 ? 'product' : 'products'}
          </span>
        )}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {isError ? (
          <ErrorState title="Couldn't load products" error={error} onRetry={() => refetch()} />
        ) : !isLoading && products.length === 0 ? (
          hasFilters ? (
            <EmptyState
              icon={Search}
              title="No products match these filters"
              description="Try another search or category."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setSearch('')
                    setSelectedCategoryId('')
                  }}
                  className="btn-secondary btn-sm"
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={Package}
              title="Your catalog is empty"
              description="Add products so they can be picked quickly when creating invoices."
              action={
                <button type="button" onClick={openAdd} className="btn-primary btn-sm">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add product
                </button>
              }
            />
          )
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', isFetching && !isLoading && 'opacity-70')}>
            <table className="w-full text-left border-collapse min-w-[760px]">
              <caption className="sr-only">Products</caption>
              <thead>
                <tr className="table-head">
                  <th scope="col" className="py-3 px-4">SKU</th>
                  <th scope="col" className="py-3 px-4">Product</th>
                  <th scope="col" className="py-3 px-3">Category</th>
                  <th scope="col" className="py-3 px-3">Unit</th>
                  <th scope="col" className="py-3 px-3 text-right">Selling price</th>
                  <th scope="col" className="py-3 px-3 text-right">Sold</th>
                  <th scope="col" className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-[12.5px]">
                {isLoading ? (
                  <TableSkeleton columns={7} />
                ) : (
                  products.map((p) => (
                    <tr key={p.id} className="table-row-hover">
                      <td className="py-3 px-4 font-mono font-semibold text-primary-ink whitespace-nowrap">{p.sku}</td>
                      <td className="py-3 px-4 font-semibold text-ink">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-[8px] bg-surface-hover flex items-center justify-center text-ink-muted flex-shrink-0" aria-hidden="true">
                            <Package className="w-3.5 h-3.5" />
                          </span>
                          {p.name}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-surface-hover text-ink-body whitespace-nowrap">
                          {p.category_name || 'General'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-ink-secondary uppercase font-mono">{p.unit}</td>
                      <td className="py-3 px-3 text-right font-bold text-ink font-mono whitespace-nowrap">{formatCurrency(p.selling_price)}</td>
                      <td className="py-3 px-3 text-right text-success-ink font-semibold font-mono">{Number(p.sold_count || 0).toFixed(0)}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-2">
                          <button type="button" onClick={() => openEdit(p)} className="icon-btn" aria-label={`Edit ${p.name}`} title="Edit">
                            <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Archive ${p.name}? It will no longer appear in the catalog. Past invoices are not affected.`)) {
                                archiveMutation.mutate(p.id)
                              }
                            }}
                            disabled={archiveMutation.isPending}
                            className="icon-btn-danger"
                            aria-label={`Archive ${p.name}`}
                            title="Archive"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / edit product */}
      <Modal
        open={isFormOpen}
        onClose={closeForm}
        busy={isSaving}
        title={editingProduct ? 'Edit product' : 'Add product'}
        description={editingProduct ? editingProduct.name : 'SKU, name and price are required.'}
        footer={
          <>
            <button type="button" onClick={closeForm} disabled={isSaving} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" form="product-form" disabled={isSaving} aria-busy={isSaving} className="btn-primary">
              {isSaving ? 'Saving…' : editingProduct ? 'Save changes' : 'Save product'}
            </button>
          </>
        }
      >
        <form id="product-form" noValidate onSubmit={handleFormSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={f.sku} className="field-label">
                SKU code *
              </label>
              <input
                id={f.sku}
                type="text"
                value={productForm.sku}
                onChange={(e) => field('sku', e.target.value)}
                placeholder="e.g. SKU-NEP-01"
                aria-invalid={formErrors.sku ? true : undefined}
                aria-describedby={formErrors.sku ? `${f.sku}-err` : undefined}
                className="field-input uppercase placeholder:normal-case"
              />
              {formErrors.sku && (
                <p id={`${f.sku}-err`} className="field-error">
                  {formErrors.sku}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={f.category} className="field-label">
                Category
              </label>
              <select id={f.category} value={productForm.category_id} onChange={(e) => field('category_id', e.target.value)} className="field-input">
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor={f.name} className="field-label">
              Product name *
            </label>
            <input
              id={f.name}
              type="text"
              value={productForm.name}
              onChange={(e) => field('name', e.target.value)}
              placeholder="e.g. 1 inch extension nipple SS 50D"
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
              <label htmlFor={f.unit} className="field-label">
                Unit
              </label>
              <input id={f.unit} type="text" value={productForm.unit} onChange={(e) => field('unit', e.target.value)} placeholder="pcs, box, kg" className="field-input" />
            </div>
            <div>
              <label htmlFor={f.price} className="field-label">
                Selling price (₹) *
              </label>
              <input
                id={f.price}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={productForm.selling_price}
                onChange={(e) => field('selling_price', e.target.value)}
                placeholder="0.00"
                aria-invalid={formErrors.selling_price ? true : undefined}
                aria-describedby={formErrors.selling_price ? `${f.price}-err` : undefined}
                className="field-input"
              />
              {formErrors.selling_price && (
                <p id={`${f.price}-err`} className="field-error">
                  {formErrors.selling_price}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={f.gst} className="field-label">
                GST rate (%)
              </label>
              <input
                id={f.gst}
                type="text"
                inputMode="decimal"
                value={productForm.tax_rate}
                onChange={(e) => field('tax_rate', e.target.value)}
                aria-invalid={formErrors.tax_rate ? true : undefined}
                aria-describedby={formErrors.tax_rate ? `${f.gst}-err` : undefined}
                className="field-input"
              />
              {formErrors.tax_rate && (
                <p id={`${f.gst}-err`} className="field-error">
                  {formErrors.tax_rate}
                </p>
              )}
            </div>
            <div>
              <label htmlFor={f.hsn} className="field-label">
                HSN / SAC <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <input
                id={f.hsn}
                type="text"
                inputMode="numeric"
                maxLength={16}
                value={productForm.hsn_code}
                onChange={(e) => field('hsn_code', e.target.value)}
                placeholder="e.g. 3917"
                aria-invalid={formErrors.hsn_code ? true : undefined}
                aria-describedby={formErrors.hsn_code ? `${f.hsn}-err` : undefined}
                className="field-input"
              />
              {formErrors.hsn_code && (
                <p id={`${f.hsn}-err`} className="field-error">
                  {formErrors.hsn_code}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor={f.desc} className="field-label">
              Description <span className="font-normal text-ink-muted">(optional)</span>
            </label>
            <textarea
              id={f.desc}
              rows={2}
              value={productForm.description}
              onChange={(e) => field('description', e.target.value)}
              placeholder="Material, grade or packaging"
              className="field-input h-auto py-2.5"
            />
          </div>
          {editingProduct && (
            <p className="field-hint">Price changes apply to new invoices only. Existing invoices keep the price they were billed at.</p>
          )}
        </form>
      </Modal>
    </div>
  )
}
