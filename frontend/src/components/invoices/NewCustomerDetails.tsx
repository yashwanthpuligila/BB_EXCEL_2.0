import React, { useId } from 'react'
import { UserPlus, Users } from 'lucide-react'
import type { DuplicateCustomerCandidate } from '@/types'
import { INDIAN_STATES, stateFromGstin, type CustomerDetailsDraft } from '@/lib/parties'
import { cn } from '@/lib/utils'

interface Props {
  shopName: string
  value: CustomerDetailsDraft
  onChange: (next: CustomerDetailsDraft) => void
  errors: Partial<Record<keyof CustomerDetailsDraft, string>>
  /** Existing customers that look like this one */
  candidates: DuplicateCustomerCandidate[]
  onUseExisting: (c: DuplicateCustomerCandidate) => void
  /** The user chose to keep this as a separate customer despite the matches */
  keepSeparate: boolean
  onKeepSeparate: (v: boolean) => void
  disabled?: boolean
}

/**
 * Details of a customer that is not in the database yet. Nothing is saved while typing: the
 * customer is created together with the invoice when it is saved.
 */
export const NewCustomerDetails: React.FC<Props> = ({
  shopName,
  value,
  onChange,
  errors,
  candidates,
  onUseExisting,
  keepSeparate,
  onKeepSeparate,
  disabled,
}) => {
  const id = useId()
  const set = (patch: Partial<CustomerDetailsDraft>) => onChange({ ...value, ...patch })
  const input = (
    key: keyof CustomerDetailsDraft,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {}
  ) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="field-label">
        {label} <span className="font-normal text-ink-muted">(optional)</span>
      </label>
      <input
        id={`${id}-${key}`}
        value={value[key]}
        disabled={disabled}
        onChange={(e) => set({ [key]: e.target.value } as Partial<CustomerDetailsDraft>)}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${id}-${key}-err` : undefined}
        className="field-input"
        {...props}
      />
      {errors[key] && (
        <p id={`${id}-${key}-err`} className="field-error">
          {errors[key]}
        </p>
      )}
    </div>
  )

  return (
    <div className="mt-4 rounded-[14px] border border-primary/30 bg-primary-soft/40 p-4 flex flex-col gap-3.5">
      <p className="flex items-start gap-2 text-[12.5px] text-ink">
        <UserPlus className="w-4 h-4 mt-0.5 flex-shrink-0 text-primary-accent" aria-hidden="true" />
        <span>
          <strong className="font-semibold">New customer.</strong> “{shopName.trim()}” will be saved to your customers when you
          create this invoice. Add any details you have now.
        </span>
      </p>

      {candidates.length > 0 && (
        <div role="status" className="rounded-[12px] border border-warning-line bg-warning-soft p-3 text-warning-ink text-[12.5px] flex flex-col gap-2">
          <p className="flex items-center gap-2 font-semibold">
            <Users className="w-4 h-4" aria-hidden="true" />
            This may be a customer you already have:
          </p>
          <ul className="flex flex-col gap-1.5">
            {candidates.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0">
                  <strong className="font-semibold">{c.name}</strong>
                  <span className="text-[11.5px]">
                    {' '}
                    · {c.area}
                    {c.phone ? ` · ${c.phone}` : ''} · {c.reasons.join(', ')}
                  </span>
                </span>
                <button type="button" className="btn-secondary btn-sm" disabled={disabled} onClick={() => onUseExisting(c)}>
                  Use this customer
                </button>
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 text-[12px] cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4 accent-primary"
              checked={keepSeparate}
              disabled={disabled}
              onChange={(e) => onKeepSeparate(e.target.checked)}
            />
            No, this is a different customer: create a separate one
          </label>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {input('phone', 'Phone', { type: 'tel', inputMode: 'tel', placeholder: 'e.g. 98480 22338', autoComplete: 'off' })}
        {input('email', 'Email', { type: 'email', placeholder: 'name@example.com', autoComplete: 'off' })}
        {input('gstin', 'GSTIN', {
          placeholder: 'e.g. 36ABCDE1234F1Z5',
          maxLength: 20,
          className: 'field-input uppercase placeholder:normal-case',
          onBlur: () => {
            const st = stateFromGstin(value.gstin)
            if (st && st !== value.state) set({ state: st })
          },
        })}
        <div>
          <label htmlFor={`${id}-state`} className="field-label">
            State
          </label>
          <select
            id={`${id}-state`}
            value={value.state}
            disabled={disabled}
            onChange={(e) => set({ state: e.target.value })}
            className="field-input"
          >
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.name}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-address`} className="field-label">
            Address <span className="font-normal text-ink-muted">(optional)</span>
          </label>
          <textarea
            id={`${id}-address`}
            value={value.address}
            disabled={disabled}
            rows={2}
            maxLength={500}
            onChange={(e) => set({ address: e.target.value })}
            placeholder="Shop number, street, town"
            className={cn('field-input h-auto py-2 resize-y min-h-[60px]')}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-notes`} className="field-label">
            Customer notes <span className="font-normal text-ink-muted">(optional, not printed)</span>
          </label>
          <input
            id={`${id}-notes`}
            value={value.notes}
            disabled={disabled}
            maxLength={1000}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="e.g. Pays on Fridays"
            className="field-input"
          />
        </div>
      </div>
    </div>
  )
}
