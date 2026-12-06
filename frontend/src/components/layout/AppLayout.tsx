import React, { useCallback, useId, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Header } from './Header'
import { NavDrawer } from './NavDrawer'

export const AppLayout: React.FC = () => {
  const location = useLocation()
  const [navOpen, setNavOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const drawerId = useId()

  const closeNav = useCallback(() => {
    setNavOpen(false)
    // Return focus to the control that opened the drawer
    window.requestAnimationFrame(() => menuButtonRef.current?.focus())
  }, [])

  // Any route change (back button, header search) also closes the drawer
  const [lastPath, setLastPath] = useState(location.pathname)
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname)
    if (navOpen) setNavOpen(false)
  }

  return (
    <>
      <div
        inert={navOpen}
        className="h-screen w-screen overflow-hidden bg-canvas p-0 sm:p-2 md:p-4 lg:p-5 flex items-center justify-center"
      >
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <div className="w-full max-w-[1536px] h-full max-h-full bg-surface-muted rounded-none sm:rounded-[20px] md:rounded-[28px] overflow-hidden shadow-shell flex flex-col border border-line relative">
          <Header menuButtonRef={menuButtonRef} menuOpen={navOpen} menuId={drawerId} onOpenMenu={() => setNavOpen(true)} />

          {/* Only this area scrolls; the header stays put */}
          <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto overflow-x-hidden min-h-0 outline-none">
            <div key={location.pathname} className="animate-fade-up max-w-[1360px] mx-auto pb-8">
              <Outlet />
            </div>
          </main>
        </div>
      </div>

      <NavDrawer id={drawerId} open={navOpen} onClose={closeNav} />
    </>
  )
}
