import React from 'react'
import type { CustomFieldDef } from '@/lib/invoiceForm/layout'
import { cn } from '@/lib/utils'
import { WIDTH_SPAN, customFieldInputId } from './fieldLayout'

interface Props {
  fields: CustomFieldDef[]
  /** The value shown for a field (typed, loaded from the invoice, or its default) */
  valueOf: (f: CustomFieldDef) => string
  onChange: (key: string, value: string) => void
  errors: Record<string, string | undefined>
  /** Fields shown read-only (their saved value has a different type than the field now has) */
  readOnly?: Set<string>
  disabled?: boolean
}

/**
 * Inputs for user-defined invoice fields. Labels, placeholders and help text are user-typed and
 * shown as plain text only.
 */
export const CustomFieldInputs: React.FC<Props> = ({ fields, valueOf, onChange, errors, readOnly, disabled }) => {
  if (fields.length === 0) {
    return <p className="text-[12.5px] text-ink-muted">No fields in this block yet.</p>
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
      {fields.map((f) => {
        const id = customFieldInputId(f.key)
        const err = errors[f.key]
        const value = valueOf(f)
        const locked = disabled || readOnly?.has(f.key)
        const describedBy = [err ? `${id}-err` : '', f.help_text ? `${id}-help` : ''].filter(Boolean).join(' ') || undefined
        const common = {
          id,
          disabled: locked,
          'aria-invalid': err ? true : undefined,
          'aria-describedby': describedBy,
          'aria-required': f.required || undefined,
        }
        const label = (
          <>
            {f.label}
            {f.required ? (
              <span className="text-danger-ink" aria-hidden="true">
                {' '}
                *
              </span>
            ) : (
              <span className="font-normal text-ink-muted"> (optional)</span>
            )}
          </>
        )

        let control: React.ReactNode
        switch (f.type) {
          case 'textarea':
            control = (
              <textarea
                {...common}
                value={value}
                rows={3}
                maxLength={2000}
                placeholder={f.placeholder}
                onChange={(e) => onChange(f.key, e.target.value)}
                className="field-input h-auto py-2.5 resize-y min-h-[76px]"
              />
            )
            break
          case 'number':
            control = (
              <input
                {...common}
                type="text"
                inputMode="decimal"
                value={value}
                maxLength={30}
                placeholder={f.placeholder}
                onChange={(e) => onChange(f.key, e.target.value)}
                className="field-input"
              />
            )
            break
          case 'date':
            control = (
              <input {...common} type="date" value={value} onChange={(e) => onChange(f.key, e.target.value)} className="field-input" />
            )
            break
          case 'select':
            control = (
              <select {...common} value={value} onChange={(e) => onChange(f.key, e.target.value)} className="field-input">
                <option value="">{f.placeholder || 'Choose…'}</option>
                {value && !f.options.includes(value) && <option value={value}>{value}</option>}
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            )
            break
          case 'checkbox':
            control = (
              <label
                className={cn(
                  'flex items-center gap-2.5 h-10 px-3.5 rounded-[10px] border bg-surface-sunken text-[13px] text-ink cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary',
                  err ? 'border-danger bg-danger-soft' : 'border-line-strong',
                  locked && 'opacity-60 cursor-not-allowed'
                )}
              >
                <input
                  {...common}
                  type="checkbox"
                  checked={value === 'true'}
                  onChange={(e) => onChange(f.key, e.target.checked ? 'true' : '')}
                  className="w-4 h-4 accent-primary"
                />
                <span>{f.placeholder || 'Yes'}</span>
              </label>
            )
            break
          default:
            control = (
              <input
                {...common}
                type="text"
                value={value}
                maxLength={255}
                placeholder={f.placeholder}
                onChange={(e) => onChange(f.key, e.target.value)}
                className="field-input"
              />
            )
        }

        return (
          <div key={f.key} className={cn('col-span-1', WIDTH_SPAN[f.width])}>
            {f.type === 'checkbox' ? (
              <span className="field-label" id={`${id}-label`}>
                {label}
              </span>
            ) : (
              <label htmlFor={id} className="field-label">
                {label}
              </label>
            )}
            {control}
            {f.help_text && !err && (
              <p id={`${id}-help`} className="field-hint">
                {f.help_text}
              </p>
            )}
            {err && (
              <p id={`${id}-err`} className="field-error">
                {err}
              </p>
            )}
            {readOnly?.has(f.key) && <p className="field-hint">Saved with an earlier version of this field; shown read-only.</p>}
          </div>
        )
      })}
    </div>
  )
}
