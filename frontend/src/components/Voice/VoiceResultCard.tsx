import React from 'react'
import { Link } from 'react-router-dom'
import { FileText, User, Package, TrendingUp, Calendar, ArrowUpRight, DollarSign } from 'lucide-react'

interface VoiceResultCardProps {
  toolCalled: string
  data: Record<string, any>
  onCloseParent?: () => void
}

export const VoiceResultCard: React.FC<VoiceResultCardProps> = ({
  toolCalled,
  data,
  onCloseParent,
}) => {
  if (!data) return null

  // 1. Search Invoices Card
  if (toolCalled === 'search_invoices' && data.invoices) {
    const list = data.invoices as any[]
    if (list.length === 0) {
      return (
        <div className="my-2 p-3 bg-gray-50 border border-gray-200 rounded-xl text-[12px] text-gray-500 text-center">
          No matching invoices found in ERP.
        </div>
      )
    }

    return (
      <div className="my-2 p-3 bg-white border border-[#E2E8F0] rounded-xl shadow-sm space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B] border-b border-[#F1F5F9] pb-1.5">
          <span className="flex items-center gap-1.5 text-[#2F66F6]">
            <FileText className="w-3.5 h-3.5" />
            Found {list.length} Invoice(s)
          </span>
          <Link
            to="/invoices"
            onClick={onCloseParent}
            className="text-[#2F66F6] hover:underline flex items-center gap-0.5"
          >
            All Invoices <ArrowUpRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="space-y-1.5">
          {list.map((inv: any) => (
            <div
              key={inv.id}
              className="p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] transition-colors flex items-center justify-between text-[12px]"
            >
              <div>
                <span className="font-bold text-[#0F172A] font-mono">{inv.invoice_number}</span>
                <p className="text-[11px] text-[#64748B]">
                  {inv.customer_name} • {inv.invoice_date}
                </p>
              </div>
              <div className="text-right">
                <span className="font-extrabold text-[#0F172A] font-mono">
                  ₹{Number(inv.grand_total).toLocaleString('en-IN')}
                </span>
                <span
                  className={`block text-[10px] font-semibold ${
                    inv.status === 'PAID'
                      ? 'text-emerald-600'
                      : inv.status === 'PARTIALLY_PAID'
                      ? 'text-amber-600'
                      : 'text-[#2F66F6]'
                  }`}
                >
                  {inv.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // 2. Invoice Details Card
  if (toolCalled === 'get_invoice_details' && data.found) {
    return (
      <div className="my-2 p-3.5 bg-white border border-[#E2E8F0] rounded-xl shadow-sm space-y-2.5 text-[12px]">
        <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-2">
          <div>
            <span className="font-bold text-[#0F172A] font-mono text-[13px]">{data.invoice_number}</span>
            <span className="ml-2 text-[10px] bg-blue-50 text-[#2F66F6] px-1.5 py-0.5 rounded font-semibold">
              {data.status}
            </span>
          </div>
          <span className="text-[#64748B] text-[11px]">{data.invoice_date}</span>
        </div>
        <div>
          <span className="text-[#64748B] text-[11px]">Customer:</span>
          <p className="font-semibold text-[#0F172A]">{data.customer?.name} ({data.customer?.area})</p>
        </div>
        {data.items && (
          <div className="bg-[#F8FAFC] rounded-lg p-2 text-[11px] space-y-1">
            {data.items.map((it: any, i: number) => (
              <div key={i} className="flex justify-between">
                <span>{it.product_name} (x{it.quantity})</span>
                <span className="font-mono font-medium">₹{Number(it.line_total).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
        <div className="pt-1.5 border-t border-[#F1F5F9] flex justify-between font-bold text-[#0F172A]">
          <span>Grand Total:</span>
          <span className="font-mono text-[#2F66F6]">₹{Number(data.grand_total).toLocaleString('en-IN')}</span>
        </div>
      </div>
    )
  }

  // 3. Search Customers Card
  if (toolCalled === 'search_customers' && data.customers) {
    const list = data.customers as any[]
    return (
      <div className="my-2 p-3 bg-white border border-[#E2E8F0] rounded-xl shadow-sm space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B] border-b border-[#F1F5F9] pb-1.5">
          <span className="flex items-center gap-1.5 text-[#2F66F6]">
            <User className="w-3.5 h-3.5" />
            Customers ({list.length})
          </span>
          <Link to="/customers" onClick={onCloseParent} className="text-[#2F66F6] hover:underline flex items-center gap-0.5">
            Directory <ArrowUpRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="space-y-1.5">
          {list.map((c: any) => (
            <div key={c.id} className="p-2 rounded-lg bg-[#F8FAFC] flex justify-between items-center text-[12px]">
              <div>
                <span className="font-bold text-[#0F172A]">{c.name}</span>
                <p className="text-[11px] text-[#64748B]">{c.area} • {c.code}</p>
              </div>
              <div className="text-right">
                <span className="text-[11px] text-[#64748B] block">Outstanding:</span>
                <span className="font-mono font-bold text-amber-600">
                  ₹{Number(c.outstanding_balance || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // 4. Sales Report Card
  if (toolCalled === 'get_sales_report' && data.total_revenue !== undefined) {
    return (
      <div className="my-2 p-3.5 bg-gradient-to-br from-[#F8FAFC] to-white border border-[#E2E8F0] rounded-xl shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
          <span className="text-[12px] font-bold text-[#1E293B] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#2F66F6]" />
            Sales Report ({data.period})
          </span>
          <span className="text-[11px] text-[#64748B]">{data.start_date}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="bg-white p-2 rounded-lg border border-[#EEF0F4]">
            <span className="text-[10px] text-[#64748B] uppercase font-semibold">Total Revenue</span>
            <p className="text-[15px] font-extrabold text-[#2F66F6] font-mono mt-0.5">
              {data.formatted_revenue || `₹${Number(data.total_revenue).toLocaleString('en-IN')}`}
            </p>
          </div>
          <div className="bg-white p-2 rounded-lg border border-[#EEF0F4]">
            <span className="text-[10px] text-[#64748B] uppercase font-semibold">Total Invoices</span>
            <p className="text-[15px] font-extrabold text-[#0F172A] font-mono mt-0.5">
              {data.invoice_count}
            </p>
          </div>
        </div>
      </div>
    )
  }

  // 5. Compare Sales Periods Card
  if (toolCalled === 'compare_sales_periods' && data.period1 && data.period2) {
    const isUp = (data.percentage_change || 0) >= 0
    return (
      <div className="my-2 p-3.5 bg-white border border-[#E2E8F0] rounded-xl shadow-sm space-y-2.5 text-[12px]">
        <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-1.5">
          <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#2F66F6]" />
            Period Comparison
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              isUp ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
            }`}
          >
            {isUp ? '+' : ''}{data.percentage_change}%
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2 bg-[#F8FAFC] rounded-lg">
            <span className="text-[10px] text-[#64748B] block truncate">{data.period1.label}</span>
            <span className="font-bold text-[#0F172A] font-mono">{data.period1.formatted}</span>
          </div>
          <div className="p-2 bg-[#F8FAFC] rounded-lg">
            <span className="text-[10px] text-[#64748B] block truncate">{data.period2.label}</span>
            <span className="font-bold text-[#64748B] font-mono">{data.period2.formatted}</span>
          </div>
        </div>
      </div>
    )
  }

  // 6. Search Products Card
  if (toolCalled === 'search_products' && data.products) {
    const list = data.products as any[]
    return (
      <div className="my-2 p-3 bg-white border border-[#E2E8F0] rounded-xl shadow-sm space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748B] border-b border-[#F1F5F9] pb-1.5">
          <span className="flex items-center gap-1.5 text-[#2F66F6]">
            <Package className="w-3.5 h-3.5" />
            Products ({list.length})
          </span>
          <Link to="/products" onClick={onCloseParent} className="text-[#2F66F6] hover:underline flex items-center gap-0.5">
            Catalog <ArrowUpRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="space-y-1.5">
          {list.map((p: any) => (
            <div key={p.id} className="p-2 rounded-lg bg-[#F8FAFC] flex justify-between items-center text-[12px]">
              <div>
                <span className="font-bold text-[#0F172A]">{p.name}</span>
                <p className="text-[11px] text-[#64748B]">SKU: {p.sku || 'N/A'}</p>
              </div>
              <div className="text-right">
                <span className="font-bold text-[#2F66F6] font-mono">
                  ₹{Number(p.selling_price).toLocaleString('en-IN')}
                </span>
                <span className="text-[10px] text-[#64748B] block">per {p.unit || 'pcs'}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  return null
}
