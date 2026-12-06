import React from 'react'
import { Lock, Plus } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { BLOCK_SPECS, BLOCK_TYPES, canAddBlock, type BlockType, type InvoiceFormLayout } from '@/lib/invoiceForm/layout'
import { cn } from '@/lib/utils'

/** The block library: every block type, with those already on a single-use basis disabled. */
export const BlockLibraryDialog: React.FC<{
  open: boolean
  layout: InvoiceFormLayout
  onClose: () => void
  onAdd: (type: BlockType) => void
}> = ({ open, layout, onClose, onAdd }) => (
  <Modal open={open} onClose={onClose} size="xl" title="Add a block" description="Blocks are added at the end of their column. Drag them where you want them.">
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {BLOCK_TYPES.map((type) => {
        const spec = BLOCK_SPECS[type]
        const available = canAddBlock(layout, type)
        return (
          <li key={type}>
            <button
              type="button"
              disabled={!available}
              onClick={() => {
                onAdd(type)
                onClose()
              }}
              className={cn(
                'w-full h-full text-left p-3.5 rounded-[12px] border flex items-start gap-3 transition-colors',
                available ? 'border-line-strong bg-surface hover:bg-surface-sunken hover:border-primary/40' : 'border-line bg-surface-muted opacity-60 cursor-not-allowed'
              )}
            >
              <span
                className={cn(
                  'mt-0.5 w-7 h-7 rounded-[8px] flex items-center justify-center flex-shrink-0',
                  available ? 'bg-primary-soft text-primary-ink' : 'bg-surface-sunken text-ink-muted'
                )}
                aria-hidden="true"
              >
                {spec.core ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-bold text-ink">{spec.label}</span>
                <span className="block text-[11.5px] text-ink-secondary">{spec.summary}</span>
                {!available && (
                  <span className="block text-[11px] text-ink-muted mt-0.5">
                    Already on the form{spec.core ? ' (required)' : ''}.
                  </span>
                )}
                {available && spec.multi && <span className="block text-[11px] text-ink-muted mt-0.5">Can be added more than once.</span>}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  </Modal>
)
