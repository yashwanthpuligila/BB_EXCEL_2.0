import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutGrid,
  Plus,
  FileText,
  Users,
  Box,
  Database,
  Settings,
  HelpCircle,
  Download
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface SidebarProps {
  invoicesCount?: number
  customersCount?: number
  productsCount?: number
  dbCount?: number
}

export const Sidebar: React.FC<SidebarProps> = ({
  invoicesCount = 7,
  customersCount = 6,
  productsCount = 34,
  dbCount = 7,
}) => {
  const location = useLocation()

  const navItems = [
    {
      label: 'Dashboard',
      path: '/dashboard',
      icon: LayoutGrid,
    },
    {
      label: 'Create Invoice',
      path: '/create-invoice',
      icon: Plus,
    },
    {
      label: 'Invoices',
      path: '/invoices',
      icon: FileText,
      badge: invoicesCount,
      badgeGreen: true,
    },
    {
      label: 'Customers',
      path: '/customers',
      icon: Users,
      badge: customersCount,
    },
    {
      label: 'Products',
      path: '/products',
      icon: Box,
      badge: productsCount,
    },
    {
      label: 'Database',
      path: '/settings',
      icon: Database,
      badge: dbCount,
    },
  ]

  const handleDownloadBackup = () => {
    window.open('/api/reports/invoices/export', '_blank')
  }

  return (
    <aside className="w-[224px] flex-shrink-0 flex flex-col justify-between p-5 bg-white border-r border-[#EEF0F4] select-none h-full overflow-hidden">
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* Brand Header */}
        <div className="flex items-center justify-between pb-5 pt-1 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="BB_EXCEL"
              className="w-8 h-8 rounded-lg object-contain shadow-sm border border-slate-100 flex-shrink-0"
            />
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-[14px] text-[#111827] tracking-tight leading-none">
                BB_EXCEL
              </span>
              <span className="text-[10px] text-[#6B7280] font-medium tracking-tight truncate max-w-[125px] mt-0.5">
                Sri Laxmi Gayatri
              </span>
            </div>
          </div>
          <div className="w-4 h-4 rounded-[4px] border border-[#9CA3AF] flex items-center justify-center cursor-pointer hover:border-[#2F66F6] transition-colors">
            <div className="w-1.5 h-1.5 rounded-[1px] bg-[#2F66F6]/40"></div>
          </div>
        </div>

        {/* Navigation Menu */}
        <nav className="flex flex-col gap-1.5 mt-2 flex-1 overflow-y-auto pr-0.5">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path
            const Icon = item.icon

            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={cn(
                  'group relative flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-[13px] font-medium transition-all duration-200',
                  isActive
                    ? 'bg-[#EAF1FF] text-[#2F66F6] font-semibold shadow-[0_2px_10px_-2px_rgba(47,102,246,0.18)]'
                    : 'text-[#374151] hover:bg-[#F9FAFB] hover:text-[#111827] hover:translate-x-1'
                )}
              >
                {/* Active Indicator Bar */}
                {isActive && (
                  <span className="absolute left-[-18px] top-1/2 -translate-y-1/2 w-[3px] h-[22px] bg-[#2F66F6] rounded-full animate-scale-in" />
                )}

                <div className="flex items-center gap-3">
                  <Icon
                    className={cn(
                      'w-[18px] h-[18px] transition-transform duration-200 group-hover:scale-110',
                      isActive ? 'text-[#2F66F6]' : 'text-[#6B7280] group-hover:text-[#2F66F6]'
                    )}
                    strokeWidth={isActive ? 2 : 1.75}
                  />
                  <span>{item.label}</span>
                </div>

                {item.badge !== undefined && (
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold tracking-tight font-mono transition-transform duration-150 group-hover:scale-105',
                      item.badgeGreen
                        ? 'bg-[#E6F6EC] text-[#16A34A] border border-[#16A34A]/20'
                        : 'bg-[#F3F4F6] text-[#6B7280]'
                    )}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      {/* Bottom Area */}
      <div className="flex flex-col gap-3 pt-3 flex-shrink-0">
        {/* Secondary Links */}
        <div className="flex flex-col gap-1 border-t border-[#EEF0F4] pt-3">
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-[13px] text-[#374151] hover:bg-[#F9FAFB] transition-colors',
                isActive && 'text-[#2F66F6] font-semibold'
              )
            }
          >
            <Settings className="w-4 h-4 text-[#6B7280]" />
            <span>Settings</span>
          </NavLink>
          <a
            href="mailto:support@srilaxmigayatritraders.com"
            className="flex items-center gap-3 px-3.5 py-2 rounded-[10px] text-[13px] text-[#374151] hover:bg-[#F9FAFB] transition-colors"
          >
            <HelpCircle className="w-4 h-4 text-[#6B7280]" />
            <span>Help &amp; Support</span>
          </a>
        </div>

        {/* Database Gradient Card */}
        <div
          className="rounded-[16px] p-3.5 text-white flex flex-col gap-1.5 shadow-md relative overflow-hidden interactive-card"
          style={{ background: 'linear-gradient(135deg, #1B2559 0%, #2F66F6 100%)' }}
        >
          <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-white/10 blur-xl pointer-events-none"></div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[13px] tracking-tight">Local database</span>
            <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse"></span>
          </div>
          <p className="text-[10px] leading-tight text-[#C7D2FE]">
            PostgreSQL active. Last backup today, 09:40 AM.
          </p>
          <button
            onClick={handleDownloadBackup}
            className="mt-2 w-full py-1.5 bg-white hover:bg-slate-50 active:bg-blue-50 text-[#2F66F6] font-semibold text-[11px] rounded-full text-center transition-all shadow-sm flex items-center justify-center gap-1.5 btn-press cursor-pointer"
          >
            <Download className="w-3 h-3 text-[#2F66F6]" />
            Backup (.xlsx)
          </button>
        </div>
      </div>
    </aside>
  )
}
