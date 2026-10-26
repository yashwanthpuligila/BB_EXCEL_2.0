import React from 'react'
import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { VoiceAssistantButton } from '@/components/Voice/VoiceAssistantButton'
import { useQuery } from '@tanstack/react-query'
import { dashboardApi } from '@/services/api'

export const AppLayout: React.FC = () => {
  const { data: summary } = useQuery({
    queryKey: ['dashboardSummary'],
    queryFn: () => dashboardApi.getSummary(),
    staleTime: 30000,
  })

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#E9EBF0] p-0 sm:p-2 md:p-4 lg:p-5 flex items-center justify-center">
      <div className="w-full max-w-[1536px] h-full max-h-full bg-white rounded-none sm:rounded-[20px] md:rounded-[28px] overflow-hidden shadow-[0_20px_60px_-15px_rgba(27,37,89,0.09)] flex border border-[#EEF0F4]">
        {/* Left Sidebar - Fixed height and stays anchored permanently */}
        <Sidebar
          invoicesCount={summary?.total_invoices_count ?? 7}
          customersCount={summary?.total_customers_count ?? 6}
          productsCount={summary?.total_products_count ?? 34}
          dbCount={7}
        />

        {/* Right Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 h-full max-h-full bg-[#F7F8FA] overflow-hidden relative">
          {/* Top Header - Fixed & Pinned */}
          <Header />

          {/* Main Content Area - Only this area scrolls! Header & Sidebar never move */}
          <main className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto overflow-x-hidden min-h-0">
            <div className="animate-fade-up max-w-[1360px] mx-auto pb-8">
              <Outlet />
            </div>
          </main>

          {/* Floating Voice Assistant Trigger */}
          <VoiceAssistantButton />
        </div>
      </div>
    </div>
  )
}
