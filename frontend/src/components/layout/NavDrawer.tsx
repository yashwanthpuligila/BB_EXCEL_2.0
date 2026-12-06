import React, { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { NavLink } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { LayoutGrid, Plus, FileText, Users, Box, Settings, HelpCircle, Download, LogOut, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { dashboardApi, reportsApi, systemApi } from '@/services/api'
import { useAuth } from '@/hooks/useAuth'
import { ThemeSwitcher } from './ThemeSwitcher'

interface NavDrawerProps {
  open: boolean
  /** Closes the drawer; focus then returns to the menu button that opened it. */
  onClose: () => void
  id: string
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Main navigation, shown as a slide-over drawer on every screen size.
 * A modal dialog: Tab stays inside, Escape / backdrop / close button / choosing an item close it.
 */
export const NavDrawer: React.FC<NavDrawerProps> = ({ open, onClose, id }) => {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  const { logout } = useAuth()

  const { data: summary } = useQuery({
    queryKey: ['dashboardSummary'],
    queryFn: () => dashboardApi.getSummary(),
    staleTime: 30_000,
    enabled: open,
  })
  const { data: health, isError: healthError } = useQuery({
    queryKey: ['systemHealth'],
    queryFn: systemApi.health,
    staleTime: 60_000,
    enabled: open,
  })
  const dbOnline = !healthError && health?.database_connected !== false
  const dbLabel = healthError
    ? 'Server not responding'
    : health
      ? health.database_connected
        ? `${health.database} · connected`
        : 'Database not connected'
      : 'Checking…'

  // Focus the current page's link on open, keep Tab inside, close on Escape
  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    const current = panel?.querySelector<HTMLElement>('a[aria-current="page"]')
    ;(current || panel?.querySelector<HTMLElement>(FOCUSABLE) || panel)?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key === 'Tab' && panel) {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!open) return null

  const navItems: { label: string; path: string; icon: React.ElementType; count?: number }[] = [
    { label: 'Dashboard', path: '/dashboard', icon: LayoutGrid },
    { label: 'Customers', path: '/customers', icon: Users, count: summary?.total_customers_count },
    { label: 'Products', path: '/products', icon: Box, count: summary?.total_products_count },
    { label: 'Invoices', path: '/invoices', icon: FileText, count: summary?.total_invoices_count },
    { label: 'Create Invoice', path: '/create-invoice', icon: Plus },
    { label: 'Settings', path: '/settings', icon: Settings },
  ]

  return createPortal(
    <div className="fixed inset-0 z-[70] flex no-print">
      <div className="absolute inset-0 bg-overlay/50 backdrop-blur-[2px] animate-fade-in" onMouseDown={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative h-full w-[300px] max-w-[86vw] flex flex-col bg-surface border-r border-line shadow-drawer outline-none animate-slide-right"
      >
        {/* Brand + close */}
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 border-b border-line flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/logo.png" alt="" className="w-9 h-9 rounded-lg object-contain bg-white border border-line flex-shrink-0" />
            <div className="min-w-0">
              <h2 id={titleId} className="font-bold text-[14px] text-ink tracking-tight leading-none">
                BB_EXCEL
              </h2>
              <p className="text-[11.5px] text-ink-muted font-medium truncate mt-1">Sri Laxmi Gayatri Traders</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="icon-btn rounded-full flex-shrink-0" aria-label="Close navigation menu">
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-4 flex flex-col gap-5">
          <nav aria-label="Main">
            <ul className="flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      onClick={onClose}
                      className={({ isActive }) =>
                        cn(
                          'group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[12px] text-[13.5px] font-medium transition-colors duration-150',
                          isActive
                            ? 'bg-primary-soft text-primary-ink font-semibold'
                            : 'text-ink-body hover:bg-surface-hover hover:text-ink'
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex items-center gap-3">
                            <Icon
                              aria-hidden="true"
                              className={cn('w-[18px] h-[18px]', isActive ? 'text-primary-accent' : 'text-ink-muted group-hover:text-primary-accent')}
                              strokeWidth={isActive ? 2 : 1.75}
                            />
                            {item.label}
                          </span>
                          {typeof item.count === 'number' && (
                            <span
                              aria-label={`${item.count} ${item.label.toLowerCase()}`}
                              className="px-2 py-0.5 rounded-full text-[10.5px] font-bold font-mono bg-surface-strong text-ink-secondary"
                            >
                              {item.count}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </nav>

          <section aria-labelledby={`${titleId}-appearance`} className="px-2">
            <h3 id={`${titleId}-appearance`} className="text-[11px] font-bold uppercase tracking-wide text-ink-muted mb-2">
              Appearance
            </h3>
            <ThemeSwitcher />
          </section>

          <section className="mx-2 rounded-[14px] border border-line bg-surface-muted p-3.5 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('w-2 h-2 rounded-full', dbOnline ? 'bg-success' : 'bg-warning')} />
              <span className="font-semibold text-[12.5px] text-ink">Local database</span>
            </div>
            <p className="text-[11.5px] text-ink-muted" role="status">
              {dbLabel}
            </p>
            <a href={reportsApi.exportInvoicesUrl} download className="btn-secondary btn-sm w-full mt-1">
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export invoices (.xlsx)
            </a>
            {health?.version && (
              <p className="text-[11px] text-ink-muted text-center" data-testid="app-version">
                BB_EXCEL version {health.version}
              </p>
            )}
          </section>
        </div>

        <div className="border-t border-line px-3 py-3 flex flex-col gap-1 flex-shrink-0">
          <a
            href="mailto:support@srilaxmigayatritraders.com"
            className="flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-[13px] text-ink-body hover:bg-surface-hover transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-ink-muted" aria-hidden="true" />
            Help &amp; Support
          </a>
          <button
            type="button"
            onClick={() => {
              onClose()
              logout()
            }}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-[13px] font-medium text-danger-ink hover:bg-danger-soft transition-colors text-left"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Logout
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
