import React, { useId } from 'react'
import type { ProductCategory } from '@/types'
import { COMMON_UNITS, GST_RATES, type ProductDetailsDraft } from '@/lib/parties'

interface Props {
  value: ProductDetailsDraft
  onChange: (next: ProductDetailsDraft) => void
  errors: Partial<Record<keyof ProductDetailsDraft, string>>
  categories: ProductCategory[]
  disabled?: boolean
}

/** Catalog details of a product that is added from the invoice (saved with the invoice). */
export const ProductDetailsFields: React.FC<Props> = ({ value, onChange, errors, categories, disabled }) => {
  const id = useId()
  const set = (patch: Partial<ProductDetailsDraft>) => onChange({ ...value, ...patch })
  const err = (key: keyof ProductDetailsDraft) =>
    errors[key] ? (
      <p id={`${id}-${key}-err`} className="field-error">
        {errors[key]}
      </p>
    ) : null
  const aria = (key: keyof ProductDetailsDraft) => ({
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `${id}-${key}-err` : undefined,
  })

  return (
    <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor={`${id}-sku`} className="field-label">
          Code / SKU
        </label>
        <input
          id={`${id}-sku`}
          value={value.sku}
          disabled={disabled}
          maxLength={64}
          onChange={(e) => set({ sku: e.target.value })}
          placeholder="Automatic"
          className="field-input uppercase placeholder:normal-case"
          {...aria('sku')}
        />
        {err('sku')}
      </div>
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor={`${id}-cat`} className="field-label">
          Category
        </label>
        <input
          id={`${id}-cat`}
          list={`${id}-cats`}
          value={value.category}
          disabled={disabled}
          maxLength={128}
          onChange={(e) => set({ category: e.target.value })}
          placeholder="e.g. Pipes"
          className="field-input"
          {...aria('category')}
        />
        <datalist id={`${id}-cats`}>
          {categories.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
        {err('category')}
      </div>
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor={`${id}-unit`} className="field-label">
          Unit
        </label>
        <input
          id={`${id}-unit`}
          list={`${id}-units`}
          value={value.unit}
          disabled={disabled}
          maxLength={32}
          onChange={(e) => set({ unit: e.target.value })}
          className="field-input"
          {...aria('unit')}
        />
        <datalist id={`${id}-units`}>
          {COMMON_UNITS.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
        {err('unit')}
      </div>
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor={`${id}-gst`} className="field-label">
          GST rate (%)
        </label>
        <input
          id={`${id}-gst`}
          list={`${id}-gsts`}
          inputMode="decimal"
          value={value.tax_rate}
          disabled={disabled}
          onChange={(e) => set({ tax_rate: e.target.value })}
          className="field-input"
          {...aria('tax_rate')}
        />
        <datalist id={`${id}-gsts`}>
          {GST_RATES.map((r) => (
            <option key={r} value={String(r)} />
          ))}
        </datalist>
        {err('tax_rate')}
      </div>
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor={`${id}-hsn`} className="field-label">
          HSN / SAC
        </label>
        <input
          id={`${id}-hsn`}
          inputMode="numeric"
          value={value.hsn_code}
          disabled={disabled}
          maxLength={16}
          onChange={(e) => set({ hsn_code: e.target.value })}
          placeholder="e.g. 3917"
          className="field-input"
          {...aria('hsn_code')}
        />
        {err('hsn_code')}
      </div>
      <div className="col-span-2 sm:col-span-6">
        <label htmlFor={`${id}-desc`} className="field-label">
          Description <span className="font-normal text-ink-muted">(optional)</span>
        </label>
        <input
          id={`${id}-desc`}
          value={value.description}
          disabled={disabled}
          maxLength={1000}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="Brand, size, colour"
          className="field-input"
          {...aria('description')}
        />
        {err('description')}
      </div>
    </div>
  )
}
