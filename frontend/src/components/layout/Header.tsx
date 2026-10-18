import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Sun, Bell, LogOut, User as UserIcon, Shield, CheckCircle, Clock } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { toast } from 'sonner'

interface HeaderProps {
  onSearch?: (query: string) => void
}

export const Header: React.FC<HeaderProps> = ({ onSearch }) => {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [searchValue, setSearchValue] = useState('')

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (onSearch) {
        onSearch(searchValue)
      } else if (searchValue.trim()) {
        navigate(`/invoices?search=${encodeURIComponent(searchValue.trim())}`)
      }
    }
  }

  const handleSearchSubmit = () => {
    if (onSearch) {
      onSearch(searchValue)
    } else if (searchValue.trim()) {
      navigate(`/invoices?search=${encodeURIComponent(searchValue.trim())}`)
    }
  }

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'SL'

  return (
    <header className="h-[72px] px-6 md:px-8 flex items-center justify-between border-b border-[#EEF0F4] bg-white flex-shrink-0 z-20">
      {/* Search Bar */}
      <div className="relative w-[340px]">
        <div className="flex items-center w-full h-[40px] px-3.5 bg-[#F9FAFB] hover:bg-white border border-[#EEF0F4] rounded-full focus-within:border-[#2F66F6] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2F66F6]/10 transition-all duration-200">
          <Search
            onClick={handleSearchSubmit}
            className="w-4 h-4 text-[#6B7280] mr-2.5 flex-shrink-0 cursor-pointer hover:text-[#2F66F6] transition-colors"
          />
          <input
            type="text"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search invoices, customers, products…"
            className="w-full text-[13px] text-[#111827] placeholder-[#9CA3AF] bg-transparent outline-none"
          />
          <kbd
            onClick={handleSearchSubmit}
            className="px-2 py-0.5 text-[10px] font-semibold text-[#6B7280] bg-[#EEF0F4] hover:bg-blue-50 hover:text-[#2F66F6] rounded-full ml-1 select-none cursor-pointer transition-colors"
          >
            ↵ Enter
          </kbd>
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-3">
        {/* Sun / Theme Button */}
        <button
          onClick={() => toast.info('Default clean light theme is optimized for billing & invoices.')}
          className="w-9 h-9 rounded-full border border-[#EEF0F4] bg-white flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F9FAFB] btn-press transition-all cursor-pointer shadow-xs"
          title="Light theme active"
        >
          <Sun className="w-4 h-4" />
        </button>

        {/* Notifications Bell */}
        <div className="relative">
          <button
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="relative w-9 h-9 rounded-full border border-[#EEF0F4] bg-white flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#F9FAFB] btn-press transition-all cursor-pointer shadow-xs"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[#2F66F6] animate-pulse"></span>
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 glass-dropdown rounded-[16px] py-3 z-50 modal-animate-enter">
              <div className="px-4 pb-2 border-b border-[#EEF0F4] flex items-center justify-between">
                <span className="text-[13px] font-bold text-[#111827]">Notifications</span>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EAF1FF] text-[#2F66F6]">
                  Live
                </span>
              </div>
              <div className="divide-y divide-[#EEF0F4] max-h-64 overflow-y-auto">
                <div className="p-3 hover:bg-[#F9FAFB] transition-colors cursor-pointer flex gap-3 items-start">
                  <div className="w-6 h-6 rounded-full bg-[#E6F6EC] text-[#16A34A] flex items-center justify-center flex-shrink-0 mt-0.5">
                    <CheckCircle className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[12px] font-semibold text-[#111827]">
                      Database Synced
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      PostgreSQL relational engine is online and active.
                    </div>
                    <div className="text-[10px] text-[#9CA3AF] mt-1 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Just now
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => {
                    setNotificationsOpen(false)
                    navigate('/invoices')
                  }}
                  className="p-3 hover:bg-[#F9FAFB] transition-colors cursor-pointer flex gap-3 items-start"
                >
                  <div className="w-6 h-6 rounded-full bg-[#EAF1FF] text-[#2F66F6] flex items-center justify-center flex-shrink-0 mt-0.5">
                    <CheckCircle className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <div className="text-[12px] font-semibold text-[#111827]">
                      Invoices Ready
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      Wholesale billing and A4 PDF export available.
                    </div>
                    <div className="text-[10px] text-[#9CA3AF] mt-1 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> Today
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* User Avatar Circle & Dropdown */}
        <div className="relative">
          <button
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center font-bold text-[12px] hover:ring-3 hover:ring-[#2F66F6]/30 btn-press transition-all overflow-hidden cursor-pointer shadow-xs"
          >
            {user?.picture ? (
              <img src={user.picture} alt={user.name} className="w-full h-full object-cover" />
            ) : (
              initials
            )}
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 mt-2 w-56 glass-dropdown rounded-[16px] py-2 z-50 modal-animate-enter">
              <div className="px-4 py-2.5 border-b border-[#EEF0F4]">
                <p className="text-[13px] font-bold text-[#111827] truncate">{user?.name || 'Administrator'}</p>
                <p className="text-[11px] text-[#6B7280] truncate">{user?.email || 'admin@srilaxmigayatri.com'}</p>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-[#EAF1FF] text-[#2F66F6] text-[10px] font-semibold flex items-center gap-1">
                    <Shield className="w-2.5 h-2.5" />
                    {user?.role || 'ADMIN'}
                  </span>
                </div>
              </div>

              <div className="py-1">
                <button
                  onClick={() => {
                    setDropdownOpen(false)
                    navigate('/settings')
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-[#374151] hover:bg-[#F9FAFB] transition-colors text-left"
                >
                  <UserIcon className="w-4 h-4 text-[#6B7280]" />
                  Settings &amp; Profile
                </button>
              </div>

              <div className="border-t border-[#EEF0F4] pt-1">
                <button
                  onClick={() => {
                    setDropdownOpen(false)
                    logout()
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-[#E11D48] hover:bg-[#FDE7EA]/50 transition-colors text-left"
                >
                  <LogOut className="w-4 h-4 text-[#E11D48]" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

