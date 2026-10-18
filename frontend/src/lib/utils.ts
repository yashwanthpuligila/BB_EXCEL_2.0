import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number | string | undefined | null): string {
  if (amount === undefined || amount === null) return '₹0.00'
  const num = typeof amount === 'string' ? parseFloat(amount) : amount
  if (isNaN(num)) return '₹0.00'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)
}

export function formatCompactCurrency(amount: number | string | undefined | null): string {
  if (amount === undefined || amount === null) return '₹0'
  const num = typeof amount === 'string' ? parseFloat(amount) : amount
  if (isNaN(num)) return '₹0'
  if (num >= 1000) {
    return `₹${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`
  }
  return `₹${num.toFixed(0)}`
}

export function formatDate(dateStr: string | Date | undefined | null): string {
  if (!dateStr) return ''
  const date = typeof dateStr === 'string' ? new Date(dateStr) : dateStr
  if (isNaN(date.getTime())) return String(dateStr)
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function numBelow1000(n: number): string {
  const res: string[] = []
  if (n >= 100) {
    res.push(ONES[Math.floor(n / 100)] + ' Hundred')
    n %= 100
  }
  if (n >= 20) {
    res.push(TENS[Math.floor(n / 10)])
    n %= 10
  }
  if (n > 0) {
    res.push(ONES[n])
  }
  return res.join(' ').trim()
}

export function amountToWordsINR(amount: number | string | undefined | null): string {
  if (amount === undefined || amount === null) return 'INR Zero Rupees Only'
  const val = typeof amount === 'string' ? parseFloat(amount) : amount
  if (isNaN(val) || val === 0) return 'INR Zero Rupees Only'

  let intPart = Math.floor(Math.abs(val))
  const paisa = Math.round((Math.abs(val) - intPart) * 100)

  const parts: string[] = []
  const crores = Math.floor(intPart / 10000000)
  intPart %= 10000000
  const lakhs = Math.floor(intPart / 100000)
  intPart %= 100000
  const thousands = Math.floor(intPart / 1000)
  intPart %= 1000
  const hundreds = intPart

  if (crores > 0) parts.push(numBelow1000(crores) + ' Crore')
  if (lakhs > 0) parts.push(numBelow1000(lakhs) + ' Lakh')
  if (thousands > 0) parts.push(numBelow1000(thousands) + ' Thousand')
  if (hundreds > 0) parts.push(numBelow1000(hundreds))

  let words = 'INR ' + parts.join(' ').trim() + ' Rupees'
  if (paisa > 0) {
    words += ' and ' + numBelow1000(paisa) + ' Paise'
  }
  words += ' Only'
  return words
}

