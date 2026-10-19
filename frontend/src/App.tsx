import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GoogleOAuthProvider } from '@react-oauth/google'
import { Toaster } from 'sonner'
import { AuthProvider, useAuth } from '@/hooks/useAuth'
import { AppLayout } from '@/components/layout/AppLayout'

import { LoginPage } from '@/pages/Login/LoginPage'
import { DashboardPage } from '@/pages/Dashboard/DashboardPage'
import { CustomersPage } from '@/pages/Customers/CustomersPage'
import { InvoicesPage } from '@/pages/Invoices/InvoicesPage'
import { CreateInvoicePage } from '@/pages/Invoices/CreateInvoicePage'
import { ProductsPage } from '@/pages/Products/ProductsPage'
import { SettingsPage } from '@/pages/Settings/SettingsPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

// Protected Route Guard
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen bg-[#E9EBF0] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-[#2F66F6] border-t-transparent rounded-full animate-spin"></div>
          <span className="text-[13px] font-semibold text-[#111827]">
            Loading Sri Laxmi Gayatri Traders ERP…
          </span>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <>{children}</>
}

function GoogleOAuthWrapper({ children }: { children: React.ReactNode }) {
  const { googleClientId } = useAuth()

  return (
    <GoogleOAuthProvider
      clientId={googleClientId || 'unconfigured.apps.googleusercontent.com'}
      onScriptLoadSuccess={() => {
        if (googleClientId) {
          console.info('[Auth Diagnostics] Google Identity Services (GIS) script loaded successfully.')
        }
      }}
      onScriptLoadError={() => {
        if (googleClientId) {
          console.error('[Auth Diagnostics] Google Identity Services script failed to load.')
        }
      }}
    >
      {children}
    </GoogleOAuthProvider>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <GoogleOAuthWrapper>
          <BrowserRouter>
            <Toaster position="top-right" richColors />
            <Routes>
              {/* Public Login Route */}
              <Route path="/login" element={<LoginPage />} />

              {/* Protected Workspace Routes inside App Shell Layout */}
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="customers" element={<CustomersPage />} />
                <Route path="invoices" element={<InvoicesPage />} />
                <Route path="create-invoice" element={<CreateInvoicePage />} />
                <Route path="invoices/edit/:id" element={<CreateInvoicePage />} />
                <Route path="products" element={<ProductsPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>

              {/* Catch-all */}
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </GoogleOAuthWrapper>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
