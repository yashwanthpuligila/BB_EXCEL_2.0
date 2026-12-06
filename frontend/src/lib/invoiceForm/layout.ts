/**
 * Customisable Create Invoice form: layout model, built-in layout, block library and the rules
 * shared by the editor and the form. The server applies the same rules
 * (backend/app/schemas/invoice_form.py); keep the two in step.
 *
 * Pure TypeScript with no imports, so `npm test` can run it directly with Node.
 */

export type BlockType =
  | 'customer'
  | 'suggestions'
  | 'add_product'
  | 'line_items'
  | 'extra_charges'
  | 'notes'
  | 'invoice_type'
  | 'summary'
  | 'payment'
  | 'delivery'
  | 'discount'
  | 'terms'
  | 'custom_fields'
  | 'divider'
  | 'info'

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox'
export type Width = 'full' | 'half' | 'third'
export type Zone = 'main' | 'side'
export type SideWidth = 'narrow' | 'default' | 'wide'
export type Tone = 'neutral' | 'info' | 'warning' | 'success'
export type Spacing = 'small' | 'medium' | 'large'

export interface CustomFieldDef {
  key: string
  label: string
  type: FieldType
  placeholder: string
  help_text: string
  required: boolean
  default_value: string | null
  options: string[]
  visible: boolean
  width: Width
  show_on_pdf: boolean
}

export interface FormBlock {
  id: string
  type: BlockType
  title: string | null
  description: string | null
  visible: boolean
  zone: Zone
  width: Width
  options: Record<string, boolean>
  fields: CustomFieldDef[]
  text: string | null
  tone: Tone
  spacing: Spacing
  show_line: boolean
}

export interface InvoiceFormLayout {
  version: 1
  side_width: SideWidth
  blocks: FormBlock[]
}

export const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'select', label: 'Dropdown' },
  { value: 'checkbox', label: 'Checkbox' },
]

export const WIDTHS: { value: Width; label: string }[] = [
  { value: 'full', label: 'Full width' },
  { value: 'half', label: 'Half width' },
  { value: 'third', label: 'One third' },
]

export const LIMITS = {
  blocks: 40,
  fieldsPerBlock: 30,
  fieldsTotal: 80,
  selectOptions: 50,
  blockTitle: 80,
  blockDescription: 240,
  infoText: 1000,
  fieldLabel: 60,
  placeholder: 100,
  helpText: 200,
  defaultValue: 500,
  optionLength: 60,
  textValue: 255,
  textareaValue: 2000,
} as const

interface BlockOptionSpec {
  key: string
  label: string
  default: boolean
}

interface BlockSpec {
  label: string
  /** Shown in the block library */
  summary: string
  defaultTitle: string
  defaultDescription: string
  /** Needed to create a valid invoice: can be moved, renamed, resized or collapsed, never removed */
  core: boolean
  /** May appear more than once (and can be duplicated) */
  multi: boolean
  holdsFields: boolean
  defaultZone: Zone
  options: BlockOptionSpec[]
  presetFields?: () => Omit<CustomFieldDef, 'key'>[]
}

const field = (label: string, type: FieldType, extra: Partial<CustomFieldDef> = {}): Omit<CustomFieldDef, 'key'> => ({
  label,
  type,
  placeholder: '',
  help_text: '',
  required: false,
  default_value: null,
  options: [],
  visible: true,
  width: 'half',
  show_on_pdf: true,
  ...extra,
})

/** Ready-made fields offered in the field editor ("Add a common field"). */
export const SUGGESTED_FIELDS: Omit<CustomFieldDef, 'key'>[] = [
  field('PO number', 'text', { placeholder: 'Customer purchase order no.' }),
  field('Delivery date', 'date'),
  field('Vehicle number', 'text', { placeholder: 'e.g. TS 09 AB 1234' }),
  field('Salesperson', 'text'),
  field('Transport name', 'text'),
  field('E-way bill number', 'text'),
  field('Customer reference', 'text'),
  field('Internal remarks', 'textarea', { width: 'full', show_on_pdf: false, help_text: 'Not printed on the invoice.' }),
]

export const BLOCK_SPECS: Record<BlockType, BlockSpec> = {
  customer: {
    label: 'Customer details',
    summary: 'Shop name, area, invoice date and reference.',
    defaultTitle: 'Customer',
    defaultDescription: 'Start typing to pick an existing customer, or enter a new shop name.',
    core: true,
    multi: false,
    holdsFields: false,
    defaultZone: 'main',
    options: [
      { key: 'show_area', label: 'Area / location', default: true },
      { key: 'show_invoice_date', label: 'Invoice date', default: true },
      { key: 'show_notes', label: 'Notes / reference', default: true },
    ],
  },
  suggestions: {
    label: 'Suggested products for customer',
    summary: 'Products the selected customer buys often.',
    defaultTitle: 'Suggested for this customer',
    defaultDescription: '',
    core: false,
    multi: false,
    holdsFields: false,
    defaultZone: 'main',
    options: [],
  },
  add_product: {
    label: 'Add product row',
    summary: 'Pick a product, quantity and price.',
    defaultTitle: 'Add products',
    defaultDescription: 'Pick a product, set quantity and price, then press Enter or Add.',
    core: true,
    multi: false,
    holdsFields: false,
    defaultZone: 'main',
    options: [{ key: 'show_keyboard_hint', label: 'Keyboard hint', default: true }],
  },
  line_items: {
    label: 'Invoice product list',
    summary: 'Products on the invoice with quantity, price and amount.',
    defaultTitle: 'Products on this invoice',
    defaultDescription: '',
    core: true,
    multi: false,
    holdsFields: false,
    defaultZone: 'main',
    options: [
      { key: 'show_sku', label: 'Product code (SKU)', default: true },
      { key: 'show_qty_stepper', label: '+ / − quantity buttons', default: true },
    ],
  },
  extra_charges: {
    label: 'Extra charges',
    summary: 'Transport, delivery or packing added to the bill.',
    defaultTitle: 'Extra charges',
    defaultDescription: '',
    core: false,
    multi: false,
    holdsFields: false,
    defaultZone: 'main',
    options: [],
  },
  notes: {
    label: 'Notes and reference',
    summary: 'A note or order reference, in its own block.',
    defaultTitle: 'Notes and reference',
    defaultDescription: 'Internal remark or order reference.',
    core: false,
    multi: false,
    holdsFields: false,
    defaultZone: 'main',
    options: [],
  },
  invoice_type: {
    label: 'Invoice type',
    summary: 'Current bill only, or all bills with history.',
    defaultTitle: 'Invoice type',
    defaultDescription: '',
    core: false,
    multi: false,
    holdsFields: false,
    defaultZone: 'side',
    options: [],
  },
  summary: {
    label: 'Invoice summary',
    summary: 'Products total, extra charges, GST and grand total.',
    defaultTitle: 'Invoice summary',
    defaultDescription: '',
    core: true,
    multi: false,
    holdsFields: false,
    defaultZone: 'side',
    options: [
      { key: 'show_line_count', label: 'Line and quantity count', default: true },
      { key: 'show_gst_row', label: 'GST row', default: true },
      { key: 'show_shortcut_hint', label: 'Ctrl+S hint', default: true },
    ],
  },
  payment: {
    label: 'Payment details',
    summary: 'Payment mode, due date and reference.',
    defaultTitle: 'Payment details',
    defaultDescription: 'For reference on the invoice. Record payments from the Invoices page.',
    core: false,
    multi: false,
    holdsFields: true,
    defaultZone: 'main',
    options: [],
    presetFields: () => [
      field('Payment mode', 'select', { options: ['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Credit'] }),
      field('Payment due date', 'date'),
      field('Payment reference', 'text', { placeholder: 'UTR / cheque no.', width: 'full' }),
    ],
  },
  delivery: {
    label: 'Delivery / shipping details',
    summary: 'Delivery date, vehicle, transport and e-way bill.',
    defaultTitle: 'Delivery details',
    defaultDescription: '',
    core: false,
    multi: false,
    holdsFields: true,
    defaultZone: 'main',
    options: [],
    presetFields: () => [
      field('Delivery date', 'date'),
      field('Vehicle number', 'text', { placeholder: 'e.g. TS 09 AB 1234' }),
      field('Transport name', 'text'),
      field('E-way bill number', 'text'),
      field('Delivery address', 'textarea', { width: 'full' }),
    ],
  },
  discount: {
    label: 'Discount details',
    summary: 'Discount scheme and note, for reference.',
    defaultTitle: 'Discount details',
    defaultDescription: 'For reference only. Prices on the product list decide the total.',
    core: false,
    multi: false,
    holdsFields: true,
    defaultZone: 'main',
    options: [],
    presetFields: () => [
      field('Discount scheme', 'select', { options: ['Trade discount', 'Cash discount', 'Seasonal offer', 'Special price'] }),
      field('Discount note', 'text'),
    ],
  },
  terms: {
    label: 'Terms / remarks',
    summary: 'Your business terms and a remarks box.',
    defaultTitle: 'Terms and remarks',
    defaultDescription: '',
    core: false,
    multi: false,
    holdsFields: true,
    defaultZone: 'main',
    options: [{ key: 'show_business_terms', label: 'Business terms from Settings', default: true }],
    presetFields: () => [field('Remarks', 'textarea', { width: 'full' })],
  },
  custom_fields: {
    label: 'Custom fields',
    summary: 'Your own fields: text, numbers, dates, dropdowns, checkboxes.',
    defaultTitle: 'More details',
    defaultDescription: '',
    core: false,
    multi: true,
    holdsFields: true,
    defaultZone: 'main',
    options: [],
    presetFields: () => [field('PO number', 'text', { placeholder: 'Customer purchase order no.' })],
  },
  divider: {
    label: 'Divider / spacer',
    summary: 'A line or empty space between blocks.',
    defaultTitle: '',
    defaultDescription: '',
    core: false,
    multi: true,
    holdsFields: false,
    defaultZone: 'main',
    options: [],
  },
  info: {
    label: 'Information / text',
    summary: 'A note for whoever fills in the invoice.',
    defaultTitle: 'Note',
    defaultDescription: '',
    core: false,
    multi: true,
    holdsFields: false,
    defaultZone: 'main',
    options: [],
  },
}

export const BLOCK_TYPES = Object.keys(BLOCK_SPECS) as BlockType[]
export const CORE_BLOCK_TYPES = BLOCK_TYPES.filter((t) => BLOCK_SPECS[t].core)

export const isBlockType = (t: unknown): t is BlockType => typeof t === 'string' && t in BLOCK_SPECS

export const blockTitle = (b: FormBlock): string => b.title || BLOCK_SPECS[b.type].defaultTitle || BLOCK_SPECS[b.type].label
export const blockDescription = (b: FormBlock): string =>
  b.description === null ? BLOCK_SPECS[b.type].defaultDescription : b.description

export const blockOption = (b: FormBlock, key: string): boolean => {
  if (key in b.options) return b.options[key]
  const spec = BLOCK_SPECS[b.type].options.find((o) => o.key === key)
  return spec ? spec.default : true
}

const baseBlock = (id: string, type: BlockType, zone?: Zone): FormBlock => ({
  id,
  type,
  title: null,
  description: null,
  visible: true,
  zone: zone ?? BLOCK_SPECS[type].defaultZone,
  width: 'full',
  options: {},
  fields: [],
  text: null,
  tone: 'neutral',
  spacing: 'medium',
  show_line: true,
})

/** The page as it was before it could be customised. Users get it until they or an admin save another. */
export const DEFAULT_LAYOUT: InvoiceFormLayout = {
  version: 1,
  side_width: 'default',
  blocks: [
    baseBlock('customer', 'customer', 'main'),
    baseBlock('suggestions', 'suggestions', 'main'),
    baseBlock('add_product', 'add_product', 'main'),
    baseBlock('line_items', 'line_items', 'main'),
    baseBlock('extra_charges', 'extra_charges', 'main'),
    baseBlock('summary', 'summary', 'side'),
    baseBlock('invoice_type', 'invoice_type', 'side'),
  ],
}

export const cloneLayout = (l: InvoiceFormLayout): InvoiceFormLayout => JSON.parse(JSON.stringify(l))

// ---- Text cleaning (same as the server) ---------------------------------------------------------

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g
export const cleanLine = (v: string) => v.replace(CONTROL_CHARS, '').replace(/[\r\n\t]+/g, ' ').trim()
export const cleanMultiline = (v: string) => v.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim()

// ---- Ids and keys ---------------------------------------------------------------------------------

const randomSuffix = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0')

export const makeBlockId = (type: BlockType, taken: Set<string>): string => {
  let id = `${type.replace(/_/g, '-')}-${randomSuffix()}`
  while (taken.has(id)) id = `${type.replace(/_/g, '-')}-${randomSuffix()}`
  return id
}

/**
 * Field keys are made from the label plus a random suffix ("po_number_k3f9"), so fields made by
 * different users never share a key by accident and overwrite each other's values.
 */
export const makeFieldKey = (label: string, taken: Set<string>): string => {
  let base = label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36)
  if (!/^[a-z]/.test(base)) base = `field${base ? `_${base}` : ''}`.slice(0, 36)
  let key = `${base}_${randomSuffix()}`
  while (taken.has(key)) key = `${base}_${randomSuffix()}`
  return key
}

export const allFieldKeys = (l: InvoiceFormLayout): Set<string> => new Set(l.blocks.flatMap((b) => b.fields.map((f) => f.key)))

export const newField = (preset: Omit<CustomFieldDef, 'key'>, taken: Set<string>): CustomFieldDef => ({
  ...JSON.parse(JSON.stringify(preset)),
  key: makeFieldKey(preset.label, taken),
})

// ---- Normalising data from the server or older versions ------------------------------------------

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback)

const normaliseField = (raw: any): CustomFieldDef | null => {
  if (!raw || typeof raw !== 'object' || typeof raw.key !== 'string') return null
  return {
    key: raw.key,
    label: str(raw.label),
    type: oneOf(raw.type, ['text', 'textarea', 'number', 'date', 'select', 'checkbox'] as const, 'text'),
    placeholder: str(raw.placeholder),
    help_text: str(raw.help_text),
    required: bool(raw.required, false),
    default_value: strOrNull(raw.default_value),
    options: Array.isArray(raw.options) ? raw.options.filter((o: unknown): o is string => typeof o === 'string') : [],
    visible: bool(raw.visible, true),
    width: oneOf(raw.width, ['full', 'half', 'third'] as const, 'full'),
    show_on_pdf: bool(raw.show_on_pdf, true),
  }
}

/**
 * Turn any stored layout into a complete one: unknown block types are dropped, missing settings
 * get their defaults, and any missing core block is put back (so the form can always create an
 * invoice). Null or unusable input gives the built-in layout.
 */
export function normaliseLayout(raw: unknown): InvoiceFormLayout {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as any).blocks)) return cloneLayout(DEFAULT_LAYOUT)
  const r = raw as any
  const seen = new Set<string>()
  const counts: Partial<Record<BlockType, number>> = {}
  const blocks: FormBlock[] = []
  for (const b of r.blocks) {
    if (!b || typeof b !== 'object' || !isBlockType(b.type) || typeof b.id !== 'string' || seen.has(b.id)) continue
    const type = b.type as BlockType
    if ((counts[type] ?? 0) > 0 && !BLOCK_SPECS[type].multi) continue
    counts[type] = (counts[type] ?? 0) + 1
    seen.add(b.id)
    const options: Record<string, boolean> = {}
    if (b.options && typeof b.options === 'object') {
      for (const o of BLOCK_SPECS[type].options) if (typeof b.options[o.key] === 'boolean') options[o.key] = b.options[o.key]
    }
    blocks.push({
      ...baseBlock(b.id, type),
      title: strOrNull(b.title),
      description: strOrNull(b.description),
      visible: bool(b.visible, true),
      zone: oneOf(b.zone, ['main', 'side'] as const, BLOCK_SPECS[type].defaultZone),
      width: oneOf(b.width, ['full', 'half', 'third'] as const, 'full'),
      options,
      fields: BLOCK_SPECS[type].holdsFields && Array.isArray(b.fields)
        ? (b.fields.map(normaliseField).filter(Boolean) as CustomFieldDef[])
        : [],
      text: strOrNull(b.text),
      tone: oneOf(b.tone, ['neutral', 'info', 'warning', 'success'] as const, 'neutral'),
      spacing: oneOf(b.spacing, ['small', 'medium', 'large'] as const, 'medium'),
      show_line: bool(b.show_line, true),
    })
  }
  for (const core of CORE_BLOCK_TYPES) {
    if (!counts[core]) {
      const def = DEFAULT_LAYOUT.blocks.find((b) => b.type === core)!
      blocks.push({ ...JSON.parse(JSON.stringify(def)), id: seen.has(def.id) ? makeBlockId(core, seen) : def.id })
    }
  }
  return { version: 1, side_width: oneOf(r.side_width, ['narrow', 'default', 'wide'] as const, 'default'), blocks }
}

/** Stable comparison of two layouts (after normalising). */
export const sameLayout = (a: InvoiceFormLayout | null, b: InvoiceFormLayout | null): boolean =>
  JSON.stringify(normaliseLayout(a)) === JSON.stringify(normaliseLayout(b))

// ---- Field values (same rules as the server) ------------------------------------------------------

export type FieldValue = string

/** Check one value. Returns the cleaned value (null = no value) or an error sentence fragment. */
export function checkFieldValue(f: CustomFieldDef, raw: string | boolean | null | undefined): { value: string | null; error?: string } {
  if (raw === null || raw === undefined) return { value: null }
  if (f.type === 'checkbox') {
    const ticked = raw === true || (typeof raw === 'string' && raw.trim().toLowerCase() === 'true')
    if (typeof raw === 'string' && !['true', 'false', ''].includes(raw.trim().toLowerCase())) {
      return { value: null, error: 'must be ticked or not ticked' }
    }
    return { value: ticked ? 'true' : null }
  }
  if (typeof raw === 'boolean') return { value: null, error: 'must be text, not true/false' }
  if (f.type === 'textarea') {
    const t = cleanMultiline(raw)
    if (t.length > LIMITS.textareaValue) return { value: null, error: `must be at most ${LIMITS.textareaValue} characters` }
    return { value: t || null }
  }
  const t = cleanLine(raw)
  if (!t) return { value: null }
  switch (f.type) {
    case 'text':
      return t.length > LIMITS.textValue ? { value: null, error: `must be at most ${LIMITS.textValue} characters` } : { value: t }
    case 'number': {
      const plain = t.replace(/,/g, '')
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(plain) || t.length > 30) return { value: null, error: 'must be a number' }
      const n = Number(plain)
      if (!Number.isFinite(n)) return { value: null, error: 'must be a number' }
      if (Math.abs(n) >= 1e12) return { value: null, error: 'is too large' }
      return { value: plain }
    }
    case 'date': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
      const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null
      if (!m || !d || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
        return { value: null, error: 'must be a date (YYYY-MM-DD)' }
      }
      if (+m[1] < 1900 || +m[1] > 2100) return { value: null, error: 'must be a date between 1900 and 2100' }
      return { value: t }
    }
    case 'select':
      return f.options.includes(t) ? { value: t } : { value: null, error: 'must be one of the listed options' }
    default:
      return { value: null, error: 'has an unknown field type' }
  }
}

// ---- Layout checks --------------------------------------------------------------------------------

/** Problems that stop a layout from being saved (the server refuses the same ones). */
export function validateLayout(l: InvoiceFormLayout): string[] {
  const errors: string[] = []
  if (l.blocks.length === 0) errors.push('The form needs at least one block.')
  if (l.blocks.length > LIMITS.blocks) errors.push(`A form can have at most ${LIMITS.blocks} blocks.`)
  const ids = new Set<string>()
  const counts: Partial<Record<BlockType, number>> = {}
  const keys = new Map<string, number>()
  let totalFields = 0
  for (const b of l.blocks) {
    const name = blockTitle(b)
    if (ids.has(b.id)) errors.push(`Two blocks share the id "${b.id}".`)
    ids.add(b.id)
    counts[b.type] = (counts[b.type] ?? 0) + 1
    if ((b.title ?? '').length > LIMITS.blockTitle) errors.push(`The title of "${name.slice(0, 20)}…" is too long.`)
    if ((b.description ?? '').length > LIMITS.blockDescription) errors.push(`The description of "${name}" is too long.`)
    if ((b.text ?? '').length > LIMITS.infoText) errors.push(`The text of "${name}" is too long (at most ${LIMITS.infoText} characters).`)
    if (b.fields.length > LIMITS.fieldsPerBlock) errors.push(`"${name}" can hold at most ${LIMITS.fieldsPerBlock} fields.`)
    totalFields += b.fields.length
    for (const f of b.fields) {
      keys.set(f.key, (keys.get(f.key) ?? 0) + 1)
      const label = cleanLine(f.label)
      if (!label) errors.push(`A field in "${name}" needs a label.`)
      else if (label.length > LIMITS.fieldLabel) errors.push(`The label "${label.slice(0, 20)}…" is too long.`)
      if (f.placeholder.length > LIMITS.placeholder) errors.push(`The placeholder of "${label}" is too long.`)
      if (f.help_text.length > LIMITS.helpText) errors.push(`The help text of "${label}" is too long.`)
      if (f.type === 'select') {
        if (f.options.length === 0) errors.push(`The dropdown "${label}" needs at least one option.`)
        if (f.options.length > LIMITS.selectOptions) errors.push(`The dropdown "${label}" can have at most ${LIMITS.selectOptions} options.`)
        if (new Set(f.options.map((o) => o.toLowerCase())).size !== f.options.length) {
          errors.push(`The options of "${label}" must be different from each other.`)
        }
        if (f.options.some((o) => !cleanLine(o) || o.length > LIMITS.optionLength)) {
          errors.push(`Each option of "${label}" needs 1 to ${LIMITS.optionLength} characters.`)
        }
      }
      if (f.default_value) {
        if (f.default_value.length > LIMITS.defaultValue) errors.push(`The default value of "${label}" is too long.`)
        const check = checkFieldValue(f, f.default_value)
        if (check.error) errors.push(`Default value of "${label}" ${check.error}.`)
      }
    }
  }
  if (totalFields > LIMITS.fieldsTotal) errors.push(`A form can have at most ${LIMITS.fieldsTotal} custom fields.`)
  for (const [t, n] of Object.entries(counts)) {
    if (n! > 1 && !BLOCK_SPECS[t as BlockType].multi) errors.push(`"${BLOCK_SPECS[t as BlockType].label}" can appear only once.`)
  }
  for (const core of CORE_BLOCK_TYPES) {
    if (!counts[core]) errors.push(`"${BLOCK_SPECS[core].label}" is needed to create an invoice and cannot be removed.`)
  }
  for (const [k, n] of keys) if (n > 1) errors.push(`Two fields share the key "${k}".`)
  return errors
}

/** Warnings about required blocks that are hidden or not where the built-in layout puts them. */
export function coreBlockWarnings(l: InvoiceFormLayout): { hidden: FormBlock[]; moved: FormBlock[] } {
  const hidden = l.blocks.filter((b) => BLOCK_SPECS[b.type].core && !b.visible)
  const defaultOrder = DEFAULT_LAYOUT.blocks.filter((b) => BLOCK_SPECS[b.type].core).map((b) => b.type)
  const core = l.blocks.filter((b) => BLOCK_SPECS[b.type].core)
  const moved = core.filter((b, i) => b.type !== defaultOrder[i] || b.zone !== BLOCK_SPECS[b.type].defaultZone)
  return { hidden, moved }
}

/** Fields shown on the form: their block and the field are both visible. */
export const activeFields = (l: InvoiceFormLayout): CustomFieldDef[] =>
  l.blocks.filter((b) => b.visible).flatMap((b) => b.fields.filter((f) => f.visible))

// ---- Editing operations (all return a new layout) -------------------------------------------------

export function moveBlock(l: InvoiceFormLayout, id: string, zone: Zone, beforeId: string | null): InvoiceFormLayout {
  const block = l.blocks.find((b) => b.id === id)
  if (!block || id === beforeId) return l
  const rest = l.blocks.filter((b) => b.id !== id)
  const moved = { ...block, zone }
  let index: number
  if (beforeId) {
    index = rest.findIndex((b) => b.id === beforeId)
    if (index < 0) index = rest.length
  } else {
    // end of the zone: after its last block
    const lastInZone = rest.map((b) => b.zone).lastIndexOf(zone)
    index = lastInZone < 0 ? rest.length : lastInZone + 1
  }
  rest.splice(index, 0, moved)
  return { ...l, blocks: rest }
}

/** Move a block one place up (-1) or down (+1) among the blocks of its own column. */
export function shiftBlock(l: InvoiceFormLayout, id: string, delta: -1 | 1): InvoiceFormLayout {
  const block = l.blocks.find((b) => b.id === id)
  if (!block) return l
  const zoneIds = l.blocks.filter((b) => b.zone === block.zone).map((b) => b.id)
  const pos = zoneIds.indexOf(id)
  const target = pos + delta
  if (target < 0 || target >= zoneIds.length) return l
  if (delta < 0) return moveBlock(l, id, block.zone, zoneIds[target])
  return moveBlock(l, id, block.zone, target + 1 < zoneIds.length ? zoneIds[target + 1] : null)
}

export function updateBlock(l: InvoiceFormLayout, id: string, patch: Partial<FormBlock>): InvoiceFormLayout {
  return { ...l, blocks: l.blocks.map((b) => (b.id === id ? { ...b, ...patch, id: b.id, type: b.type } : b)) }
}

export function canAddBlock(l: InvoiceFormLayout, type: BlockType): boolean {
  return BLOCK_SPECS[type].multi || !l.blocks.some((b) => b.type === type)
}

export function addBlock(l: InvoiceFormLayout, type: BlockType): { layout: InvoiceFormLayout; id: string } {
  if (!canAddBlock(l, type)) return { layout: l, id: '' }
  const ids = new Set(l.blocks.map((b) => b.id))
  const id = makeBlockId(type, ids)
  const keys = allFieldKeys(l)
  const block = baseBlock(id, type)
  const preset = BLOCK_SPECS[type].presetFields?.() ?? []
  for (const p of preset) {
    const f = newField(p, keys)
    keys.add(f.key)
    block.fields.push(f)
  }
  if (type === 'info') block.text = 'Write a note for whoever fills in the invoice.'
  if (type === 'divider') block.title = null
  return { layout: moveBlock({ ...l, blocks: [...l.blocks, block] }, id, block.zone, null), id }
}

/** Copy a block (only types that may appear more than once). The copy's fields get new keys. */
export function duplicateBlock(l: InvoiceFormLayout, id: string): { layout: InvoiceFormLayout; id: string } {
  const src = l.blocks.find((b) => b.id === id)
  if (!src || !BLOCK_SPECS[src.type].multi) return { layout: l, id: '' }
  const ids = new Set(l.blocks.map((b) => b.id))
  const keys = allFieldKeys(l)
  const copy: FormBlock = JSON.parse(JSON.stringify(src))
  copy.id = makeBlockId(src.type, ids)
  if (src.type !== 'divider') copy.title = `${blockTitle(src)} (copy)`.slice(0, LIMITS.blockTitle)
  copy.fields = copy.fields.map((f) => {
    const key = makeFieldKey(f.label, keys)
    keys.add(key)
    return { ...f, key }
  })
  const index = l.blocks.findIndex((b) => b.id === id)
  const blocks = [...l.blocks]
  blocks.splice(index + 1, 0, copy)
  return { layout: { ...l, blocks }, id: copy.id }
}

export function removeBlock(l: InvoiceFormLayout, id: string): InvoiceFormLayout {
  const b = l.blocks.find((x) => x.id === id)
  if (!b || BLOCK_SPECS[b.type].core) return l
  return { ...l, blocks: l.blocks.filter((x) => x.id !== id) }
}

/** Clean every text in the layout the same way the server does, before saving. */
export function cleanLayoutForSave(l: InvoiceFormLayout): InvoiceFormLayout {
  return {
    ...l,
    blocks: l.blocks.map((b) => ({
      ...b,
      title: b.title !== null && cleanLine(b.title) ? cleanLine(b.title) : null,
      description: b.description === null ? null : cleanLine(b.description),
      text: b.text === null ? null : cleanMultiline(b.text),
      fields: b.fields.map((f) => ({
        ...f,
        label: cleanLine(f.label),
        placeholder: cleanLine(f.placeholder),
        help_text: cleanLine(f.help_text),
        options: f.type === 'select' ? f.options.map(cleanLine).filter(Boolean) : [],
        default_value: f.default_value && checkFieldValue(f, f.default_value).value !== null ? f.default_value : null,
      })),
    })),
  }
}
