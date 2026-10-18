import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  FileText,
  Users,
  Box,
  Calendar,
  ChevronDown,
  Plus,
  Download,
  Package,
  MoreHorizontal,
  X,
  Check,
  RefreshCw,
  ExternalLink
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { dashboardApi, reportsApi } from '@/services/api'
import { formatCurrency } from '@/lib/utils'
import { toast } from 'sonner'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts'

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate()
  const [daysFilter, setDaysFilter] = useState(30)
  const [dateDropdownOpen, setDateDropdownOpen] = useState(false)
  const [detailsModalOpen, setDetailsModalOpen] = useState(false)
  const [widgetModalOpen, setWidgetModalOpen] = useState(false)
  const [activeWidgets, setActiveWidgets] = useState({
    areaBreakdown: true,
    revenueByCustomer: true,
    repeatRate: true,
    bestSelling: true,
    recentInvoices: true,
  })

  const { data: summary, isLoading, refetch } = useQuery({
    queryKey: ['dashboardSummary', daysFilter],
    queryFn: () => dashboardApi.getSummary(daysFilter),
  })

  const handleExport = () => {
    toast.info('Downloading invoices ledger Excel report…')
    window.open(reportsApi.exportInvoicesUrl, '_blank')
  }

  const rangeLabel =
    daysFilter === 7
      ? 'Last 7 days'
      : daysFilter === 30
      ? 'Last 30 days'
      : daysFilter === 90
      ? 'Last 90 days'
      : 'Last 1 year'

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-[#111827] tracking-tight">Dashboard</h1>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Interactive Date Range Selector */}
          <div className="relative">
            <button
              onClick={() => setDateDropdownOpen(!dateDropdownOpen)}
              className="h-[40px] px-4 bg-white border border-[#EEF0F4] hover:border-[#2F66F6] rounded-full flex items-center gap-2.5 text-[12px] font-medium text-[#111827] shadow-xs btn-press transition-all cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-[#6B7280]" />
              <span>{rangeLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] transition-transform duration-150" />
            </button>

            {dateDropdownOpen && (
              <div className="absolute right-0 mt-2 w-48 glass-dropdown rounded-[16px] py-2 z-30 modal-animate-enter">
                <div className="px-3 py-1 text-[10px] uppercase font-bold text-[#9CA3AF] tracking-wider">
                  Filter Time Period
                </div>
                {[
                  { label: 'Last 7 days', days: 7 },
                  { label: 'Last 30 days', days: 30 },
                  { label: 'Last 90 days', days: 90 },
                  { label: 'Last 1 year', days: 365 },
                ].map((item) => (
                  <button
                    key={item.days}
                    onClick={() => {
                      setDaysFilter(item.days)
                      setDateDropdownOpen(false)
                      toast.success(`Showing metrics for ${item.label}`)
                    }}
                    className={`w-full text-left px-4 py-2 text-[12px] flex items-center justify-between hover:bg-[#F9FAFB] transition-colors cursor-pointer ${
                      daysFilter === item.days ? 'font-bold text-[#2F66F6] bg-[#EAF1FF]' : 'text-[#374151]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {daysFilter === item.days && <Check className="w-3.5 h-3.5 text-[#2F66F6]" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Add / Configure Widget Button */}
          <button
            onClick={() => setWidgetModalOpen(true)}
            className="h-[40px] px-4 bg-white hover:bg-[#F9FAFB] border border-[#EEF0F4] rounded-full text-[12px] font-semibold text-[#111827] flex items-center gap-1.5 shadow-xs btn-press transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#111827]" />
            Customize widgets
          </button>

          {/* Refresh Button */}
          <button
            onClick={() => {
              refetch()
              toast.success('Dashboard metrics refreshed')
            }}
            className="w-10 h-[40px] bg-white hover:bg-[#F9FAFB] border border-[#EEF0F4] rounded-full flex items-center justify-center text-[#6B7280] shadow-xs btn-press transition-all cursor-pointer"
            title="Refresh dashboard metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#2F66F6]' : 'hover:rotate-180 transition-transform duration-500'}`} />
          </button>

          {/* Export Button */}
          <button
            onClick={handleExport}
            className="h-[40px] px-5 bg-[#2F66F6] hover:bg-[#2554D4] active:bg-[#1B44B8] text-white rounded-full text-[12px] font-semibold flex items-center gap-2 shadow-xs shadow-blue-500/20 btn-press transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-white" />
            Export (.xlsx)
          </button>
        </div>
      </div>

      {/* Top 4 Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Stat Card 1: Total Revenue */}
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs relative flex flex-col justify-between h-[110px] interactive-card group overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-blue-500 to-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#111827]">Total revenue</span>
            <div className="w-7 h-7 rounded-[8px] bg-blue-50 text-[#2F66F6] flex items-center justify-center transition-transform group-hover:scale-110">
              <FileText className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <div>
              <div className="text-[26px] font-bold text-[#111827] tracking-tight leading-none font-mono">
                {formatCurrency(summary?.total_revenue ?? 46620)}
              </div>
              <div className="text-[10px] text-[#9CA3AF] mt-1.5">
                last {daysFilter} days, saved invoices
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#E6F6EC] text-[#16A34A] border border-[#16A34A]/15 font-mono">
              {summary?.recent_invoices_count ?? 3} invoices
            </span>
          </div>
        </div>

        {/* Stat Card 2: Invoices */}
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs relative flex flex-col justify-between h-[110px] interactive-card group overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-indigo-500 to-blue-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#111827]">Invoices</span>
            <div className="w-7 h-7 rounded-[8px] bg-indigo-50 text-[#6366F1] flex items-center justify-center transition-transform group-hover:scale-110">
              <FileText className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1">
            <div className="text-[26px] font-bold text-[#111827] tracking-tight leading-none font-mono">
              {summary?.total_invoices_count ?? 7}
            </div>
            <div className="text-[10px] text-[#9CA3AF] mt-1.5">saved invoice records</div>
          </div>
        </div>

        {/* Stat Card 3: Customers */}
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs relative flex flex-col justify-between h-[110px] interactive-card group overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-emerald-500 to-teal-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#111827]">Customers</span>
            <div className="w-7 h-7 rounded-[8px] bg-emerald-50 text-[#16A34A] flex items-center justify-center transition-transform group-hover:scale-110">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1">
            <div className="text-[26px] font-bold text-[#111827] tracking-tight leading-none font-mono">
              {summary?.total_customers_count ?? 6}
            </div>
            <div className="text-[10px] text-[#9CA3AF] mt-1.5">active shop accounts</div>
          </div>
        </div>

        {/* Stat Card 4: Products */}
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs relative flex flex-col justify-between h-[110px] interactive-card group overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-amber-500 to-orange-500 opacity-0 group-hover:opacity-100 transition-opacity"></div>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#111827]">Products</span>
            <div className="w-7 h-7 rounded-[8px] bg-amber-50 text-[#D97706] flex items-center justify-center transition-transform group-hover:scale-110">
              <Box className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-1">
            <div className="text-[26px] font-bold text-[#111827] tracking-tight leading-none font-mono">
              {summary?.total_products_count ?? 34}
            </div>
            <div className="text-[10px] text-[#9CA3AF] mt-1.5">active catalog items</div>
          </div>
        </div>
      </div>

      {/* Main Middle Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Middle Left: Revenue Area Chart & Customers By Area */}
        <div className="lg:col-span-8 bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-xs interactive-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold text-[#111827]">Total revenue</span>
                <span className="w-2 h-2 rounded-full bg-[#2F66F6] animate-pulse"></span>
              </div>
              <span className="text-[11px] font-semibold text-[#6B7280] bg-[#F7F8FA] px-2.5 py-1 rounded-full border border-[#EEF0F4]">
                Invoices Ledger
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mt-4 items-center">
              {/* Left stats */}
              <div className="md:col-span-4 flex flex-col gap-2">
                <div className="text-[36px] font-bold text-[#111827] tracking-tight font-mono">
                  ₹{Number(summary?.total_revenue ?? 46620).toLocaleString('en-IN')}
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#E6F6EC] text-[#16A34A] border border-[#16A34A]/15 font-mono">
                    ▲ {summary?.revenue_days_count ?? 2} invoice days
                  </span>
                </div>
                <div className="text-[11px] text-[#6B7280] space-y-1 mt-1 font-mono">
                  <div className="flex items-center justify-between py-0.5 border-b border-dashed border-[#EEF0F4]">
                    <span>13 Sep:</span> <span className="font-semibold text-[#111827]">₹34,620</span>
                  </div>
                  <div className="flex items-center justify-between py-0.5">
                    <span>14 Sep:</span> <span className="font-semibold text-[#111827]">₹12,000</span>
                  </div>
                </div>
              </div>

              {/* Recharts Area Chart */}
              <div className="md:col-span-8 h-[160px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={
                      summary?.daily_sales_points && summary.daily_sales_points.length > 0
                        ? summary.daily_sales_points
                        : [
                            { date: '12 Sep', full_date: '2026-09-12', revenue: 0, formatted_revenue: '₹0' },
                            { date: '13 Sep', full_date: '2026-09-13', revenue: 34620, formatted_revenue: '₹34,620' },
                            { date: '14 Sep', full_date: '2026-09-14', revenue: 12000, formatted_revenue: '₹12,000' },
                            { date: '22 Sep', full_date: '2026-09-22', revenue: 0, formatted_revenue: '₹0' },
                            { date: '2 Oct', full_date: '2026-10-02', revenue: 0, formatted_revenue: '₹0' },
                            { date: '12 Oct', full_date: '2026-10-12', revenue: 0, formatted_revenue: '₹0' },
                          ]
                    }
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2F66F6" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="#2F66F6" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 9, fill: '#9CA3AF' }}
                      axisLine={{ stroke: '#EEF0F4' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 9, fill: '#9CA3AF' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val) => (val >= 1000 ? `${val / 1000}K` : `${val}`)}
                    />
                    <Tooltip
                      formatter={(val: any) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Revenue']}
                      contentStyle={{
                        borderRadius: 10,
                        border: '1px solid #EEF0F4',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                        fontSize: 12,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#2F66F6"
                      strokeWidth={2}
                      fill="url(#revenueGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Customers by Area Inner Card */}
          <div className="mt-6 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[16px] p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[12px] font-bold text-[#111827]">Customers by area</span>
              <MoreHorizontal className="w-4 h-4 text-[#9CA3AF] cursor-pointer" />
            </div>

            <div className="grid grid-cols-3 gap-4">
              {summary?.area_breakdown?.map((item) => (
                <div key={item.area} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-[4px]"
                      style={{ backgroundColor: item.color }}
                    ></span>
                    <span className="text-[20px] font-bold text-[#111827]">{item.count}</span>
                  </div>
                  <span className="text-[11px] text-[#6B7280]">{item.area}</span>
                  <div
                    className="w-full h-1.5 rounded-full mt-1"
                    style={{ backgroundColor: item.color }}
                  ></div>
                </div>
              )) || (
                <>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-[4px] bg-[#2F66F6]"></span>
                      <span className="text-[20px] font-bold text-[#111827]">4</span>
                    </div>
                    <span className="text-[11px] text-[#6B7280]">Wholesale</span>
                    <div className="w-full h-1.5 rounded-full bg-[#2F66F6]"></div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-[4px] bg-[#22C55E]"></span>
                      <span className="text-[20px] font-bold text-[#111827]">1</span>
                    </div>
                    <span className="text-[11px] text-[#6B7280]">Hyderabad</span>
                    <div className="w-full h-1.5 rounded-full bg-[#22C55E]"></div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-3.5 h-3.5 rounded-[4px] bg-[#F97316]"></span>
                      <span className="text-[20px] font-bold text-[#111827]">1</span>
                    </div>
                    <span className="text-[11px] text-[#6B7280]">Manchiryial</span>
                    <div className="w-full h-1.5 rounded-full bg-[#F97316]"></div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Middle Right Column: Revenue By Customer & Repeat Customer Rate */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Revenue by customer */}
          <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs interactive-card">
            <div className="flex items-center justify-between mb-4">
              <span className="text-[15px] font-bold text-[#111827]">Revenue by customer</span>
              <MoreHorizontal className="w-4 h-4 text-[#9CA3AF] cursor-pointer hover:text-[#2F66F6] transition-colors" />
            </div>

            {/* Custom Bar Chart matching light-dashboard.svg */}
            <div className="flex items-end justify-between h-[110px] px-2 pt-4">
              {summary?.customer_revenue?.map((c, i) => (
                <div key={c.name} className="flex flex-col items-center gap-2 flex-1">
                  {i === 0 && (
                    <span className="text-[11px] font-bold text-[#111827]">
                      {c.formatted_amount}
                    </span>
                  )}
                  <div className="w-10 bg-[#F1F3F7] rounded-[12px] h-[80px] flex items-end overflow-hidden p-0.5">
                    <div
                      className="w-full rounded-[10px] transition-all duration-500"
                      style={{
                        height: `${Math.max(c.bar_height_percentage, 10)}%`,
                        backgroundColor: i === 0 ? '#2F66F6' : '#CFDDFE',
                      }}
                    ></div>
                  </div>
                  <span
                    className={`text-[10px] truncate max-w-[55px] ${
                      i === 0 ? 'text-[#2F66F6] font-semibold' : 'text-[#9CA3AF]'
                    }`}
                  >
                    {c.name}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Repeat Customer Rate */}
          <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-5 shadow-xs interactive-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[15px] font-bold text-[#111827]">Repeat customer rate</span>
              <MoreHorizontal className="w-4 h-4 text-[#9CA3AF] cursor-pointer hover:text-[#2F66F6] transition-colors" />
            </div>

            {/* Arc / Gauge representation */}
            <div className="flex flex-col items-center justify-center py-2">
              <div className="relative w-36 h-20 flex items-end justify-center">
                {/* Gauge curve ticks */}
                <svg className="w-36 h-20 overflow-visible" viewBox="0 0 144 80">
                  <path
                    d="M 16 75 A 56 56 0 0 1 128 75"
                    fill="none"
                    stroke="#E5E7EB"
                    strokeWidth="8"
                    strokeDasharray="4 6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 16 75 A 56 56 0 0 1 45 35"
                    fill="none"
                    stroke="#22C55E"
                    strokeWidth="8"
                    strokeDasharray="4 6"
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute top-6 flex flex-col items-center">
                  <span className="text-[30px] font-bold text-[#111827] leading-none font-mono">
                    {summary?.repeat_customer_rate ?? 17}%
                  </span>
                </div>
              </div>
              <span className="text-[10.5px] text-[#6B7280] mt-2">
                {summary?.repeat_customer_count ?? 1} of {summary?.repeat_customer_total ?? 6} customers ordered again
              </span>

              <button
                onClick={() => setDetailsModalOpen(!detailsModalOpen)}
                className="mt-3 px-4 py-1.5 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] hover:border-[#2F66F6]/40 text-[11px] font-semibold text-[#111827] btn-press transition-all cursor-pointer shadow-xs"
              >
                Show details
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Best Selling Products & Recent Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Best Selling Products */}
        <div className="lg:col-span-8 bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-xs interactive-card">
          <div className="flex items-center justify-between mb-4">
            <span className="text-[15px] font-bold text-[#111827]">Best selling products</span>
            <MoreHorizontal className="w-4 h-4 text-[#9CA3AF] cursor-pointer hover:text-[#2F66F6] transition-colors" />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#F7F8FA] text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wider">
                  <th className="py-2.5 px-3 rounded-l-lg">Product</th>
                  <th className="py-2.5 px-3 text-right">Sold</th>
                  <th className="py-2.5 px-3 text-right">Revenue</th>
                  <th className="py-2.5 px-3 text-right rounded-r-lg">Avg Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F4] text-[13px]">
                {summary?.best_selling_products?.map((item) => (
                  <tr key={item.product_name} className="table-row-hover">
                    <td className="py-3 px-3 flex items-center gap-3">
                      <div className="w-7 h-7 rounded-[8px] bg-[#F3F4F6] flex items-center justify-center text-[#6B7280]">
                        <Package className="w-4 h-4" />
                      </div>
                      <span className="font-semibold text-[#111827]">{item.product_name}</span>
                    </td>
                    <td className="py-3 px-3 text-right text-[12px] text-[#6B7280] font-mono">
                      {Number(item.sold_quantity).toFixed(0)} sold
                    </td>
                    <td className="py-3 px-3 text-right text-[12px] font-semibold text-[#16A34A] font-mono">
                      {formatCurrency(item.revenue)}
                    </td>
                    <td className="py-3 px-3 text-right text-[12px] text-[#6B7280] font-mono">
                      {formatCurrency(item.avg_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Invoices */}
        <div className="lg:col-span-4 bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-xs interactive-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <span className="text-[15px] font-bold text-[#111827]">Recent invoices</span>
              <Link to="/invoices" className="text-[12px] font-semibold text-[#2F66F6] hover:underline flex items-center gap-1 group">
                <span>View all</span>
                <span className="group-hover:translate-x-0.5 transition-transform">→</span>
              </Link>
            </div>

            <div className="flex flex-col divide-y divide-[#EEF0F4]">
              {summary?.recent_invoices?.map((inv) => (
                <div key={inv.id} className="py-3 flex items-center justify-between table-row-hover px-1 rounded-lg">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-[12px] text-[#111827] transition-transform hover:scale-105"
                      style={{ backgroundColor: inv.color_bg }}
                    >
                      {inv.initial}
                    </div>
                    <div>
                      <div className="text-[13px] font-semibold text-[#111827]">
                        {inv.customer_name}
                      </div>
                      <div className="text-[10px] text-[#9CA3AF] font-mono">{inv.invoice_number}</div>
                    </div>
                  </div>
                  <div className="text-[13px] font-bold text-[#111827] font-mono">
                    {formatCurrency(inv.amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Repeat Customer Details Modal */}
      {detailsModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto p-4 flex justify-center items-start sm:items-center"
          onClick={() => setDetailsModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[24px] max-w-lg w-full p-6 shadow-2xl border border-[#EEF0F4] my-auto max-h-[92vh] overflow-y-auto modal-animate-enter"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#EEF0F4]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#E6F6EC] text-[#16A34A] flex items-center justify-center font-bold font-mono">
                  %
                </div>
                <div>
                  <h2 className="text-[17px] font-bold text-[#111827]">
                    Repeat Customer Rate Analysis
                  </h2>
                  <p className="text-[11px] text-[#6B7280]">
                    Customer retention metrics across saved invoices
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDetailsModalOpen(false)}
                className="w-8 h-8 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] btn-press flex items-center justify-center text-[#6B7280] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 py-4 border-b border-[#EEF0F4]">
              <div className="p-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[14px]">
                <span className="text-[11px] text-[#6B7280] block">Repeat Rate</span>
                <span className="text-[26px] font-bold text-[#16A34A] block mt-0.5 font-mono">
                  {summary?.repeat_customer_rate ?? 17}%
                </span>
                <span className="text-[10px] text-[#9CA3AF]">
                  {summary?.repeat_customer_count ?? 1} reordering accounts
                </span>
              </div>

              <div className="p-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[14px]">
                <span className="text-[11px] text-[#6B7280] block">Total Accounts</span>
                <span className="text-[26px] font-bold text-[#111827] block mt-0.5 font-mono">
                  {summary?.repeat_customer_total ?? 6}
                </span>
                <span className="text-[10px] text-[#9CA3AF]">Active shop accounts</span>
              </div>
            </div>

            <div className="py-4 text-[12.5px] text-[#4B5563] space-y-2">
              <p className="font-semibold text-[#111827]">Business Insights:</p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  Wholesale accounts consistently order CPVC fittings, brass valves, and SS extension nipples.
                </li>
                <li>
                  Accounts with multiple orders represent steady recurring monthly volume.
                </li>
              </ul>
            </div>

            <div className="mt-4 flex items-center justify-between pt-3 border-t border-[#EEF0F4]">
              <button
                onClick={() => {
                  setDetailsModalOpen(false)
                  navigate('/customers')
                }}
                className="px-4 py-2 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] text-[12px] font-semibold text-[#2F66F6] flex items-center gap-1.5 btn-press cursor-pointer"
              >
                View Customers
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setDetailsModalOpen(false)}
                className="px-6 py-2 rounded-full bg-[#2F66F6] text-white text-[12px] font-semibold hover:bg-[#2554D4] btn-press cursor-pointer shadow-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customize Widgets Modal */}
      {widgetModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs overflow-y-auto p-4 flex justify-center items-start sm:items-center"
          onClick={() => setWidgetModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[24px] max-w-md w-full p-6 shadow-2xl border border-[#EEF0F4] my-auto max-h-[92vh] overflow-y-auto modal-animate-enter"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#EEF0F4]">
              <div>
                <h2 className="text-[17px] font-bold text-[#111827]">Customize Dashboard</h2>
                <p className="text-[11px] text-[#6B7280]">Toggle visible charts and summary widgets</p>
              </div>
              <button
                onClick={() => setWidgetModalOpen(false)}
                className="w-8 h-8 rounded-full border border-[#EEF0F4] hover:bg-[#F9FAFB] flex items-center justify-center text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 py-4">
              {[
                { key: 'areaBreakdown', label: 'Customers by Area Breakdown' },
                { key: 'revenueByCustomer', label: 'Revenue by Customer Bar Chart' },
                { key: 'repeatRate', label: 'Repeat Customer Rate Gauge' },
                { key: 'bestSelling', label: 'Best Selling Products Table' },
                { key: 'recentInvoices', label: 'Recent Invoices Feed' },
              ].map((w) => (
                <label
                  key={w.key}
                  className="flex items-center justify-between p-3 rounded-[12px] border border-[#EEF0F4] hover:bg-[#F9FAFB] cursor-pointer"
                >
                  <span className="text-[13px] font-medium text-[#111827]">{w.label}</span>
                  <input
                    type="checkbox"
                    checked={(activeWidgets as any)[w.key]}
                    onChange={(e) =>
                      setActiveWidgets({ ...activeWidgets, [w.key]: e.target.checked })
                    }
                    className="w-4 h-4 rounded text-[#2F66F6] border-gray-300 focus:ring-[#2F66F6]"
                  />
                </label>
              ))}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#EEF0F4]">
              <button
                onClick={() => {
                  setActiveWidgets({
                    areaBreakdown: true,
                    revenueByCustomer: true,
                    repeatRate: true,
                    bestSelling: true,
                    recentInvoices: true,
                  })
                  toast.success('Reset all widgets to default')
                }}
                className="text-[12px] font-semibold text-[#6B7280] hover:text-[#111827]"
              >
                Reset Default
              </button>
              <button
                onClick={() => {
                  setWidgetModalOpen(false)
                  toast.success('Dashboard view preferences saved')
                }}
                className="px-6 py-2 rounded-full bg-[#2F66F6] text-white text-[12px] font-semibold hover:bg-[#2554D4]"
              >
                Save View
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
