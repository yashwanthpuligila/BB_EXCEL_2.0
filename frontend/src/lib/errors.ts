import { isAxiosError } from 'axios'

/**
 * Turns any API/network error into one short sentence that is safe to show to users.
 * Handles FastAPI string details, validation (422) lists, offline backends and timeouts.
 */
export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (isAxiosError(err)) {
    if (!err.response) {
      if (err.code === 'ECONNABORTED') return 'The request timed out. Please try again.'
      return "Can't reach the BB_EXL server. Make sure BB_EXL is running, then try again."
    }

    const detail = (err.response.data as { detail?: unknown } | undefined)?.detail
    if (typeof detail === 'string' && detail.trim()) return detail
    if (Array.isArray(detail) && detail.length > 0) {
      // FastAPI validation errors: [{ loc: [...], msg: '...' }]
      const first = detail[0] as { loc?: unknown[]; msg?: string }
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1] ?? '') : ''
      const msg = first.msg || 'Invalid value'
      return field ? `${field.replace(/_/g, ' ')}: ${msg}` : msg
    }

    if (err.response.status >= 500) return 'The server ran into a problem. Please try again in a moment.'
    if (err.response.status === 401) return 'Your session has ended. Please sign in again.'
    if (err.response.status === 403) return "You don't have permission to do that."
  }
  if (err instanceof Error && err.message && !isAxiosError(err)) return err.message
  return fallback
}
