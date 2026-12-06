/**
 * Checks for customer and product details typed on the Create Invoice screen
 * (src/lib/parties.ts). Run with `npm test`.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  INDIAN_STATES,
  customerDetailsErrors,
  customerDetailsPayload,
  emailError,
  emptyCustomerDetails,
  emptyProductDetails,
  gstRateError,
  gstinError,
  hsnError,
  nameKey,
  phoneError,
  phoneKey,
  productDetailsErrors,
  productDetailsPayload,
  skuError,
  stateFromGstin,
} from '../src/lib/parties.ts'

test('names are compared ignoring case, spaces and punctuation', () => {
  assert.equal(nameKey('Sai-Ram  Hardware.'), nameKey('sai ram hardware'))
  assert.notEqual(nameKey('Sai Ram Hardware'), nameKey('Sai Ram Hardwares'))
  assert.equal(nameKey(null), '')
})

test('phone numbers: Indian mobile and landline forms', () => {
  for (const ok of ['9848022338', '+91 98480 22338', '098480-22338', '040 2345 6789', '']) assert.equal(phoneError(ok), '', ok)
  for (const bad of ['12345', '98480223389999', 'call me']) assert.ok(phoneError(bad), bad)
  assert.equal(phoneKey('+91 98480 22338'), phoneKey('098480-22338'))
})

test('GSTIN format and its state', () => {
  assert.equal(gstinError('36AABCS1429B1ZB'), '')
  assert.equal(gstinError(' 36aabcs1429b1zb '), '')
  assert.ok(gstinError('36ABC'))
  assert.ok(gstinError('36AABCS1429B1XB')) // 14th character must be Z
  assert.equal(stateFromGstin('29AABCS1429B1ZB'), 'Karnataka')
  assert.equal(stateFromGstin('bad'), null)
})

test('email, HSN/SAC, GST rate and product code', () => {
  assert.equal(emailError('owner@sairam.in'), '')
  assert.ok(emailError('owner@'))
  assert.equal(hsnError('3917'), '')
  assert.equal(hsnError('99831100'), '')
  assert.ok(hsnError('39A7'))
  assert.ok(hsnError('391'))
  assert.equal(gstRateError('18'), '')
  assert.equal(gstRateError('0'), '')
  assert.ok(gstRateError('-1'))
  assert.ok(gstRateError('55'))
  assert.ok(gstRateError('abc'))
  assert.equal(skuError('gv-1/2'), '')
  assert.ok(skuError('bad code!'))
})

test('every detail is optional', () => {
  assert.deepEqual(customerDetailsErrors(emptyCustomerDetails()), {})
  assert.deepEqual(productDetailsErrors(emptyProductDetails()), {})
})

test('payloads leave out empty values and tidy GSTIN', () => {
  const c = customerDetailsPayload({ ...emptyCustomerDetails(), phone: ' 98480 22338 ', gstin: '36aabcs 1429b1zb' })
  assert.equal(c.phone, '98480 22338')
  assert.equal(c.gstin, '36AABCS1429B1ZB')
  assert.equal(c.email, undefined)
  assert.equal(c.state, 'Telangana')
  const p = productDetailsPayload({ ...emptyProductDetails(), tax_rate: '18', hsn_code: '3917' })
  assert.equal(p.tax_rate, 18)
  assert.equal(p.sku, undefined)
  assert.equal(p.unit, 'pcs')
})

test('state list matches GST state codes', () => {
  assert.equal(INDIAN_STATES.find((s) => s.name === 'Telangana')?.code, '36')
  assert.equal(new Set(INDIAN_STATES.map((s) => s.code)).size, INDIAN_STATES.length)
})
