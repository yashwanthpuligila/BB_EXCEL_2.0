import React from 'react'
import { Modal } from '@/components/ui/Modal'

export interface ConfirmRequest {
  title: string
  message: React.ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
}

/** Small yes/no dialog used before deleting a block, resetting a layout or discarding changes. */
export const ConfirmDialog: React.FC<{ request: ConfirmRequest | null; onClose: () => void }> = ({ request, onClose }) => (
  <Modal
    open={Boolean(request)}
    onClose={onClose}
    title={request?.title ?? ''}
    size="sm"
    footer={
      <>
        <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className={request?.danger ? 'btn-danger btn-sm' : 'btn-primary btn-sm'}
          onClick={() => {
            request?.onConfirm()
            onClose()
          }}
        >
          {request?.confirmLabel}
        </button>
      </>
    }
  >
    <div className="text-[13px] text-ink-body leading-relaxed">{request?.message}</div>
  </Modal>
)
