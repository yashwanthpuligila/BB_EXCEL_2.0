import React from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Building2, Box, CheckCircle2, Circle, Users, FileText } from 'lucide-react'
import { settingsApi } from '@/services/api'
import { cn } from '@/lib/utils'

/**
 * Shown on the dashboard until the basics are in place: company details, a first customer
 * and a first product. A new installation starts with an empty database, so this is the
 * first thing a new user sees. It disappears once all three are done.
 *
 * Customers and products do not need a separate visit: the first invoice saves the customer
 * and products typed on it, which completes those two steps by itself.
 */
export const GettingStarted: React.FC = () => {
  const { data } = useQuery({ queryKey: ['setupStatus'], queryFn: settingsApi.getSetupStatus })
  if (!data || data.setup_complete) return null

  const steps = [
    {
      done: data.business_details_complete,
      label: 'Enter your company details',
      hint: 'Business name, GSTIN, address and bank details printed on every invoice.',
      to: '/settings',
      icon: Building2,
    },
    {
      done: data.customers > 0,
      label: 'Add your first customer',
      hint: 'Done automatically: type the shop name on your first invoice and it is saved. Or import a list in Settings → Excel.',
      to: '/create-invoice',
      icon: Users,
    },
    {
      done: data.products > 0,
      label: 'Add your first product',
      hint: 'Done automatically: products you type on an invoice are saved with their price, so the next invoice fills in by itself.',
      to: '/create-invoice',
      icon: Box,
    },
  ]

  return (
    <section aria-labelledby="getting-started-title" className="card p-6 flex flex-col gap-4">
      <div>
        <h2 id="getting-started-title" className="text-[15px] font-bold text-ink">
          Welcome to BB Excel — let's set up your business
        </h2>
        <p className="text-[12.5px] text-ink-muted mt-1">
          This is a new, empty installation. Enter your company details, then create your first invoice: the customer and
          products on it are saved for you.
        </p>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((s) => {
          const Icon = s.done ? CheckCircle2 : Circle
          return (
            <li key={s.label}>
              <Link
                to={s.to}
                className={cn(
                  'flex items-start gap-3 rounded-[14px] border border-line p-3 hover:bg-surface-sunken',
                  s.done && 'opacity-70'
                )}
              >
                <Icon className={cn('w-5 h-5 mt-0.5 shrink-0', s.done ? 'text-success' : 'text-ink-muted')} aria-hidden="true" />
                <span className="flex flex-col">
                  <span className={cn('text-[13px] font-semibold text-ink', s.done && 'line-through')}>
                    {s.label}
                    <span className="sr-only">{s.done ? ' (done)' : ' (to do)'}</span>
                  </span>
                  <span className="text-[12px] text-ink-muted">{s.hint}</span>
                </span>
                <s.icon className="w-4 h-4 ml-auto mt-1 text-ink-muted shrink-0" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ol>
      {data.invoices === 0 && (
        <Link to="/create-invoice" className="btn-primary w-fit">
          <FileText className="w-4 h-4" aria-hidden="true" />
          Create your first invoice
        </Link>
      )}
    </section>
  )
}
