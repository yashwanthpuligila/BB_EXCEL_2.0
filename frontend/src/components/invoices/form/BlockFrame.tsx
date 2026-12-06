import React from 'react'
import { ArrowDown, ArrowLeftRight, ArrowUp, Copy, Eye, EyeOff, GripVertical, Lock, Settings2, Trash2 } from 'lucide-react'
import { BLOCK_SPECS, blockTitle, type FormBlock } from '@/lib/invoiceForm/layout'
import { cn } from '@/lib/utils'

interface Props {
  block: FormBlock
  /** Customise form mode: edit controls, drag and drop, content is a non-interactive preview */
  editing: boolean
  isFirstInZone: boolean
  isLastInZone: boolean
  dragging: boolean
  /** A drop line is shown above this block */
  dropBefore: boolean
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onDragOverBlock: (block: FormBlock, before: boolean) => void
  onDrop: () => void
  onMove: (id: string, delta: -1 | 1) => void
  onSwitchColumn: (id: string) => void
  onSettings: (id: string) => void
  onToggleVisible: (id: string) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  className?: string
  children: React.ReactNode
}

const ToolButton: React.FC<{
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  children: React.ReactNode
}> = ({ label, onClick, disabled, danger, children }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={label}
    aria-label={label}
    className={cn(danger ? 'icon-btn-danger' : 'icon-btn', 'w-7 h-7 rounded-[8px]')}
  >
    {children}
  </button>
)

/**
 * One block of the Create Invoice page. Outside Customise form mode it renders its content and
 * nothing else. In Customise form mode it adds a toolbar (drag handle, move, settings, show/hide,
 * duplicate, delete) and shows the content as an inert live preview.
 */
export const BlockFrame: React.FC<Props> = ({
  block,
  editing,
  isFirstInZone,
  isLastInZone,
  dragging,
  dropBefore,
  onDragStart,
  onDragEnd,
  onDragOverBlock,
  onDrop,
  onMove,
  onSwitchColumn,
  onSettings,
  onToggleVisible,
  onDuplicate,
  onDelete,
  className,
  children,
}) => {
  if (!editing) return <div className={className}>{children}</div>

  const spec = BLOCK_SPECS[block.type]
  const title = blockTitle(block)
  const name = title || spec.label

  return (
    <div
      className={cn('relative', className)}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', block.id)
        onDragStart(block.id)
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        const rect = e.currentTarget.getBoundingClientRect()
        onDragOverBlock(block, e.clientY < rect.top + rect.height / 2)
      }}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
      data-block-id={block.id}
    >
      {dropBefore && <div className="absolute -top-3 left-0 right-0 h-1 rounded-full bg-primary" aria-hidden="true" />}
      <div
        className={cn(
          'rounded-[18px] border-2 border-dashed p-1.5 transition-colors',
          dragging ? 'opacity-40 border-primary' : block.visible ? 'border-primary/35' : 'border-line-hover bg-surface-muted/60'
        )}
      >
        <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-1.5 cursor-grab active:cursor-grabbing">
          <GripVertical className="w-4 h-4 text-ink-muted flex-shrink-0" aria-hidden="true" />
          <span className="text-[12px] font-bold text-ink truncate max-w-[14rem]" title={name}>
            {name}
          </span>
          {spec.core && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-primary-soft text-primary-ink">
              <Lock className="w-2.5 h-2.5" aria-hidden="true" />
              Required
            </span>
          )}
          {!block.visible && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-warning-soft text-warning-ink border border-warning-line">
              {spec.core ? 'Collapsed' : 'Hidden'}
            </span>
          )}
          <span className="ml-auto flex items-center gap-1">
            <ToolButton label={`Move ${name} up`} onClick={() => onMove(block.id, -1)} disabled={isFirstInZone}>
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
            </ToolButton>
            <ToolButton label={`Move ${name} down`} onClick={() => onMove(block.id, 1)} disabled={isLastInZone}>
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </ToolButton>
            <ToolButton
              label={`Move ${name} to the ${block.zone === 'main' ? 'side' : 'main'} column`}
              onClick={() => onSwitchColumn(block.id)}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            </ToolButton>
            <ToolButton label={`Edit ${name}`} onClick={() => onSettings(block.id)}>
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
            </ToolButton>
            <ToolButton label={block.visible ? `Hide ${name}` : `Show ${name}`} onClick={() => onToggleVisible(block.id)}>
              {block.visible ? <Eye className="w-3.5 h-3.5" aria-hidden="true" /> : <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
            </ToolButton>
            {spec.multi && (
              <ToolButton label={`Duplicate ${name}`} onClick={() => onDuplicate(block.id)}>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              </ToolButton>
            )}
            {!spec.core && (
              <ToolButton label={`Delete ${name}`} onClick={() => onDelete(block.id)} danger>
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </ToolButton>
            )}
          </span>
        </div>
        {/* Live preview: looks like the real form, but cannot be typed into while customising */}
        <div inert className={cn('select-none', !block.visible && 'opacity-50 grayscale')}>
          {children}
        </div>
      </div>
    </div>
  )
}

/** Drop target at the end of a column (and the whole column when it is empty). */
export const ZoneDropArea: React.FC<{
  active: boolean
  empty: boolean
  label: string
  onDragOver: () => void
  onDrop: () => void
}> = ({ active, empty, label, onDragOver, onDrop }) => (
  <div
    onDragOver={(e) => {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      onDragOver()
    }}
    onDrop={(e) => {
      e.preventDefault()
      onDrop()
    }}
    className={cn(
      'col-span-1 sm:col-span-6 rounded-[14px] border-2 border-dashed flex items-center justify-center text-[12px] text-ink-muted transition-colors',
      empty ? 'min-h-[120px]' : 'min-h-[44px]',
      active ? 'border-primary bg-primary-soft text-primary-ink' : 'border-line-strong'
    )}
  >
    {label}
  </div>
)
