import React, { useState } from 'react'
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Package,
  X,
  ChevronDown,
  Download
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { productsApi, reportsApi } from '@/services/api'
import type { Product } from '@/types'
import { formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'

export const ProductsPage: React.FC = () => {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('')
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)

  // Form State
  const [productForm, setProductForm] = useState({
    sku: '',
    name: '',
    category_id: '',
    unit: 'pcs',
    selling_price: '',
    tax_rate: '18.00',
    description: '',
  })

  // Fetch Products
  const { data: products = [], isLoading } = useQuery({
    queryKey: ['products', search, selectedCategoryId],
    queryFn: () =>
      productsApi.list({
        search: search || undefined,
        category_id: selectedCategoryId || undefined,
      }),
  })

  // Fetch Categories
  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: productsApi.listCategories,
  })

  // Create Product Mutation
  const createMutation = useMutation({
    mutationFn: productsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success('Product created successfully!')
      setIsAddModalOpen(false)
      resetForm()
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to create product.')
    },
  })

  // Update Product Mutation
  const updateMutation = useMutation({
    mutationFn: (variables: { id: string; data: Partial<Product> }) =>
      productsApi.update(variables.id, variables.data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success('Product updated successfully!')
      setEditingProduct(null)
      resetForm()
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to update product.')
    },
  })

  // Archive Mutation
  const archiveMutation = useMutation({
    mutationFn: productsApi.delete,
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
      toast.success(data.message || 'Product archived.')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to archive product.')
    },
  })

  const resetForm = () => {
    setProductForm({
      sku: '',
      name: '',
      category_id: '',
      unit: 'pcs',
      selling_price: '',
      tax_rate: '18.00',
      description: '',
    })
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!productForm.sku || !productForm.name || !productForm.selling_price) {
      toast.error('SKU, product name, and selling price are required.')
      return
    }

    const payload = {
      sku: productForm.sku.toUpperCase(),
      name: productForm.name,
      category_id: productForm.category_id || undefined,
      unit: productForm.unit,
      selling_price: parseFloat(productForm.selling_price),
      tax_rate: parseFloat(productForm.tax_rate),
      description: productForm.description,
    }

    if (editingProduct) {
      updateMutation.mutate({ id: editingProduct.id, data: payload })
    } else {
      createMutation.mutate(payload)
    }
  }

  const handleEditClick = (p: Product) => {
    setEditingProduct(p)
    setProductForm({
      sku: p.sku,
      name: p.name,
      category_id: p.category_id || '',
      unit: p.unit,
      selling_price: p.selling_price.toString(),
      tax_rate: p.tax_rate.toString(),
      description: p.description || '',
    })
  }

  const handleExportProducts = () => {
    window.open(reportsApi.exportProductsUrl, '_blank')
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-[#111827] tracking-tight">Products</h1>
          <p className="text-[12px] text-[#6B7280] mt-0.5">
            Manage inventory catalog, pricing, SKU, and tax rates
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleExportProducts}
            className="h-[40px] px-4 bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] text-[#111827] rounded-full text-[12px] font-semibold flex items-center gap-2 shadow-sm transition-all"
          >
            <Download className="w-3.5 h-3.5 text-[#6B7280]" />
            Export (.xlsx)
          </button>

          <button
            onClick={() => {
              resetForm()
              setIsAddModalOpen(true)
            }}
            className="h-[40px] px-5 bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white rounded-full text-[12px] font-semibold flex items-center gap-2 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 text-white" />
            Add product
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
              placeholder="Search by SKU or product name"
              className="w-full text-[12px] text-[#111827] placeholder-[#9CA3AF] bg-transparent outline-none"
            />
          </div>

          {/* Category Filter */}
          <div className="relative">
            <select
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              className="h-[39px] pl-4 pr-9 bg-white border border-[#EEF0F4] rounded-full text-[12px] font-medium text-[#111827] outline-none shadow-sm cursor-pointer appearance-none"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Total catalog items badge */}
          <div className="px-3.5 py-1.5 rounded-full bg-[#EAF1FF] text-[#2F66F6] text-[11px] font-semibold">
            Catalog items: {products.length}
          </div>
        </div>
      </div>

      {/* Products Table Card */}
      <div className="bg-white border border-[#EEF0F4] rounded-[16px] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F8FA] border-b border-[#EEF0F4] text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Product Name</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Unit</th>
                <th className="py-3 px-3 text-right">Selling Price</th>
                <th className="py-3 px-3 text-right">GST Rate</th>
                <th className="py-3 px-3 text-right">Total Sold</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0F4] text-[12px]">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#6B7280]">
                    Loading products…
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-[#6B7280]">
                    No products found matching your search.
                  </td>
                </tr>
              ) : (
                products.map((p) => (
                  <tr key={p.id} className="table-row-hover">
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#2F66F6]">{p.sku}</td>
                    <td className="py-3.5 px-4 font-semibold text-[#111827]">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-[8px] bg-[#F3F4F6] flex items-center justify-center text-[#6B7280] flex-shrink-0 transition-transform hover:scale-105">
                          <Package className="w-3.5 h-3.5" />
                        </div>
                        <span>{p.name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-[#F3F4F6] text-[#6B7280]">
                        {p.category_name || 'General'}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-[#6B7280] uppercase font-mono">{p.unit}</td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#111827] font-mono">
                      {formatCurrency(p.selling_price)}
                    </td>
                    <td className="py-3.5 px-3 text-right text-[#6B7280] font-mono">{p.tax_rate}%</td>
                    <td className="py-3.5 px-3 text-right text-[#16A34A] font-semibold font-mono">
                      {Number(p.sold_count).toFixed(0)} sold
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => handleEditClick(p)}
                          className="w-7 h-7 rounded-[8px] bg-white border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/30 text-[#6B7280] hover:text-[#2F66F6] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="Edit product"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Archive product ${p.name}?`)) {
                              archiveMutation.mutate(p.id)
                            }
                          }}
                          className="w-7 h-7 rounded-[8px] bg-[#FDE7EA] hover:bg-rose-200 text-[#E11D48] flex items-center justify-center btn-press transition-all cursor-pointer shadow-xs"
                          title="Archive product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {(isAddModalOpen || editingProduct) && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] max-w-lg w-full p-6 shadow-2xl border border-[#EEF0F4] modal-animate-enter">
            <div className="flex items-center justify-between pb-4 border-b border-[#EEF0F4]">
              <h2 className="text-[18px] font-bold text-[#111827]">
                {editingProduct ? 'Edit Product' : 'Add New Catalog Item'}
              </h2>
              <button
                onClick={() => {
                  setIsAddModalOpen(false)
                  setEditingProduct(null)
                  resetForm()
                }}
                className="w-8 h-8 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="flex flex-col gap-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    placeholder="e.g. SKU-NEP-01"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Category
                  </label>
                  <select
                    value={productForm.category_id}
                    onChange={(e) => setProductForm({ ...productForm, category_id: e.target.value })}
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  >
                    <option value="">Select Category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                  placeholder="e.g. 1_inch extention neppal ss 50D"
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Unit
                  </label>
                  <input
                    type="text"
                    value={productForm.unit}
                    onChange={(e) => setProductForm({ ...productForm, unit: e.target.value })}
                    placeholder="pcs, box"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    Price (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={productForm.selling_price}
                    onChange={(e) => setProductForm({ ...productForm, selling_price: e.target.value })}
                    placeholder="0.00"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                    GST Tax (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={productForm.tax_rate}
                    onChange={(e) => setProductForm({ ...productForm, tax_rate: e.target.value })}
                    placeholder="18.00"
                    className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                  />
                </div>
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  placeholder="Material specs, grade, packaging info..."
                  className="w-full p-2.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#EEF0F4]">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false)
                    setEditingProduct(null)
                    resetForm()
                  }}
                  className="px-4 py-2 rounded-full border border-[#EEF0F4] text-[13px] font-semibold text-[#111827] hover:bg-[#F9FAFB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-6 py-2 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4]"
                >
                  {createMutation.isPending || updateMutation.isPending ? 'Saving…' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
