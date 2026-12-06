import React, { useId, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { settingsApi } from '@/services/api'
import { Modal } from '@/components/ui/Modal'
import { Spinner } from '@/components/ui/States'
import { getApiErrorMessage } from '@/lib/errors'

const CONFIRM_WORD = 'RESET'

/**
 * Administrator-only "Reset business data". Never runs on its own: the administrator has to
 * open the dialog, read the warning and type RESET. The server backs up the database first
 * and deletes nothing if the backup fails.
 */
export const ResetBusinessData: React.FC = () => {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [full, setFull] = useState(false)
  const [lastBackup, setLastBackup] = useState<string | null>(null)
  const inputId = useId()
  const fullId = useId()

  const mutation = useMutation({
    mutationFn: () => settingsApi.resetBusinessData(typed, full),
    onSuccess: (res) => {
      setLastBackup(res.backup_path)
      setOpen(false)
      setTyped('')
      setFull(false)
      queryClient.invalidateQueries()
      toast.success('Business data was reset', { description: `Backup saved to ${res.backup_path}` })
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'The reset did not run. No data was deleted.')),
  })

  const close = () => {
    if (mutation.isPending) return
    setOpen(false)
    setTyped('')
    setFull(false)
  }

  return (
    <div className="flex flex-col gap-3 border border-danger-line rounded-[14px] p-4">
      <div>
        <h3 className="text-[14px] font-bold text-danger-ink flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
          Reset business data
        </h3>
        <p className="text-[12px] text-ink-muted mt-1">
          Permanently removes all customers, products, invoices, payments, reports, imported data and the
          purchase history used for product suggestions. Your administrator account is kept. A backup of the
          database is saved first.
        </p>
      </div>
      {lastBackup && (
        <p className="text-[12px] text-ink" role="status">
          Last reset backup: <span className="font-semibold break-all">{lastBackup}</span>
        </p>
      )}
      <button type="button" className="btn-danger w-fit" onClick={() => setOpen(true)}>
        <Trash2 className="w-4 h-4" aria-hidden="true" />
        Reset business data…
      </button>

      <Modal
        open={open}
        onClose={close}
        busy={mutation.isPending}
        size="md"
        title="Reset business data?"
        description="This cannot be undone from inside BB Excel."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={close} disabled={mutation.isPending}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={typed !== CONFIRM_WORD || mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? <Spinner /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
              Permanently reset
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4 text-[13px] text-ink">
          <div>
            <p className="font-semibold">These will be permanently deleted:</p>
            <ul className="list-disc pl-5 mt-1 text-ink-muted">
              <li>All customers and products (including categories)</li>
              <li>All invoices, invoice lines and payments</li>
              <li>Reports, import history and invoice audit history</li>
              <li>Purchase history used for smart product suggestions</li>
            </ul>
            <p className="mt-2 text-ink-muted">
              Kept: your administrator account and the app configuration
              {full ? '.' : ', company details and other user accounts.'} A backup copy of the database is
              saved before anything is deleted.
            </p>
          </div>

          <label htmlFor={fullId} className="flex items-start gap-2 cursor-pointer">
            <input id={fullId} type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-semibold">Full reset</span>
              <span className="block text-[12px] text-ink-muted">
                Also clear the company details and remove every other user account and pending invitation.
              </span>
            </span>
          </label>

          <div>
            <label htmlFor={inputId} className="field-label">
              Type {CONFIRM_WORD} to confirm
            </label>
            <input
              id={inputId}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="field-input"
              placeholder={CONFIRM_WORD}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
