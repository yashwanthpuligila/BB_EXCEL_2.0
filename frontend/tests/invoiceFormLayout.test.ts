/**
 * Layout rules of the customisable Create Invoice form (src/lib/invoiceForm/layout.ts).
 * Run with `npm test` (Node's built-in test runner; no extra dependencies).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_LAYOUT,
  BLOCK_SPECS,
  CORE_BLOCK_TYPES,
  activeFields,
  addBlock,
  checkFieldValue,
  cleanLayoutForSave,
  cloneLayout,
  coreBlockWarnings,
  duplicateBlock,
  makeFieldKey,
  moveBlock,
  normaliseLayout,
  removeBlock,
  sameLayout,
  shiftBlock,
  updateBlock,
  validateLayout,
} from '../src/lib/invoiceForm/layout.ts'
import type { CustomFieldDef, InvoiceFormLayout } from '../src/lib/invoiceForm/layout.ts'

const ids = (l: InvoiceFormLayout) => l.blocks.map((b) => b.id)
const field = (extra: Partial<CustomFieldDef>): CustomFieldDef => ({
  key: 'po_number_k3f9',
  label: 'PO number',
  type: 'text',
  placeholder: '',
  help_text: '',
  required: false,
  default_value: null,
  options: [],
  visible: true,
  width: 'full',
  show_on_pdf: true,
  ...extra,
})

test('the built-in layout is the original page and is valid', () => {
  assert.deepEqual(ids(DEFAULT_LAYOUT), ['customer', 'suggestions', 'add_product', 'line_items', 'extra_charges', 'summary', 'invoice_type'])
  assert.deepEqual(validateLayout(DEFAULT_LAYOUT), [])
  assert.deepEqual(coreBlockWarnings(DEFAULT_LAYOUT), { hidden: [], moved: [] })
  assert.ok(DEFAULT_LAYOUT.blocks.every((b) => b.visible && b.width === 'full'))
})

test('no stored layout, or an unusable one, gives the built-in layout', () => {
  assert.ok(sameLayout(normaliseLayout(null), DEFAULT_LAYOUT))
  assert.ok(sameLayout(normaliseLayout({ blocks: 'nope' }), DEFAULT_LAYOUT))
})

test('normalising drops unknown blocks and restores missing core blocks', () => {
  const l = normaliseLayout({
    blocks: [
      { id: 'x', type: 'html', text: '<script>' },
      { id: 'summary', type: 'summary', zone: 'side', width: 'half', options: { show_gst_row: false, onload: true } },
      { id: 'summary2', type: 'summary' },
    ],
  })
  assert.ok(!l.blocks.some((b) => (b.type as string) === 'html'))
  assert.equal(l.blocks.filter((b) => b.type === 'summary').length, 1)
  assert.deepEqual(l.blocks[0].options, { show_gst_row: false })
  for (const core of CORE_BLOCK_TYPES) assert.ok(l.blocks.some((b) => b.type === core), core)
  assert.deepEqual(validateLayout(l), [])
})

test('drag and drop moves a block before another one, across columns', () => {
  const l = moveBlock(DEFAULT_LAYOUT, 'invoice_type', 'main', 'customer')
  assert.equal(l.blocks[0].id, 'invoice_type')
  assert.equal(l.blocks[0].zone, 'main')
  assert.equal(l.blocks.length, DEFAULT_LAYOUT.blocks.length)
  // dropping on the end of a column puts it after that column's last block
  const back = moveBlock(l, 'invoice_type', 'side', null)
  assert.deepEqual(ids(back), ids(DEFAULT_LAYOUT))
  // the original is untouched
  assert.equal(DEFAULT_LAYOUT.blocks[0].id, 'customer')
})

test('move up / down stays inside the block column', () => {
  let l = shiftBlock(DEFAULT_LAYOUT, 'add_product', -1)
  assert.deepEqual(ids(l).slice(0, 3), ['customer', 'add_product', 'suggestions'])
  l = shiftBlock(l, 'customer', -1) // already first
  assert.equal(l.blocks[0].id, 'customer')
  l = shiftBlock(DEFAULT_LAYOUT, 'summary', 1)
  assert.deepEqual(ids(l).slice(-2), ['invoice_type', 'summary'])
  l = shiftBlock(l, 'summary', 1) // already last in its column
  assert.deepEqual(ids(l).slice(-2), ['invoice_type', 'summary'])
  l = shiftBlock(DEFAULT_LAYOUT, 'extra_charges', 1) // last in main column: does not jump into the side column
  assert.deepEqual(ids(l), ids(DEFAULT_LAYOUT))
})

test('core blocks cannot be removed; optional ones can', () => {
  for (const core of CORE_BLOCK_TYPES) {
    const id = DEFAULT_LAYOUT.blocks.find((b) => b.type === core)!.id
    assert.deepEqual(ids(removeBlock(DEFAULT_LAYOUT, id)), ids(DEFAULT_LAYOUT))
  }
  assert.ok(!ids(removeBlock(DEFAULT_LAYOUT, 'suggestions')).includes('suggestions'))
  const broken = { ...DEFAULT_LAYOUT, blocks: DEFAULT_LAYOUT.blocks.filter((b) => b.type !== 'summary') }
  assert.ok(validateLayout(broken).some((e) => e.includes('Invoice summary')))
})

test('hidden or moved core blocks are reported', () => {
  let l = updateBlock(DEFAULT_LAYOUT, 'customer', { visible: false })
  assert.deepEqual(coreBlockWarnings(l).hidden.map((b) => b.id), ['customer'])
  l = moveBlock(DEFAULT_LAYOUT, 'summary', 'main', 'customer')
  assert.ok(coreBlockWarnings(l).moved.some((b) => b.id === 'summary'))
})

test('single-use blocks are added once, multi-use blocks many times, with preset fields', () => {
  assert.equal(addBlock(DEFAULT_LAYOUT, 'suggestions').id, '')
  const { layout, id } = addBlock(DEFAULT_LAYOUT, 'delivery')
  const block = layout.blocks.find((b) => b.id === id)!
  assert.ok(block.fields.some((f) => f.label === 'Vehicle number'))
  assert.equal(addBlock(layout, 'delivery').id, '')
  // added at the end of its column
  assert.equal(layout.blocks.filter((b) => b.zone === 'main').at(-1)!.id, id)

  let l = DEFAULT_LAYOUT
  for (let i = 0; i < 3; i++) l = addBlock(l, 'custom_fields').layout
  assert.equal(l.blocks.filter((b) => b.type === 'custom_fields').length, 3)
  assert.deepEqual(validateLayout(l), [])
})

test('duplicating a custom block gives its fields new keys', () => {
  const { layout, id } = addBlock(DEFAULT_LAYOUT, 'custom_fields')
  const dup = duplicateBlock(layout, id)
  const [a, b] = [dup.layout.blocks.find((x) => x.id === id)!, dup.layout.blocks.find((x) => x.id === dup.id)!]
  assert.equal(dup.layout.blocks.indexOf(b), dup.layout.blocks.indexOf(a) + 1)
  assert.notEqual(a.fields[0].key, b.fields[0].key)
  assert.match(b.title!, /\(copy\)$/)
  assert.deepEqual(validateLayout(dup.layout), [])
  assert.equal(duplicateBlock(DEFAULT_LAYOUT, 'customer').id, '') // built-in blocks are not duplicated
})

test('field keys are readable, safe and unique', () => {
  const taken = new Set<string>()
  const k1 = makeFieldKey('PO number', taken)
  assert.match(k1, /^po_number_[a-z0-9]{4}$/)
  taken.add(k1)
  assert.notEqual(makeFieldKey('PO number', taken), k1)
  assert.match(makeFieldKey('123 <script>', taken), /^field_123_script_[a-z0-9]{4}$/)
  assert.match(makeFieldKey('ई-वे बिल', taken), /^field_[a-z0-9]{4}$/)
})

test('layout validation catches duplicate keys, empty dropdowns and bad defaults', () => {
  const l = cloneLayout(DEFAULT_LAYOUT)
  l.blocks.push({ ...l.blocks[0], id: 'cf', type: 'custom_fields', fields: [field({}), field({})] })
  assert.ok(validateLayout(l).some((e) => e.includes('share the key')))
  l.blocks[l.blocks.length - 1].fields = [field({ type: 'select', options: [] })]
  assert.ok(validateLayout(l).some((e) => e.includes('at least one option')))
  l.blocks[l.blocks.length - 1].fields = [field({ type: 'number', default_value: 'abc' })]
  assert.ok(validateLayout(l).some((e) => e.includes('must be a number')))
  l.blocks[l.blocks.length - 1].fields = [field({ label: '   ' })]
  assert.ok(validateLayout(l).some((e) => e.includes('needs a label')))
})

test('custom field values are checked like the server does', () => {
  assert.deepEqual(checkFieldValue(field({}), '  PO-1 '), { value: 'PO-1' })
  assert.deepEqual(checkFieldValue(field({}), '   '), { value: null })
  assert.ok(checkFieldValue(field({}), 'x'.repeat(256)).error)
  assert.deepEqual(checkFieldValue(field({ type: 'number' }), '1,250.50'), { value: '1250.50' })
  assert.ok(checkFieldValue(field({ type: 'number' }), 'twelve').error)
  assert.ok(checkFieldValue(field({ type: 'number' }), 'NaN').error)
  assert.ok(checkFieldValue(field({ type: 'number' }), '1e15').error)
  assert.deepEqual(checkFieldValue(field({ type: 'date' }), '2026-12-24'), { value: '2026-12-24' })
  assert.ok(checkFieldValue(field({ type: 'date' }), '2026-02-30').error)
  assert.ok(checkFieldValue(field({ type: 'date' }), '24/12/2026').error)
  assert.deepEqual(checkFieldValue(field({ type: 'select', options: ['A', 'B'] }), 'B'), { value: 'B' })
  assert.ok(checkFieldValue(field({ type: 'select', options: ['A', 'B'] }), 'C').error)
  assert.deepEqual(checkFieldValue(field({ type: 'checkbox' }), true), { value: 'true' })
  assert.deepEqual(checkFieldValue(field({ type: 'checkbox' }), false), { value: null })
  assert.deepEqual(checkFieldValue(field({ type: 'textarea' }), 'a\r\nb\u0007'), { value: 'a\nb' })
})

test('only fields in visible blocks that are themselves visible are active', () => {
  const l = cloneLayout(DEFAULT_LAYOUT)
  l.blocks.push({ ...l.blocks[0], id: 'a', type: 'custom_fields', fields: [field({ key: 'a_1111' }), field({ key: 'b_1111', visible: false })] })
  l.blocks.push({ ...l.blocks[0], id: 'b', type: 'custom_fields', visible: false, fields: [field({ key: 'c_1111' })] })
  assert.deepEqual(activeFields(l).map((f) => f.key), ['a_1111'])
})

test('saving cleans text and drops options from non-dropdown fields', () => {
  const l = cloneLayout(DEFAULT_LAYOUT)
  l.blocks[0].title = '  Buyer\n'
  l.blocks[1].title = '   '
  l.blocks.push({ ...l.blocks[0], id: 'cf', type: 'custom_fields', title: null, fields: [field({ label: ' PO\tno ', options: ['x'] })] })
  const clean = cleanLayoutForSave(l)
  assert.equal(clean.blocks[0].title, 'Buyer')
  assert.equal(clean.blocks[1].title, null)
  assert.equal(clean.blocks.at(-1)!.fields[0].label, 'PO no')
  assert.deepEqual(clean.blocks.at(-1)!.fields[0].options, [])
})

test('every block type in the library has a label and description', () => {
  for (const [type, spec] of Object.entries(BLOCK_SPECS)) {
    assert.ok(spec.label && spec.summary, type)
  }
})
