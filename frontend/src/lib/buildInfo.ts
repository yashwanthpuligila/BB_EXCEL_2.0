/** Build identity baked in by vite.config.ts `define` at build time. */
declare const __APP_VERSION__: string
declare const __BUILD_COMMIT__: string
declare const __BUILD_TIME__: string
declare const __RELEASE_BUILD__: boolean

export const BUILD_INFO = {
  version: __APP_VERSION__,
  commit: __BUILD_COMMIT__,
  builtAt: __BUILD_TIME__,
  release: __RELEASE_BUILD__,
} as const

/** e.g. "v1.4.0 · 3f2a1bc" */
export const BUILD_LABEL = `v${BUILD_INFO.version} · ${BUILD_INFO.commit}`

/** e.g. "6 Dec 2026, 12:10" in the viewer's local time. */
export function formatBuildTime(iso: string = BUILD_INFO.builtAt): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const RELOAD_GUARD_KEY = 'bb_exl_reloaded_for_version'

/**
 * If the server runs a different version than this interface (an old interface served from a
 * browser cache), load the start page again under a new URL so the current interface is fetched.
 * Runs at most once per server version per tab, so it can never loop.
 */
export async function ensureInterfaceMatchesServer(): Promise<void> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' })
    if (!res.ok) return
    const serverVersion: unknown = (await res.json())?.version
    if (typeof serverVersion !== 'string' || serverVersion === BUILD_INFO.version) return
    if (sessionStorage.getItem(RELOAD_GUARD_KEY) === serverVersion) return
    sessionStorage.setItem(RELOAD_GUARD_KEY, serverVersion)
    window.location.replace(`/?v=${encodeURIComponent(serverVersion)}&r=${Date.now()}`)
  } catch {
    // Offline or storage blocked: keep running the interface as it is
  }
}
