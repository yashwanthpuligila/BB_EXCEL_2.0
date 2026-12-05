import React from 'react'
import { AlertTriangle, Inbox, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'

/** Spinner with a screen-reader label. */
export const Spinner: React.FC<{ className?: string; label?: string }> = ({ className, label = 'Loading' }) => (
  <span role="status" className="inline-flex items-center">
    <span
      aria-hidden="true"
      className={cn('w-5 h-5 border-2 border-[#2F66F6] border-t-transparent rounded-full animate-spin', className)}
    />
    <span className="sr-only">{label}</span>
  </span>
)

/** Centered loading block for a card or page region. */
export const LoadingState: React.FC<{ label?: string; className?: string }> = ({
  label = 'Loading…',
  className,
}) => (
  <div className={cn('py-14 flex flex-col items-center justify-center gap-3 text-center', className)}>
    <Spinner className="w-8 h-8 border-[3px]" label={label} />
    <p className="text-[13px] font-medium text-[#6B7280]" aria-hidden="true">
      {label}
    </p>
  </div>
)

/** Friendly empty state with an optional action. */
export const EmptyState: React.FC<{
  title: string
  description?: React.ReactNode
  icon?: React.ElementType
  action?: React.ReactNode
  className?: string
}> = ({ title, description, icon: Icon = Inbox, action, className }) => (
  <div className={cn('py-12 px-6 flex flex-col items-center justify-center text-center gap-2', className)}>
    <div className="w-12 h-12 rounded-full bg-[#F3F5F9] flex items-center justify-center mb-1">
      <Icon className="w-6 h-6 text-[#6B7280]" aria-hidden="true" />
    </div>
    <p className="text-[14px] font-semibold text-[#111827]">{title}</p>
    {description && <p className="text-[12.5px] text-[#6B7280] max-w-sm">{description}</p>}
    {action && <div className="mt-3">{action}</div>}
  </div>
)

/** Error state that explains what failed and offers a retry. */
export const ErrorState: React.FC<{
  title?: string
  error?: unknown
  onRetry?: () => void
  className?: string
}> = ({ title = "Couldn't load this data", error, onRetry, className }) => (
  <div
    role="alert"
    className={cn('py-12 px-6 flex flex-col items-center justify-center text-center gap-2', className)}
  >
    <div className="w-12 h-12 rounded-full bg-[#FFF1F3] flex items-center justify-center mb-1">
      <AlertTriangle className="w-6 h-6 text-[#BE123C]" aria-hidden="true" />
    </div>
    <p className="text-[14px] font-semibold text-[#111827]">{title}</p>
    <p className="text-[12.5px] text-[#6B7280] max-w-sm">{getApiErrorMessage(error)}</p>
    {onRetry && (
      <button type="button" onClick={onRetry} className="btn-secondary btn-sm mt-3">
        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
        Try again
      </button>
    )}
  </div>
)

/** Shimmering placeholder rows for tables while data loads. */
export const TableSkeleton: React.FC<{ rows?: number; columns: number }> = ({ rows = 6, columns }) => (
  <>
    {Array.from({ length: rows }).map((_, r) => (
      <tr key={r} aria-hidden="true">
        {Array.from({ length: columns }).map((__, c) => (
          <td key={c} className="py-3.5 px-4">
            <div
              className="h-3 rounded-full bg-[#EEF0F4] shimmer-effect"
              style={{ width: `${c === 0 ? 40 : 55 + ((r * 7 + c * 13) % 40)}%` }}
            />
          </td>
        ))}
      </tr>
    ))}
  </>
)

/** Consistent page title row with optional description and actions. */
export const PageHeader: React.FC<{
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  leading?: React.ReactNode
}> = ({ title, description, actions, leading }) => (
  <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
    <div className="flex items-start gap-3 min-w-0">
      {leading}
      <div className="min-w-0">
        <h1 className="text-[24px] sm:text-[26px] font-bold text-[#111827] tracking-tight leading-tight">{title}</h1>
        {description && <p className="text-[13px] text-[#6B7280] mt-1">{description}</p>}
      </div>
    </div>
    {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
  </div>
)
