import React, { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, LogOut, User as UserIcon, Shield, Menu } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'

interface HeaderProps {
  onOpenMenu?: () => void
}

export const Header: React.FC<HeaderProps> = ({ onOpenMenu }) => {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const menuId = useId()
  const searchId = useId()
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // Close the account menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    const q = searchValue.trim()
    if (q) navigate(`/invoices?search=${encodeURIComponent(q)}`)
  }

  const handleMenuKeys = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || [])
    const idx = items.indexOf(document.activeElement as HTMLElement)
    const next = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length
    items[next]?.focus()
  }

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : '?'

  return (
    <header className="h-[68px] px-4 sm:px-6 md:px-8 flex items-center justify-between gap-3 border-b border-[#EEF0F4] bg-white flex-shrink-0 z-20">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        {onOpenMenu && (
          <button type="button" onClick={onOpenMenu} className="icon-btn rounded-full lg:hidden flex-shrink-0" aria-label="Open menu">
            <Menu className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        {/* Global invoice search */}
        <form role="search" onSubmit={handleSearch} className="relative w-full max-w-[360px]">
          <label htmlFor={searchId} className="sr-only">
            Search invoices
          </label>
          <div className="flex items-center w-full h-[40px] pl-3.5 pr-1.5 bg-[#F9FAFB] hover:bg-white border border-[#E2E5EB] rounded-full focus-within:border-[#2F66F6] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#2F66F6]/10 transition-all duration-150">
            <Search className="w-4 h-4 text-[#6B7280] mr-2.5 flex-shrink-0" aria-hidden="true" />
            <input
              id={searchId}
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder="Search invoices by number, customer or product…"
              className="focus-ring-none w-full min-w-0 text-[13px] text-[#111827] placeholder-[#8A919E] bg-transparent outline-none"
            />
            <button
              type="submit"
              className="hidden sm:inline-flex px-2.5 py-1 text-[11px] font-semibold text-[#4B5563] bg-[#EEF0F4] hover:bg-[#EAF1FF] hover:text-[#1E4DD8] rounded-full ml-1 transition-colors"
            >
              Search
            </button>
          </div>
        </form>
      </div>

      {/* Account menu */}
      <div className="relative flex-shrink-0" ref={menuRef}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          aria-label={`Account menu for ${user?.name || 'current user'}`}
          className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white flex items-center justify-center font-bold text-[12px] hover:ring-4 hover:ring-[#2F66F6]/20 transition-all overflow-hidden cursor-pointer shadow-xs"
        >
          {user?.picture ? (
            <img src={user.picture} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden="true">{initials}</span>
          )}
        </button>

        {menuOpen && (
          <div
            id={menuId}
            role="menu"
            aria-label="Account"
            onKeyDown={handleMenuKeys}
            className="absolute right-0 mt-2 w-60 glass-dropdown rounded-[16px] py-2 z-50 modal-animate-enter"
          >
            <div className="px-4 py-2.5 border-b border-[#EEF0F4]" role="none">
              <p className="text-[13px] font-bold text-[#111827] truncate">{user?.name}</p>
              <p className="text-[11.5px] text-[#6B7280] truncate">{user?.email}</p>
              {user?.role && (
                <span className="mt-1.5 inline-flex px-2 py-0.5 rounded-full bg-[#EAF1FF] text-[#1E4DD8] text-[10.5px] font-semibold items-center gap-1">
                  <Shield className="w-2.5 h-2.5" aria-hidden="true" />
                  {user.role.charAt(0) + user.role.slice(1).toLowerCase()}
                </span>
              )}
            </div>

            <div className="py-1" role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  navigate('/settings')
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-[#374151] hover:bg-[#F5F7FA] focus:bg-[#F5F7FA] transition-colors text-left"
              >
                <UserIcon className="w-4 h-4 text-[#6B7280]" aria-hidden="true" />
                Settings &amp; profile
              </button>
            </div>

            <div className="border-t border-[#EEF0F4] pt-1" role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  logout()
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-[13px] text-[#BE123C] hover:bg-[#FFF1F3] focus:bg-[#FFF1F3] transition-colors text-left"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  )
}
