import React, { useState } from 'react'
import { Box, Users } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import type { PossibleDuplicates } from '@/types'
import { formatCurrency } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** For the customer and each product line: an existing record's id, or 'new'. */
export interface DuplicateChoices {
  customer: string | null
  products: Record<number, string>
}

interface Props {
  /** Mount the dialog only while there are conflicts; it opens on mount */
  conflicts: PossibleDuplicates
  busy?: boolean
  onCancel: () => void
  onConfirm: (choices: DuplicateChoices) => void
}

const Option: React.FC<{
  name: string
  checked: boolean
  onChange: () => void
  title: React.ReactNode
  detail?: React.ReactNode
}> = ({ name, checked, onChange, title, detail }) => (
  <label
    className={cn(
      'flex items-start gap-3 p-3 rounded-[12px] border cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary',
      checked ? 'border-primary bg-primary-soft' : 'border-line-strong hover:bg-surface-sunken'
    )}
  >
    <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-0.5 w-4 h-4 accent-primary" />
    <span className="min-w-0">
      <span className="block text-[13px] font-semibold text-ink">{title}</span>
      {detail && <span className="block text-[11.5px] text-ink-secondary">{detail}</span>}
    </span>
  </label>
)

/**
 * The server found customers or products that look like the new ones on this invoice. The user
 * picks, for each, an existing record or a new one; nothing was saved yet.
 */
export const DuplicateChoiceDialog: React.FC<Props> = ({ conflicts, busy, onCancel, onConfirm }) => {
  // Preselect the first existing record for each (the safer choice)
  const [choices, setChoices] = useState<DuplicateChoices>(() => ({
    customer: conflicts.customer ? conflicts.customer.candidates[0].id : null,
    products: Object.fromEntries(conflicts.products.map((p) => [p.line, p.candidates[0].id])),
  }))

  return (
    <Modal
      open
      onClose={onCancel}
      busy={busy}
      size="lg"
      title="Use existing records or create new ones?"
      description="Nothing has been saved yet. Choose for each one, then the invoice is created."
      footer={
        <>
          <button type="button" className="btn-secondary btn-sm" onClick={onCancel} disabled={busy}>
            Go back to the invoice
          </button>
          <button type="button" className="btn-primary btn-sm" onClick={() => onConfirm(choices)} disabled={busy}>
            Continue and create invoice
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
          {conflicts.customer && (
            <fieldset className="flex flex-col gap-2">
              <legend className="flex items-center gap-2 text-[13px] font-bold text-ink mb-2">
                <Users className="w-4 h-4 text-primary-accent" aria-hidden="true" />
                Customer “{conflicts.customer.name}”
              </legend>
              {conflicts.customer.candidates.map((c) => (
                <Option
                  key={c.id}
                  name="dup-customer"
                  checked={choices.customer === c.id}
                  onChange={() => setChoices((s) => ({ ...s, customer: c.id }))}
                  title={<>Use existing customer: {c.name}</>}
                  detail={[c.area, c.phone, c.gstin, c.email].filter(Boolean).join(' · ') + ` — ${c.reasons.join(', ')}`}
                />
              ))}
              <Option
                name="dup-customer"
                checked={choices.customer === 'new'}
                onChange={() => setChoices((s) => ({ ...s, customer: 'new' }))}
                title={<>Create a separate customer “{conflicts.customer.name}”</>}
                detail="A new customer record is saved with the details you entered."
              />
            </fieldset>
          )}

          {conflicts.products.map((p) => (
            <fieldset key={p.line} className="flex flex-col gap-2">
              <legend className="flex items-center gap-2 text-[13px] font-bold text-ink mb-2">
                <Box className="w-4 h-4 text-primary-accent" aria-hidden="true" />
                Product “{p.name}” (line {p.line + 1})
              </legend>
              {p.candidates.map((c) => (
                <Option
                  key={c.id}
                  name={`dup-product-${p.line}`}
                  checked={choices.products[p.line] === c.id}
                  onChange={() => setChoices((s) => ({ ...s, products: { ...s.products, [p.line]: c.id } }))}
                  title={<>Use existing product: {c.name}</>}
                  detail={`${c.sku} · ${formatCurrency(Number(c.selling_price))} per ${c.unit} — ${c.reasons.join(', ')}. Its saved price is used.`}
                />
              ))}
              <Option
                name={`dup-product-${p.line}`}
                checked={choices.products[p.line] === 'new'}
                onChange={() => setChoices((s) => ({ ...s, products: { ...s.products, [p.line]: 'new' } }))}
                title={<>Create a separate product “{p.name}”</>}
                detail={
                  p.candidates.some((c) => c.reasons.some((r) => r.includes('SKU')))
                    ? 'It gets a new product code, because the one you typed is taken.'
                    : 'A new product is added to your catalog with the details you entered.'
                }
              />
            </fieldset>
          ))}
      </div>
    </Modal>
  )
}
