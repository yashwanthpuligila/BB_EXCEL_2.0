import React, { useState, useEffect } from 'react'
import { CheckCircle2, XCircle, Clock, AlertTriangle, ShieldCheck, ArrowRight } from 'lucide-react'
import type { PendingActionSummary } from '@/types/voice'

interface ConfirmationCardProps {
  action: PendingActionSummary
  onConfirm: (actionId: string) => Promise<void>
  onCancel: (actionId: string) => Promise<void>
  isProcessing?: boolean
}

export const ConfirmationCard: React.FC<ConfirmationCardProps> = ({
  action,
  onConfirm,
  onCancel,
  isProcessing = false,
}) => {
  const [secondsRemaining, setSecondsRemaining] = useState<number>(() =>
    Math.max(0, Math.floor(action.expires_at - Date.now() / 1000))
  )
  const isExpired = secondsRemaining <= 0 || action.status === 'EXPIRED'
  const isConfirmed = action.status === 'CONFIRMED'
  const isCancelled = action.status === 'CANCELLED'

  useEffect(() => {
    if (isConfirmed || isCancelled || isExpired) return

    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.floor(action.expires_at - Date.now() / 1000))
      setSecondsRemaining(remaining)
      if (remaining <= 0) {
        clearInterval(timer)
      }
    }, 1000)

    return () => clearInterval(timer)
  }, [action.expires_at, isConfirmed, isCancelled, isExpired])

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  const p = action.payload_preview || {}

  return (
    <div className="my-3 rounded-2xl border border-[#2F66F6]/30 bg-white shadow-lg overflow-hidden transition-all duration-200">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-[#2F66F6] to-[#1D4ED8] px-4 py-2.5 flex items-center justify-between text-white">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-white" />
          <span className="text-[12px] font-bold tracking-wide uppercase">
            Explicit Confirmation Required
          </span>
        </div>
        {!isConfirmed && !isCancelled && !isExpired && (
          <div className="flex items-center gap-1.5 text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-mono">
            <Clock className="w-3 h-3" />
            <span>Expires in {formatTimer(secondsRemaining)}</span>
          </div>
        )}
      </div>

      {/* Card Content */}
      <div className="p-4 space-y-3.5">
        <div>
          <h4 className="text-[15px] font-bold text-[#111827] flex items-center gap-2">
            {action.title}
          </h4>
          <p className="text-[12px] text-[#6B7280] mt-0.5">{action.description}</p>
        </div>

        {/* Specific Preview: Create Invoice */}
        {action.action_type === 'create_invoice' && (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 space-y-2.5">
            <div className="flex justify-between items-center text-[12px] border-b border-[#E2E8F0] pb-2">
              <div>
                <span className="text-[#64748B]">Customer: </span>
                <span className="font-semibold text-[#0F172A]">{p.customer_name}</span>
              </div>
              <div className="text-[#64748B]">
                Area: <span className="font-medium text-[#0F172A]">{p.area || 'Wholesale'}</span>
              </div>
            </div>

            {/* Line Items Table */}
            {p.items && p.items.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="text-[#64748B] border-b border-[#E2E8F0]">
                      <th className="pb-1 font-semibold">Item</th>
                      <th className="pb-1 text-center font-semibold">Qty</th>
                      <th className="pb-1 text-right font-semibold">Price</th>
                      <th className="pb-1 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {p.items.map((it: any, idx: number) => (
                      <tr key={idx} className="text-[#1E293B]">
                        <td className="py-1.5 font-medium">{it.product_name}</td>
                        <td className="py-1.5 text-center font-mono">{it.quantity}</td>
                        <td className="py-1.5 text-right font-mono">₹{Number(it.unit_price).toLocaleString('en-IN')}</td>
                        <td className="py-1.5 text-right font-mono font-semibold">
                          ₹{Number(it.line_total).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Grand Total */}
            <div className="pt-2 border-t border-[#CBD5E1] flex justify-between items-center">
              <span className="text-[12px] font-bold text-[#334155]">Grand Total:</span>
              <span className="text-[16px] font-extrabold text-[#2F66F6] font-mono">
                ₹{Number(p.grand_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        )}

        {/* Specific Preview: Create Customer */}
        {action.action_type === 'create_customer' && (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 text-[12px] grid grid-cols-2 gap-2">
            <div>
              <span className="text-[#64748B]">Name:</span>
              <p className="font-semibold text-[#0F172A]">{p.name}</p>
            </div>
            <div>
              <span className="text-[#64748B]">Area:</span>
              <p className="font-semibold text-[#0F172A]">{p.area}</p>
            </div>
            {p.phone && (
              <div>
                <span className="text-[#64748B]">Phone:</span>
                <p className="font-semibold text-[#0F172A]">{p.phone}</p>
              </div>
            )}
            {p.gstin && (
              <div>
                <span className="text-[#64748B]">GSTIN:</span>
                <p className="font-semibold text-[#0F172A]">{p.gstin}</p>
              </div>
            )}
          </div>
        )}

        {/* Specific Preview: Create Product */}
        {action.action_type === 'create_product' && (
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 text-[12px] grid grid-cols-2 gap-2">
            <div>
              <span className="text-[#64748B]">Product Name:</span>
              <p className="font-semibold text-[#0F172A]">{p.name}</p>
            </div>
            <div>
              <span className="text-[#64748B]">Selling Price:</span>
              <p className="font-bold text-[#2F66F6] font-mono">
                ₹{Number(p.selling_price || 0).toLocaleString('en-IN')} / {p.unit || 'pcs'}
              </p>
            </div>
            {p.sku && (
              <div>
                <span className="text-[#64748B]">SKU:</span>
                <p className="font-semibold text-[#0F172A]">{p.sku}</p>
              </div>
            )}
          </div>
        )}

        {/* Status Messages or Action Buttons */}
        {isConfirmed ? (
          <div className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-[12px] font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span>Action confirmed and successfully created in the ERP.</span>
          </div>
        ) : isCancelled ? (
          <div className="flex items-center gap-2 p-2.5 bg-gray-50 border border-gray-200 text-gray-700 rounded-xl text-[12px] font-medium">
            <XCircle className="w-4 h-4 text-gray-500 flex-shrink-0" />
            <span>Action was cancelled. No ERP records were modified.</span>
          </div>
        ) : isExpired ? (
          <div className="flex items-center gap-2 p-2.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-[12px] font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>Action has expired. Please speak or submit the command again.</span>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onConfirm(action.action_id)}
              className="flex-1 h-[38px] px-4 bg-[#2F66F6] hover:bg-[#1D4ED8] text-white text-[12px] font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-md shadow-[#2F66F6]/20 transition-all disabled:opacity-50 cursor-pointer"
            >
              {isProcessing ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm & Create</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onCancel(action.action_id)}
              className="h-[38px] px-3.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#475569] text-[12px] font-semibold rounded-xl flex items-center justify-center gap-1 transition-all disabled:opacity-50 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>Cancel</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
