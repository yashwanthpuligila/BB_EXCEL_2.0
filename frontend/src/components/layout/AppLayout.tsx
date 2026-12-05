import React, { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { VoiceAssistantButton } from '@/components/Voice/VoiceAssistantButton'
import { useQuery } from '@tanstack/react-query'
import { dashboardApi } from '@/services/api'

export const AppLayout: React.FC = () => {
  const location = useLocation()
  const [navOpen, setNavOpen] = useState(false)

  const { data: summary } = useQuery({
    queryKey: ['dashboardSummary'],
    queryFn: () => dashboardApi.getSummary(),
    staleTime: 30000,
  })

  // Close the mobile menu after navigating
  useEffect(() => {
    setNavOpen(false)
  }, [location.pathname])

  // Escape closes the mobile menu
  useEffect(() => {
    if (!navOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setNavOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navOpen])

  const counts = {
    invoicesCount: summary?.total_invoices_count,
    customersCount: summary?.total_customers_count,
    productsCount: summary?.total_products_count,
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#E9EBF0] p-0 sm:p-2 md:p-4 lg:p-5 flex items-center justify-center">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <div className="w-full max-w-[1536px] h-full max-h-full bg-white rounded-none sm:rounded-[20px] md:rounded-[28px] overflow-hidden shadow-[0_20px_60px_-15px_rgba(27,37,89,0.09)] flex border border-[#EEF0F4] relative">
        {/* Sidebar: fixed column on large screens */}
        <div className="hidden lg:flex h-full">
          <Sidebar {...counts} />
        </div>

        {/* Sidebar: slide-over drawer on smaller screens */}
        {navOpen && (
          <div className="lg:hidden fixed inset-0 z-[70] flex" role="dialog" aria-modal="true" aria-label="Main menu">
            <div className="absolute inset-0 bg-[#0F172A]/40 animate-fade-in" onClick={() => setNavOpen(false)} aria-hidden="true" />
            <div className="relative h-full shadow-2xl animate-slide-right">
              <Sidebar {...counts} onNavigate={() => setNavOpen(false)} onClose={() => setNavOpen(false)} />
            </div>
          </div>
        )}

        {/* Main column */}
        <div className="flex-1 flex flex-col min-w-0 h-full max-h-full bg-[#F7F8FA] overflow-hidden relative">
          <Header onOpenMenu={() => setNavOpen(true)} />

          {/* Only this area scrolls; header and sidebar stay put */}
          <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto overflow-x-hidden min-h-0 outline-none">
            <div key={location.pathname} className="animate-fade-up max-w-[1360px] mx-auto pb-8">
              <Outlet />
            </div>
          </main>

          <VoiceAssistantButton />
        </div>
      </div>
    </div>
  )
}
