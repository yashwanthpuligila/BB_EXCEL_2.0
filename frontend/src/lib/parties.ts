/**
 * Checks for customer and product details typed on the Create Invoice screen. The server applies
 * the same rules (backend/app/services/party_service.py); keep the two in step.
 *
 * Pure TypeScript with no imports, so `npm test` can run it directly with Node.
 */

export const INDIAN_STATES: { name: string; code: string }[] = [
  ['Andaman and Nicobar Islands', '35'], ['Andhra Pradesh', '37'], ['Arunachal Pradesh', '12'], ['Assam', '18'],
  ['Bihar', '10'], ['Chandigarh', '04'], ['Chhattisgarh', '22'], ['Dadra and Nagar Haveli and Daman and Diu', '26'],
  ['Delhi', '07'], ['Goa', '30'], ['Gujarat', '24'], ['Haryana', '06'], ['Himachal Pradesh', '02'],
  ['Jammu and Kashmir', '01'], ['Jharkhand', '20'], ['Karnataka', '29'], ['Kerala', '32'], ['Ladakh', '38'],
  ['Lakshadweep', '31'], ['Madhya Pradesh', '23'], ['Maharashtra', '27'], ['Manipur', '14'], ['Meghalaya', '17'],
  ['Mizoram', '15'], ['Nagaland', '13'], ['Odisha', '21'], ['Puducherry', '34'], ['Punjab', '03'],
  ['Rajasthan', '08'], ['Sikkim', '11'], ['Tamil Nadu', '33'], ['Telangana', '36'], ['Tripura', '16'],
  ['Uttar Pradesh', '09'], ['Uttarakhand', '05'], ['West Bengal', '19'],
].map(([name, code]) => ({ name, code }))

export const DEFAULT_STATE = 'Telangana'

/** GST slabs offered for new products (any value from 0 to 40 is accepted). */
export const GST_RATES = [0, 5, 12, 18, 28, 40]

export const COMMON_UNITS = ['pcs', 'box', 'set', 'pair', 'nos', 'kg', 'g', 'm', 'ft', 'ltr', 'roll', 'bag', 'bundle']

/** Comparable form of a shop or product name: lower case, letters and digits only. */
export const nameKey = (name: string | null | undefined): string => (name || '').toLowerCase().replace(/[^0-9a-z]+/g, '')

/** Last 10 digits of a phone number ('' when there are fewer than 10). */
export const phoneKey = (phone: string | null | undefined): string => {
  const d = (phone || '').replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : ''
}

/** Error message for a value, or '' when it is fine (empty is fine: every detail is optional). */
export function phoneError(phone: string): string {
  const raw = phone.trim()
  if (!raw) return ''
  let d = raw.replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d.length === 10 ? '' : 'Phone number must have 10 digits (for example 98480 22338).'
}

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export function gstinError(gstin: string): string {
  const v = gstin.replace(/\s+/g, '').toUpperCase()
  if (!v) return ''
  return GSTIN_RE.test(v) ? '' : 'GSTIN must be 15 characters, like 36ABCDE1234F1Z5.'
}

/** The state a GSTIN belongs to (its first two digits), if any. */
export function stateFromGstin(gstin: string): string | null {
  const v = gstin.replace(/\s+/g, '').toUpperCase()
  if (!GSTIN_RE.test(v)) return null
  return INDIAN_STATES.find((s) => s.code === v.slice(0, 2))?.name ?? null
}

export function emailError(email: string): string {
  const v = email.trim()
  if (!v) return ''
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? '' : 'Enter a valid email address, like name@example.com.'
}

export function hsnError(hsn: string): string {
  const v = hsn.replace(/\s+/g, '')
  if (!v) return ''
  return /^[0-9]{4,8}$/.test(v) ? '' : 'HSN/SAC code must be 4 to 8 digits.'
}

export function gstRateError(rate: string): string {
  const v = rate.trim()
  if (!v) return ''
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= 40 ? '' : 'GST rate must be between 0 and 40%.'
}

export function skuError(sku: string): string {
  const v = sku.trim().replace(/\s+/g, '-').toUpperCase()
  if (!v) return ''
  if (v.length > 64) return 'Product code (SKU) is too long.'
  return /^[A-Z0-9][A-Z0-9\-_/.]*$/.test(v) ? '' : 'Product code (SKU) may only use letters, digits and - _ / .'
}

export interface CustomerDetailsDraft {
  phone: string
  email: string
  gstin: string
  address: string
  state: string
  notes: string
}

export const emptyCustomerDetails = (): CustomerDetailsDraft => ({
  phone: '',
  email: '',
  gstin: '',
  address: '',
  state: DEFAULT_STATE,
  notes: '',
})

export function customerDetailsErrors(d: CustomerDetailsDraft): Partial<Record<keyof CustomerDetailsDraft, string>> {
  const e: Partial<Record<keyof CustomerDetailsDraft, string>> = {}
  if (phoneError(d.phone)) e.phone = phoneError(d.phone)
  if (emailError(d.email)) e.email = emailError(d.email)
  if (gstinError(d.gstin)) e.gstin = gstinError(d.gstin)
  if (d.address.length > 500) e.address = 'Address is longer than 500 characters.'
  if (d.notes.length > 1000) e.notes = 'Notes are longer than 1000 characters.'
  return e
}

export interface ProductDetailsDraft {
  sku: string
  category: string
  unit: string
  tax_rate: string
  hsn_code: string
  description: string
}

export const emptyProductDetails = (): ProductDetailsDraft => ({
  sku: '',
  category: '',
  unit: 'pcs',
  tax_rate: '0',
  hsn_code: '',
  description: '',
})

export function productDetailsErrors(d: ProductDetailsDraft): Partial<Record<keyof ProductDetailsDraft, string>> {
  const e: Partial<Record<keyof ProductDetailsDraft, string>> = {}
  if (skuError(d.sku)) e.sku = skuError(d.sku)
  if (hsnError(d.hsn_code)) e.hsn_code = hsnError(d.hsn_code)
  if (gstRateError(d.tax_rate)) e.tax_rate = gstRateError(d.tax_rate)
  if (d.unit.trim().length > 32) e.unit = 'Unit is too long.'
  if (d.category.trim().length > 128) e.category = 'Category is too long.'
  if (d.description.length > 1000) e.description = 'Description is longer than 1000 characters.'
  return e
}

/** Payload form of a new customer's details: empty values left out. */
export function customerDetailsPayload(d: CustomerDetailsDraft) {
  const v = (s: string) => s.trim() || undefined
  return {
    phone: v(d.phone),
    email: v(d.email),
    gstin: v(d.gstin.replace(/\s+/g, '').toUpperCase()),
    address: v(d.address),
    state: v(d.state),
    notes: v(d.notes),
  }
}

export function productDetailsPayload(d: ProductDetailsDraft) {
  const v = (s: string) => s.trim() || undefined
  return {
    sku: v(d.sku),
    category: v(d.category),
    unit: v(d.unit),
    tax_rate: d.tax_rate.trim() === '' ? undefined : Number(d.tax_rate),
    hsn_code: v(d.hsn_code),
    description: v(d.description),
  }
}
