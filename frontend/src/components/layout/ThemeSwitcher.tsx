import React, { useRef } from 'react'
import { Sun, Moon, Monitor } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme, type ThemePreference } from '@/hooks/useTheme'

const OPTIONS: { value: ThemePreference; label: string; icon: React.ElementType }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

/** Light / Dark / System segmented control (a radio group: arrow keys move the choice). */
export const ThemeSwitcher: React.FC = () => {
  const { theme, setTheme } = useTheme()
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + OPTIONS.length) % OPTIONS.length
    setTheme(OPTIONS[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div role="radiogroup" aria-label="Colour theme" className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-surface-muted border border-line">
      {OPTIONS.map((opt, i) => {
        const Icon = opt.icon
        const checked = theme === opt.value
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => setTheme(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'flex items-center justify-center gap-1.5 h-8 rounded-[9px] text-[12px] font-semibold transition-colors',
              checked ? 'bg-surface-raised text-ink shadow-card border border-line-strong' : 'text-ink-muted hover:text-ink hover:bg-surface-hover'
            )}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
