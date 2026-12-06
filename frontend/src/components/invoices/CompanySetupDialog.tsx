import React, { useId, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/States'
import { settingsApi } from '@/services/api'
import type { BusinessSettings } from '@/types'
import { getApiErrorMessage } from '@/lib/errors'
import { DEFAULT_STATE, INDIAN_STATES, gstinError, phoneError, stateFromGstin } from '@/lib/parties'

/** Mount while open (and again once `current` has loaded); it opens on mount. */
interface Props {
  current: BusinessSettings | undefined
  /** Close without saving (X, Escape, backdrop) */
  onClose: () => void
  /** The "Not now" button; defaults to onClose */
  onSkip?: () => void
  /** Called after the details are saved */
  onSaved: () => void
  /** Text of the save button, e.g. "Save and create invoice" */
  saveLabel?: string
  /** Text of the button that closes without saving */
  skipLabel?: string
}

type Form = {
  business_name: string
  gstin: string
  phone: string
  address: string
  city: string
  state: string
  bank_name: string
  account_number: string
  ifsc_code: string
  invoice_prefix: string
}

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/

/**
 * First-time company details, asked for on the Create Invoice screen before the first invoice
 * (administrators only). Saved permanently to Settings → Business; can be changed there later.
 */
export const CompanySetupDialog: React.FC<Props> = ({ current, onClose, onSkip, onSaved, saveLabel = 'Save company details', skipLabel = 'Not now' }) => {
  const id = useId()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<Form>(() => ({
    business_name: current?.business_name || '',
    gstin: current?.gstin || '',
    phone: current?.phone || '',
    address: current?.address || '',
    city: current?.city || '',
    state: current?.state || DEFAULT_STATE,
    bank_name: current?.bank_name || '',
    account_number: current?.account_number || '',
    ifsc_code: current?.ifsc_code || '',
    invoice_prefix: current?.invoice_prefix || 'INV',
  }))
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})

  const save = useMutation({
    mutationFn: () => {
      const state = INDIAN_STATES.find((s) => s.name === form.state) ?? INDIAN_STATES.find((s) => s.name === DEFAULT_STATE)!
      return settingsApi.update({
        business_name: form.business_name.trim(),
        gstin: form.gstin.replace(/\s+/g, '').toUpperCase() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        state: state.name,
        state_code: state.code,
        bank_name: form.bank_name.trim() || null,
        account_number: form.account_number.trim() || null,
        ifsc_code: form.ifsc_code.trim().toUpperCase() || null,
        invoice_prefix: form.invoice_prefix.trim().toUpperCase() || 'INV',
      })
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['businessSettings'], data)
      queryClient.invalidateQueries({ queryKey: ['setupStatus'] })
      toast.success('Company details saved. You can change them any time in Settings → Business.')
      onSaved()
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not save the company details.')),
  })

  const submit = () => {
    const e: Partial<Record<keyof Form, string>> = {}
    if (!form.business_name.trim()) e.business_name = 'Enter your business name. It is printed on every invoice.'
    if (gstinError(form.gstin)) e.gstin = gstinError(form.gstin)
    if (phoneError(form.phone)) e.phone = phoneError(form.phone)
    if (form.ifsc_code.trim() && !IFSC_RE.test(form.ifsc_code.trim().toUpperCase())) e.ifsc_code = 'IFSC must be 11 characters, like ABCD0123456.'
    if (!/^[A-Za-z0-9-]{1,16}$/.test(form.invoice_prefix.trim() || 'INV')) e.invoice_prefix = 'Use up to 16 letters, digits or dashes.'
    setErrors(e)
    if (Object.keys(e).length) {
      document.getElementById(`${id}-${Object.keys(e)[0]}`)?.focus()
      return
    }
    save.mutate()
  }

  const field = (key: keyof Form, label: React.ReactNode, props: React.InputHTMLAttributes<HTMLInputElement> = {}, span = '') => (
    <div className={span}>
      <label htmlFor={`${id}-${key}`} className="field-label">
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        value={form[key]}
        onChange={(e) => {
          setForm((f) => ({ ...f, [key]: e.target.value }))
          if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }))
        }}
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
  const optional = (text: string) => (
    <>
      {text} <span className="font-normal text-ink-muted">(optional)</span>
    </>
  )

  return (
    <Modal
      open
      onClose={onClose}
      busy={save.isPending}
      size="lg"
      title="Your company details"
      description="Printed on every invoice as the seller. Asked once; saved to Settings → Business."
      footer={
        <>
          <button type="button" className="btn-secondary btn-sm" onClick={onSkip ?? onClose} disabled={save.isPending}>
            {skipLabel}
          </button>
          <button type="button" className="btn-primary btn-sm" onClick={submit} disabled={save.isPending} aria-busy={save.isPending}>
            {save.isPending && <Spinner className="w-3.5 h-3.5 border-white border-t-transparent" label="Saving" />}
            {saveLabel}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {field('business_name', 'Business name *', { placeholder: 'e.g. Sri Laxmi Gayatri Traders', maxLength: 255 }, 'sm:col-span-2')}
        {field('gstin', optional('GSTIN'), {
          placeholder: 'e.g. 36ABCDE1234F1Z5',
          className: 'field-input uppercase placeholder:normal-case',
          onBlur: () => {
            const st = stateFromGstin(form.gstin)
            if (st) setForm((f) => ({ ...f, state: st }))
          },
        })}
        {field('phone', optional('Phone'), { type: 'tel', inputMode: 'tel', placeholder: 'e.g. 98480 22338' })}
        {field('address', optional('Address'), { placeholder: 'Shop number, street' }, 'sm:col-span-2')}
        {field('city', optional('City / town'))}
        <div>
          <label htmlFor={`${id}-state`} className="field-label">
            State
          </label>
          <select
            id={`${id}-state`}
            value={form.state}
            onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
            className="field-input"
          >
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.name}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
        {field('bank_name', optional('Bank name'))}
        {field('account_number', optional('Account number'), { inputMode: 'numeric' })}
        {field('ifsc_code', optional('IFSC'), { placeholder: 'e.g. ABCD0123456', className: 'field-input uppercase placeholder:normal-case', maxLength: 11 })}
        {field('invoice_prefix', 'Invoice number prefix', { maxLength: 16, className: 'field-input uppercase placeholder:normal-case' })}
      </div>
    </Modal>
  )
}
