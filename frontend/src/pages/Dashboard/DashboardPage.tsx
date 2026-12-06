import React, { useEffect, useId, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileText, Users, Box, Calendar, ChevronDown, Download, Package, RefreshCw, ExternalLink, SlidersHorizontal, Plus } from 'lucide-react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts'
import { dashboardApi, reportsApi } from '@/services/api'
import { cn, formatCurrency, formatDate } from '@/lib/utils'
import { Modal } from '@/components/ui/Modal'
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/States'
import { useThemeColors } from '@/hooks/useTheme'
import { GettingStarted } from '@/components/onboarding/GettingStarted'

/** Chart colours come from the theme tokens (SVG attributes need plain colour strings). */
const CHART_TOKENS = {
  primary: 'primary',
  muted: 'ink-muted',
  ink: 'ink',
  line: 'line',
  lineStrong: 'line-strong',
  surface: 'surface-raised',
}

type WidgetKey = 'areaBreakdown' | 'revenueByCustomer' | 'repeatRate' | 'bestSelling' | 'recentInvoices'
const DEFAULT_WIDGETS: Record<WidgetKey, boolean> = {
  areaBreakdown: true,
  revenueByCustomer: true,
  repeatRate: true,
  bestSelling: true,
  recentInvoices: true,
}
const WIDGET_LABELS: { key: WidgetKey; label: string }[] = [
  { key: 'areaBreakdown', label: 'Customers by area' },
  { key: 'revenueByCustomer', label: 'Revenue by customer' },
  { key: 'repeatRate', label: 'Repeat customer rate' },
  { key: 'bestSelling', label: 'Best selling products' },
  { key: 'recentInvoices', label: 'Recent invoices' },
]
const WIDGETS_STORAGE_KEY = 'bb_exl.dashboard.widgets'

const RANGES = [
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
  { label: 'Last 12 months', days: 365 },
]

function loadWidgets(): Record<WidgetKey, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(WIDGETS_STORAGE_KEY) || 'null')
    return saved && typeof saved === 'object' ? { ...DEFAULT_WIDGETS, ...saved } : DEFAULT_WIDGETS
  } catch {
    return DEFAULT_WIDGETS
  }
}

/** Half-circle gauge whose filled arc matches `percent` (0–100). */
const Gauge: React.FC<{ percent: number }> = ({ percent }) => {
  const p = Math.max(0, Math.min(100, percent)) / 100
  const cx = 72
  const cy = 75
  const r = 56
  const angle = Math.PI - p * Math.PI
  const x = cx + r * Math.cos(angle)
  const y = cy - r * Math.sin(angle)
  return (
    <svg className="w-36 h-20 overflow-visible" viewBox="0 0 144 80" aria-hidden="true">
      <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" className="stroke-surface-strong" strokeWidth="9" strokeLinecap="round" />
      {p > 0 && (
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`} fill="none" className="stroke-success" strokeWidth="9" strokeLinecap="round" />
      )}
    </svg>
  )
}

const StatCard: React.FC<{
  label: string
  value: React.ReactNode
  hint: React.ReactNode
  icon: React.ElementType
  tone: string
  badge?: React.ReactNode
}> = ({ label, value, hint, icon: Icon, tone, badge }) => (
  <div className="card p-5 flex flex-col justify-between gap-2 min-h-[112px]">
    <div className="flex items-center justify-between">
      <h2 className="text-[13px] font-semibold text-ink-body">{label}</h2>
      <span className={cn('w-7 h-7 rounded-[8px] flex items-center justify-center', tone)} aria-hidden="true">
        <Icon className="w-3.5 h-3.5" />
      </span>
    </div>
    <div className="flex items-end justify-between gap-2">
      <div>
        <div className="text-[24px] sm:text-[26px] font-bold text-ink tracking-tight leading-none font-mono">{value}</div>
        <div className="text-[11.5px] text-ink-muted mt-1.5">{hint}</div>
      </div>
      {badge}
    </div>
  </div>
)

const WidgetCard: React.FC<{ title: string; className?: string; action?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  className,
  action,
  children,
}) => (
  <section className={cn('card p-5 sm:p-6', className)} aria-label={title}>
    <div className="flex items-center justify-between mb-4 gap-3">
      <h2 className="text-[15px] font-bold text-ink">{title}</h2>
      {action}
    </div>
    {children}
  </section>
)

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate()
  const rangeId = useId()
  const chart = useThemeColors(CHART_TOKENS)
  const [daysFilter, setDaysFilter] = useState(30)
  const [detailsModalOpen, setDetailsModalOpen] = useState(false)
  const [widgetModalOpen, setWidgetModalOpen] = useState(false)
  const [widgets, setWidgets] = useState(loadWidgets)
  const [draftWidgets, setDraftWidgets] = useState(widgets)

  useEffect(() => {
    try {
      localStorage.setItem(WIDGETS_STORAGE_KEY, JSON.stringify(widgets))
    } catch {
      // storage unavailable: preferences just won't persist
    }
  }, [widgets])

  const { data: summary, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['dashboardSummary', daysFilter],
    queryFn: () => dashboardApi.getSummary(daysFilter),
    placeholderData: keepPreviousData,
  })

  const rangeLabel = RANGES.find((r) => r.days === daysFilter)?.label.toLowerCase() || `last ${daysFilter} days`
  const salesPoints = summary?.daily_sales_points || []
  const hasSales = salesPoints.some((p) => Number(p.revenue) > 0)
  const topDays = [...salesPoints]
    .filter((p) => Number(p.revenue) > 0)
    .sort((a, b) => Number(b.revenue) - Number(a.revenue))
    .slice(0, 3)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        description="Sales, customers and products at a glance."
        actions={
          <>
            <div className="relative">
              <label htmlFor={rangeId} className="sr-only">
                Time period
              </label>
              <Calendar className="w-3.5 h-3.5 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <select
                id={rangeId}
                value={daysFilter}
                onChange={(e) => setDaysFilter(Number(e.target.value))}
                className="h-10 pl-9 pr-9 bg-surface border border-line-strong hover:border-line-hover rounded-full text-[12.5px] font-medium text-ink outline-none cursor-pointer appearance-none"
              >
                {RANGES.map((r) => (
                  <option key={r.days} value={r.days}>
                    {r.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            </div>
            <button
              type="button"
              onClick={() => {
                setDraftWidgets(widgets)
                setWidgetModalOpen(true)
              }}
              className="btn-secondary"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Customize
            </button>
            <button type="button" onClick={() => refetch()} disabled={isFetching} className="icon-btn w-10 h-10 rounded-full" aria-label="Refresh dashboard">
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin text-primary-accent')} aria-hidden="true" />
            </button>
            <a href={reportsApi.exportInvoicesUrl} download className="btn-primary">
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export (.xlsx)
            </a>
          </>
        }
      />

      <GettingStarted />

      {isLoading ? (
        <div className="card">
          <LoadingState label="Loading dashboard…" />
        </div>
      ) : isError || !summary ? (
        <div className="card">
          <ErrorState title="Couldn't load the dashboard" error={error} onRetry={() => refetch()} />
        </div>
      ) : (
        <div className={cn('flex flex-col gap-6 transition-opacity', isFetching && 'opacity-70')} aria-busy={isFetching}>
          {/* Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <StatCard
              label="Revenue"
              value={formatCurrency(summary.total_revenue)}
              hint={`${rangeLabel}, saved invoices`}
              icon={FileText}
              tone="bg-primary-soft text-primary-accent"
              badge={
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-success-soft text-success-ink border border-success/15 font-mono whitespace-nowrap">
                  {summary.recent_invoices_count} invoices
                </span>
              }
            />
            <StatCard label="Invoices" value={summary.total_invoices_count} hint="all saved invoices" icon={FileText} tone="bg-accent-soft text-accent-ink" />
            <StatCard label="Customers" value={summary.total_customers_count} hint="active shop accounts" icon={Users} tone="bg-success-soft text-success-ink" />
            <StatCard label="Products" value={summary.total_products_count} hint="active catalog items" icon={Box} tone="bg-warning-soft text-warning-ink" />
          </div>

          {/* Revenue + side widgets */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <WidgetCard title="Revenue" className="lg:col-span-8">
              {hasSales ? (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-4 flex flex-col gap-2">
                    <div className="text-[32px] font-bold text-ink tracking-tight font-mono leading-none">{formatCurrency(summary.total_revenue)}</div>
                    <span className="w-fit inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-success-soft text-success-ink border border-success/15">
                      {summary.revenue_days_count} days with sales
                    </span>
                    {topDays.length > 0 && (
                      <dl className="text-[12px] text-ink-secondary mt-1 font-mono">
                        <div className="text-[11px] font-sans font-semibold text-ink-muted mb-1">Best days</div>
                        {topDays.map((d) => (
                          <div key={d.full_date} className="flex items-center justify-between py-0.5 border-b border-dashed border-line last:border-0">
                            <dt>{d.date}</dt>
                            <dd className="font-semibold text-ink">{formatCurrency(d.revenue)}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                  <div className="md:col-span-8 h-[180px] w-full" role="img" aria-label={`Daily revenue chart for the ${rangeLabel}`}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={salesPoints} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                        <defs>
                          <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chart.primary} stopOpacity={0.28} />
                            <stop offset="100%" stopColor={chart.primary} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: chart.muted }} axisLine={{ stroke: chart.line }} tickLine={false} minTickGap={16} />
                        <YAxis
                          tick={{ fontSize: 10, fill: chart.muted }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(val) => (val >= 1000 ? `${Math.round(val / 1000)}K` : `${val}`)}
                        />
                        <Tooltip
                          formatter={(val: any) => [formatCurrency(Number(val)), 'Revenue']}
                          cursor={{ stroke: chart.lineStrong }}
                          contentStyle={{
                            borderRadius: 10,
                            border: `1px solid ${chart.lineStrong}`,
                            background: chart.surface,
                            color: chart.ink,
                            boxShadow: 'var(--shadow-popover)',
                            fontSize: 12,
                          }}
                          labelStyle={{ color: chart.muted }}
                          itemStyle={{ color: chart.ink }}
                        />
                        <Area type="monotone" dataKey="revenue" stroke={chart.primary} strokeWidth={2} fill="url(#revenueGradient)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={FileText}
                  title={`No sales in the ${rangeLabel}`}
                  description="Invoices you create will show up here."
                  action={
                    <button type="button" onClick={() => navigate('/create-invoice')} className="btn-primary btn-sm">
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      New invoice
                    </button>
                  }
                  className="py-8"
                />
              )}

              {widgets.areaBreakdown && (
                <div className="mt-6 bg-surface-sunken border border-line rounded-[16px] p-4">
                  <h3 className="text-[12.5px] font-bold text-ink mb-3">Customers by area</h3>
                  {summary.area_breakdown?.length ? (
                    <ul className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                      {summary.area_breakdown.map((item) => (
                        <li key={item.area} className="flex flex-col gap-1.5">
                          <span className="flex items-center gap-2">
                            <span className="w-3.5 h-3.5 rounded-[4px]" style={{ backgroundColor: item.color }} aria-hidden="true"></span>
                            <span className="text-[20px] font-bold text-ink">{item.count}</span>
                          </span>
                          <span className="text-[11.5px] text-ink-secondary truncate">{item.area}</span>
                          <span className="w-full h-1.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true"></span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[12.5px] text-ink-muted">No customers yet.</p>
                  )}
                </div>
              )}
            </WidgetCard>

            {(widgets.revenueByCustomer || widgets.repeatRate) && (
              <div className="lg:col-span-4 flex flex-col gap-5">
                {widgets.revenueByCustomer && (
                  <WidgetCard title="Revenue by customer">
                    {summary.customer_revenue?.length ? (
                      <ul className="flex items-end justify-between h-[130px] px-1 pt-2 gap-1">
                        {summary.customer_revenue.map((c, i) => (
                          <li key={c.name} className="flex flex-col items-center gap-1.5 flex-1 min-w-0" title={`${c.name}: ${c.formatted_amount}`}>
                            <span className={cn('text-[10.5px] font-semibold font-mono h-4 whitespace-nowrap', i === 0 ? 'text-ink' : 'sr-only')}>
                              {c.formatted_amount}
                            </span>
                            <span className="w-9 bg-surface-muted rounded-[12px] h-[70px] flex items-end overflow-hidden p-0.5" aria-hidden="true">
                              <span
                                className={cn('w-full rounded-[10px] transition-all duration-500', i === 0 ? 'bg-primary' : 'bg-primary-muted')}
                                style={{ height: `${Math.max(c.bar_height_percentage, 8)}%` }}
                              ></span>
                            </span>
                            <span className={cn('text-[10.5px] truncate max-w-full', i === 0 ? 'text-primary-ink font-semibold' : 'text-ink-secondary')}>{c.name}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[12.5px] text-ink-muted">No customer sales in this period.</p>
                    )}
                  </WidgetCard>
                )}

                {widgets.repeatRate && (
                  <WidgetCard title="Repeat customer rate">
                    <div className="flex flex-col items-center justify-center">
                      <div className="relative w-36 h-20 flex items-end justify-center">
                        <Gauge percent={Number(summary.repeat_customer_rate) || 0} />
                        <span className="absolute top-7 text-[28px] font-bold text-ink leading-none font-mono">{summary.repeat_customer_rate}%</span>
                      </div>
                      <p className="text-[12px] text-ink-secondary mt-2 text-center">
                        {summary.repeat_customer_count} of {summary.repeat_customer_total} customers ordered more than once
                      </p>
                      <button type="button" onClick={() => setDetailsModalOpen(true)} className="btn-secondary btn-sm mt-3">
                        Details
                      </button>
                    </div>
                  </WidgetCard>
                )}
              </div>
            )}
          </div>

          {/* Bottom row */}
          {(widgets.bestSelling || widgets.recentInvoices) && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {widgets.bestSelling && (
                <WidgetCard title="Best selling products" className={widgets.recentInvoices ? 'lg:col-span-8' : 'lg:col-span-12'}>
                  {summary.best_selling_products?.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left min-w-[480px]">
                        <caption className="sr-only">Best selling products</caption>
                        <thead>
                          <tr className="table-head">
                            <th scope="col" className="py-2.5 px-3">Product</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Sold</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Revenue</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Avg price</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line text-[13px]">
                          {summary.best_selling_products.map((item) => (
                            <tr key={item.product_name} className="table-row-hover">
                              <td className="py-3 px-3">
                                <span className="flex items-center gap-3">
                                  <span className="w-7 h-7 rounded-[8px] bg-surface-hover flex items-center justify-center text-ink-muted flex-shrink-0" aria-hidden="true">
                                    <Package className="w-4 h-4" />
                                  </span>
                                  <span className="font-semibold text-ink">{item.product_name}</span>
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right text-[12.5px] text-ink-secondary font-mono">{Number(item.sold_quantity).toFixed(0)}</td>
                              <td className="py-3 px-3 text-right text-[12.5px] font-semibold text-success-ink font-mono">{formatCurrency(item.revenue)}</td>
                              <td className="py-3 px-3 text-right text-[12.5px] text-ink-secondary font-mono">{formatCurrency(item.avg_price)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyState icon={Package} title="No products sold yet" className="py-8" />
                  )}
                </WidgetCard>
              )}

              {widgets.recentInvoices && (
                <WidgetCard
                  title="Recent invoices"
                  className={widgets.bestSelling ? 'lg:col-span-4' : 'lg:col-span-12'}
                  action={
                    <Link to="/invoices" className="text-[12.5px] font-semibold text-primary-ink hover:underline rounded">
                      View all →
                    </Link>
                  }
                >
                  {summary.recent_invoices?.length ? (
                    <ul className="flex flex-col divide-y divide-line">
                      {summary.recent_invoices.map((inv) => (
                        <li key={inv.id}>
                          <Link
                            to={`/invoices?search=${encodeURIComponent(inv.invoice_number)}`}
                            className="py-3 px-1 flex items-center justify-between gap-3 rounded-lg hover:bg-surface-sunken transition-colors"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[12px] text-ink flex-shrink-0"
                                style={{ backgroundColor: inv.color_bg }}
                                aria-hidden="true"
                              >
                                {inv.initial}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-[13px] font-semibold text-ink truncate">{inv.customer_name}</span>
                                <span className="block text-[11px] text-ink-muted font-mono truncate">
                                  {inv.invoice_number}
                                  {inv.date ? ` · ${formatDate(inv.date)}` : ''}
                                </span>
                              </span>
                            </span>
                            <span className="text-[13px] font-bold text-ink font-mono whitespace-nowrap">{formatCurrency(inv.amount)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState icon={FileText} title="No invoices yet" className="py-8" />
                  )}
                </WidgetCard>
              )}
            </div>
          )}
        </div>
      )}

      {/* Repeat customer details */}
      <Modal
        open={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        title="Repeat customers"
        description="Customers who placed more than one invoice."
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setDetailsModalOpen(false)
                navigate('/customers')
              }}
              className="btn-secondary btn-sm"
            >
              View customers
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => setDetailsModalOpen(false)} className="btn-primary btn-sm">
              Done
            </button>
          </>
        }
      >
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 bg-surface-sunken border border-line rounded-[14px]">
            <dt className="text-[11.5px] text-ink-secondary">Repeat rate</dt>
            <dd className="text-[26px] font-bold text-success-ink mt-0.5 font-mono">{summary?.repeat_customer_rate ?? 0}%</dd>
            <dd className="text-[11.5px] text-ink-muted">{summary?.repeat_customer_count ?? 0} customers ordered again</dd>
          </div>
          <div className="p-3.5 bg-surface-sunken border border-line rounded-[14px]">
            <dt className="text-[11.5px] text-ink-secondary">Customers with orders</dt>
            <dd className="text-[26px] font-bold text-ink mt-0.5 font-mono">{summary?.repeat_customer_total ?? 0}</dd>
            <dd className="text-[11.5px] text-ink-muted">active shop accounts</dd>
          </div>
        </dl>
      </Modal>

      {/* Customize widgets */}
      <Modal
        open={widgetModalOpen}
        onClose={() => setWidgetModalOpen(false)}
        size="sm"
        title="Customize dashboard"
        description="Choose which sections to show. Saved on this computer."
        footer={
          <>
            <button type="button" onClick={() => setDraftWidgets(DEFAULT_WIDGETS)} className="btn-secondary btn-sm mr-auto">
              Show all
            </button>
            <button type="button" onClick={() => setWidgetModalOpen(false)} className="btn-secondary btn-sm">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setWidgets(draftWidgets)
                setWidgetModalOpen(false)
              }}
              className="btn-primary btn-sm"
            >
              Save
            </button>
          </>
        }
      >
        <fieldset className="flex flex-col gap-2.5">
          <legend className="sr-only">Visible sections</legend>
          {WIDGET_LABELS.map((w) => (
            <label key={w.key} className="flex items-center justify-between p-3 rounded-[12px] border border-line-strong hover:bg-surface-sunken cursor-pointer">
              <span className="text-[13px] font-medium text-ink">{w.label}</span>
              <input
                type="checkbox"
                checked={draftWidgets[w.key]}
                onChange={(e) => setDraftWidgets({ ...draftWidgets, [w.key]: e.target.checked })}
                className="w-4 h-4 rounded border-line-hover accent-primary"
              />
            </label>
          ))}
        </fieldset>
      </Modal>
    </div>
  )
}
