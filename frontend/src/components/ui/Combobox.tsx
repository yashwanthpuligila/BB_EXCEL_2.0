import React, { useId, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

interface ComboboxProps<T> {
  id?: string
  label: string
  value: string
  onValueChange: (text: string) => void
  /** Called when the user picks an option (click or Enter) */
  onSelect: (item: T) => void
  items: T[]
  getKey: (item: T) => string
  getLabel: (item: T) => string
  renderOption?: (item: T) => React.ReactNode
  placeholder?: string
  disabled?: boolean
  maxResults?: number
  /** Shown under the list when typed text matches nothing */
  noMatchText?: (text: string) => React.ReactNode
  /** Extra keyboard handling (e.g. Enter adds an item when no option is highlighted) */
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void
  inputRef?: React.Ref<HTMLInputElement>
  error?: string
  hint?: string
  /** Hide the list (e.g. once an option is chosen) */
  suppressList?: boolean
}

/**
 * Text input with a filtered suggestion list (WAI-ARIA combobox pattern):
 * Arrow keys move through options, Enter picks, Escape closes.
 */
export function Combobox<T>({
  id,
  label,
  value,
  onValueChange,
  onSelect,
  items,
  getKey,
  getLabel,
  renderOption,
  placeholder,
  disabled,
  maxResults = 8,
  noMatchText,
  onKeyDown,
  inputRef,
  error,
  hint,
  suppressList,
}: ComboboxProps<T>) {
  const autoId = useId()
  const inputId = id || autoId
  const listId = `${inputId}-list`
  const hintId = `${inputId}-hint`
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const blurTimer = useRef<number | undefined>(undefined)

  const query = value.trim().toLowerCase()
  const matches = useMemo(
    () => (query ? items.filter((it) => getLabel(it).toLowerCase().includes(query)).slice(0, maxResults) : []),
    [items, query, getLabel, maxResults]
  )
  const showList = open && !suppressList && !disabled && query.length > 0
  const showNoMatch = showList && matches.length === 0 && noMatchText

  const pick = (item: T) => {
    onSelect(item)
    setOpen(false)
    setActive(-1)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && matches.length > 0) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % matches.length)
      return
    }
    if (e.key === 'ArrowUp' && matches.length > 0) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i <= 0 ? matches.length - 1 : i - 1))
      return
    }
    if (e.key === 'Enter' && showList && active >= 0 && matches[active]) {
      e.preventDefault()
      pick(matches[active])
      return
    }
    if (e.key === 'Escape' && showList) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      return
    }
    onKeyDown?.(e)
  }

  const describedBy = [error ? `${inputId}-error` : '', hint ? hintId : ''].filter(Boolean).join(' ') || undefined

  return (
    <div className="relative">
      <label htmlFor={inputId} className="field-label">
        {label}
      </label>
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList && matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => {
          onValueChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 120)
        }}
        onKeyDown={handleKeyDown}
        className="field-input"
      />
      {hint && !error && (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${inputId}-error`} className="field-error">
          {error}
        </p>
      )}

      {showList && (matches.length > 0 || showNoMatch) && (
        <div
          className="absolute left-0 right-0 top-full mt-1 bg-surface border border-line-strong rounded-[12px] shadow-popover max-h-64 overflow-y-auto z-30 py-1"
          onMouseDown={(e) => {
            // keep focus in the input while clicking an option
            e.preventDefault()
            window.clearTimeout(blurTimer.current)
          }}
        >
          <ul id={listId} role="listbox" aria-label={`${label} suggestions`}>
            {matches.map((item, i) => (
              <li
                key={getKey(item)}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onClick={() => pick(item)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'px-3.5 py-2 text-[12.5px] cursor-pointer flex justify-between items-center gap-3',
                  i === active ? 'bg-primary-soft' : 'hover:bg-surface-hover'
                )}
              >
                {renderOption ? renderOption(item) : <span className="font-semibold text-ink">{getLabel(item)}</span>}
              </li>
            ))}
          </ul>
          {showNoMatch && <div className="px-3.5 py-2 text-[12px] text-ink-muted">{noMatchText!(value.trim())}</div>}
        </div>
      )}
    </div>
  )
}
