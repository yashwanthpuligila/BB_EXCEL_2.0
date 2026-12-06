import React, { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, History, Plus, Repeat, RotateCcw } from 'lucide-react'
import { customersApi } from '@/services/api'
import type { ProductSuggestion } from '@/types'
import { cn, formatCurrency } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { Spinner } from '@/components/ui/States'

interface CustomerSuggestionsProps {
  /** Selected existing customer; empty when none is selected */
  customerId: string
  /** A shop name was typed that doesn't match an existing customer */
  isNewCustomer: boolean
  /** Catalog products already on the invoice (shown as "Added") */
  addedProductIds: Set<string>
  disabled?: boolean
  onAdd: (suggestion: ProductSuggestion) => void
  /** Custom block title / description from the invoice form layout */
  title?: string
  description?: string
}

const qtyText = (value: number | string, unit: string) => `${Number(value).toLocaleString('en-IN')} ${unit}`.trim()

/**
 * "Suggested for this customer": products the selected customer buys often, ranked by the
 * backend from their own invoice history. Clicking a card adds that product with the
 * suggested quantity; nothing is added or saved without a click.
 */
export const CustomerSuggestions: React.FC<CustomerSuggestionsProps> = ({
  customerId,
  isNewCustomer,
  addedProductIds,
  disabled,
  onAdd,
  title = 'Suggested for this customer',
  description,
}) => {
  const headingId = useId()
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['customerSuggestions', customerId],
    queryFn: () => customersApi.suggestions(customerId),
    enabled: Boolean(customerId),
    staleTime: 60_000,
  })

  const suggestions = data?.suggestions ?? []

  let body: React.ReactNode
  if (!customerId) {
    body = (
      <p className="text-[12.5px] text-ink-muted">
        {isNewCustomer
          ? 'New customer: suggestions appear once they have an invoice.'
          : 'Choose an existing customer to see the products they buy most often.'}
      </p>
    )
  } else if (isLoading) {
    body = (
      <div className="flex items-center gap-2.5 py-2 text-[12.5px] text-ink-muted">
        <Spinner className="w-4 h-4" label="Loading suggestions" />
        <span aria-hidden="true">Looking at this customer’s past invoices…</span>
      </div>
    )
  } else if (isError) {
    body = (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-[12.5px] text-danger-ink">
        <span>{getApiErrorMessage(error, 'Suggestions could not be loaded.')}</span>
        <button type="button" onClick={() => refetch()} className="btn-secondary btn-sm">
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          Try again
        </button>
      </div>
    )
  } else if (suggestions.length === 0) {
    body = (
      <div className="flex items-start gap-3 rounded-[12px] border border-dashed border-line-strong bg-surface-sunken p-4">
        <History className="w-5 h-5 text-ink-muted flex-shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="text-[13px] font-semibold text-ink">No purchase history yet</p>
          <p className="text-[12px] text-ink-muted mt-0.5">
            Products this customer buys will be suggested here after their first saved invoice.
          </p>
        </div>
      </div>
    )
  } else {
    body = (
      <ul className={cn('grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 transition-opacity', isFetching && 'opacity-70')}>
        {suggestions.map((s) => {
          const added = addedProductIds.has(s.product_id)
          const qty = qtyText(s.suggested_quantity, s.unit)
          return (
            <li key={s.product_id}>
              <button
                type="button"
                disabled={disabled || added}
                onClick={() => onAdd(s)}
                aria-label={
                  added
                    ? `${s.product_name} is already on this invoice`
                    : `Add ${qty} of ${s.product_name} at ${formatCurrency(s.unit_price)} each. ${s.reasons.join('. ')}.`
                }
                className={cn(
                  'group w-full h-full text-left rounded-[14px] border p-3.5 flex flex-col gap-2 transition-colors',
                  added
                    ? 'border-success-line bg-success-soft cursor-default'
                    : 'border-line-strong bg-surface hover:border-primary/50 hover:bg-primary-soft disabled:opacity-60 disabled:hover:bg-surface disabled:hover:border-line-strong'
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-ink truncate">{s.product_name}</span>
                    <span className="block text-[11px] text-ink-muted truncate">
                      {[s.sku, s.category].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="text-[12px] font-bold font-mono text-primary-ink whitespace-nowrap">{formatCurrency(s.unit_price)}</span>
                </span>

                <span className="flex flex-wrap gap-1.5" aria-hidden="true">
                  {s.reasons.map((r) => (
                    <span key={r} className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-surface-strong text-ink-secondary">
                      {r}
                    </span>
                  ))}
                </span>

                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-auto inline-flex items-center gap-1.5 text-[12px] font-semibold',
                    added ? 'text-success-ink' : 'text-primary-accent'
                  )}
                >
                  {added ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  {added ? 'On this invoice' : `Add ${qty}`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <section aria-labelledby={headingId} className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h2 id={headingId} className="text-[15px] font-bold text-ink flex items-center gap-2">
          <Repeat className="w-4 h-4 text-primary-accent" aria-hidden="true" />
          {title}
        </h2>
        {customerId && suggestions.length > 0 && (
          <span className="text-[11.5px] text-ink-muted">
            Frequently purchased · from {data?.invoices_considered} past invoice{data?.invoices_considered === 1 ? '' : 's'}
          </span>
        )}
      </div>
      {description && <p className="text-[12px] text-ink-muted -mt-1.5 mb-3">{description}</p>}
      {body}
    </section>
  )
}
