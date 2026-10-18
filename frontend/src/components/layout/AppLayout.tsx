import React from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { useQuery } from '@tanstack/react-query'
import { dashboardApi } from '@/services/api'

export const AppLayout: React.FC = () => {
  const { data: summary } = useQuery({
    queryKey: ['dashboardSummary'],
    queryFn: () => dashboardApi.getSummary(),
    staleTime: 30000,
  })

  return (
    <div className="min-h-screen bg-[#E9EBF0] p-4 md:p-6 flex items-stretch justify-center">
      <div className="w-full max-w-[1440px] bg-white rounded-[28px] overflow-hidden shadow-[0_20px_60px_-15px_rgba(27,37,89,0.09)] flex border border-[#EEF0F4] min-h-[920px] transition-all">
        {/* Left Sidebar */}
        <Sidebar
          invoicesCount={summary?.total_invoices_count ?? 7}
          customersCount={summary?.total_customers_count ?? 6}
          productsCount={summary?.total_products_count ?? 34}
          dbCount={7}
        />

        {/* Right Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#F7F8FA]">
          <Header />
          <main className="flex-1 p-6 md:p-8 overflow-y-auto">
            <div className="animate-fade-up">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
