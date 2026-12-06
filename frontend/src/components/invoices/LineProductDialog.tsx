import React, { useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import type { ProductCategory } from '@/types'
import { emptyProductDetails, type ProductDetailsDraft } from '@/lib/parties'
import { ProductDetailsFields } from './ProductDetailsFields'

/** Mount while a line is being edited; it opens on mount. */
interface Props {
  productName: string
  save: boolean
  details: ProductDetailsDraft | undefined
  categories: ProductCategory[]
  /** Errors for the given details (format, and codes already used) */
  validate: (d: ProductDetailsDraft) => Partial<Record<keyof ProductDetailsDraft, string>>
  onClose: () => void
  onApply: (save: boolean, details: ProductDetailsDraft) => void
}

/** Catalog details of a product typed on the invoice; it is saved to Products with the invoice. */
export const LineProductDialog: React.FC<Props> = ({ productName, save, details, categories, validate, onClose, onApply }) => {
  const [draft, setDraft] = useState<ProductDetailsDraft>(() => details ?? emptyProductDetails())
  // "Save to Products" on a line that was not going to be saved: ticked, since that is why it was opened
  const [saveIt, setSaveIt] = useState(save || !details)
  const [errors, setErrors] = useState<Partial<Record<keyof ProductDetailsDraft, string>>>({})

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Product details: ${productName}`}
      description="Nothing is saved until you create the invoice."
      footer={
        <>
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => {
              const e = saveIt ? validate(draft) : {}
              setErrors(e)
              if (Object.keys(e).length) return
              onApply(saveIt, draft)
              onClose()
            }}
          >
            Apply
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex items-start gap-2.5 text-[13px] text-ink cursor-pointer">
          <input type="checkbox" className="mt-0.5 w-4 h-4 accent-primary" checked={saveIt} onChange={(e) => setSaveIt(e.target.checked)} />
          <span>
            <span className="font-semibold">Save to Products</span>
            <span className="block text-[11.5px] text-ink-muted">Untick for a one-off item that should only appear on this invoice.</span>
          </span>
        </label>
        {saveIt && <ProductDetailsFields value={draft} onChange={setDraft} errors={errors} categories={categories} />}
      </div>
    </Modal>
  )
}
