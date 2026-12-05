import React from 'react'
import { NavLink } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { LayoutGrid, Plus, FileText, Users, Box, Settings, HelpCircle, Download, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { reportsApi, systemApi } from '@/services/api'

interface SidebarProps {
  invoicesCount?: number
  customersCount?: number
  productsCount?: number
  /** Called after a link is chosen (closes the mobile drawer) */
  onNavigate?: () => void
  /** Shows a close button (mobile drawer) */
  onClose?: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({ invoicesCount, customersCount, productsCount, onNavigate, onClose }) => {
  const { data: health, isError: healthError } = useQuery({
    queryKey: ['systemHealth'],
    queryFn: systemApi.health,
    staleTime: 60_000,
    refetchInterval: 120_000,
  })
  const dbOnline = !healthError && health?.database_connected !== false
  const dbLabel = healthError
    ? 'Server not responding'
    : health
      ? health.database_connected
        ? `${health.database} · connected`
        : 'Database not connected'
      : 'Checking…'

  const navItems: { label: string; path: string; icon: React.ElementType; badge?: number; badgeGreen?: boolean }[] = [
    { label: 'Dashboard', path: '/dashboard', icon: LayoutGrid },
    { label: 'Create Invoice', path: '/create-invoice', icon: Plus },
    { label: 'Invoices', path: '/invoices', icon: FileText, badge: invoicesCount, badgeGreen: true },
    { label: 'Customers', path: '/customers', icon: Users, badge: customersCount },
    { label: 'Products', path: '/products', icon: Box, badge: productsCount },
  ]

  return (
    <aside className="w-[232px] flex-shrink-0 flex flex-col justify-between p-5 bg-white border-r border-[#EEF0F4] select-none h-full overflow-hidden">
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Brand */}
        <div className="flex items-center justify-between pb-5 pt-1 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt=""
              className="w-8 h-8 rounded-lg object-contain shadow-sm border border-slate-100 flex-shrink-0"
            />
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-[14px] text-[#111827] tracking-tight leading-none">BB_EXCEL</span>
              <span className="text-[11px] text-[#6B7280] font-medium tracking-tight truncate max-w-[125px] mt-0.5">
                Sri Laxmi Gayatri
              </span>
            </div>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="icon-btn rounded-full" aria-label="Close menu">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Navigation */}
        <nav aria-label="Main" className="flex flex-col gap-1 mt-2 flex-1 overflow-y-auto pr-0.5">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group relative flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-[13px] font-medium transition-colors duration-150',
                    isActive
                      ? 'bg-[#EAF1FF] text-[#1E4DD8] font-semibold'
                      : 'text-[#374151] hover:bg-[#F5F7FA] hover:text-[#111827]'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-[-18px] top-1/2 -translate-y-1/2 w-[3px] h-[22px] bg-[#2F66F6] rounded-full"
                      />
                    )}
                    <span className="flex items-center gap-3">
                      <Icon
                        aria-hidden="true"
                        className={cn(
                          'w-[18px] h-[18px]',
                          isActive ? 'text-[#2F66F6]' : 'text-[#6B7280] group-hover:text-[#2F66F6]'
                        )}
                        strokeWidth={isActive ? 2 : 1.75}
                      />
                      {item.label}
                    </span>
                    {typeof item.badge === 'number' && (
                      <span
                        aria-label={`${item.badge} ${item.label.toLowerCase()}`}
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10.5px] font-bold tracking-tight font-mono',
                          item.badgeGreen
                            ? 'bg-[#E6F6EC] text-[#15803D] border border-[#16A34A]/20'
                            : 'bg-[#F3F4F6] text-[#4B5563]'
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* Bottom */}
      <div className="flex flex-col gap-3 pt-3 flex-shrink-0">
        <div className="flex flex-col gap-1 border-t border-[#EEF0F4] pt-3">
          <NavLink
            to="/settings"
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-[13px] transition-colors',
                isActive ? 'bg-[#EAF1FF] text-[#1E4DD8] font-semibold' : 'text-[#374151] hover:bg-[#F5F7FA]'
              )
            }
          >
            <Settings className="w-4 h-4 text-[#6B7280]" aria-hidden="true" />
            Settings
          </NavLink>
          <a
            href="mailto:support@srilaxmigayatritraders.com"
            className="flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-[13px] text-[#374151] hover:bg-[#F5F7FA] transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-[#6B7280]" aria-hidden="true" />
            Help &amp; Support
          </a>
        </div>

        {/* Database card (live status) */}
        <div
          className="rounded-[16px] p-3.5 text-white flex flex-col gap-1.5 shadow-md relative overflow-hidden"
          style={{ background: 'linear-gradient(135deg, #1B2559 0%, #2F66F6 100%)' }}
        >
          <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-white/10 blur-xl pointer-events-none" aria-hidden="true"></div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[13px] tracking-tight">Local database</span>
            <span
              aria-hidden="true"
              className={cn('w-2 h-2 rounded-full', dbOnline ? 'bg-[#22C55E]' : 'bg-[#F59E0B]')}
            ></span>
          </div>
          <p className="text-[11px] leading-snug text-[#DCE4FF]" role="status">
            {dbLabel}
          </p>
          <a
            href={reportsApi.exportInvoicesUrl}
            download
            className="mt-2 w-full py-1.5 bg-white hover:bg-slate-50 text-[#1E4DD8] font-semibold text-[11.5px] rounded-full transition-colors shadow-sm flex items-center justify-center gap-1.5"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            Export invoices (.xlsx)
          </a>
        </div>
      </div>
    </aside>
  )
}
