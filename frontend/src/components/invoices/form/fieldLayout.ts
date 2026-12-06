import type { Width } from '@/lib/invoiceForm/layout'

/** Column span of a field (or block) inside a 6-column grid; full width on phones. */
export const WIDTH_SPAN: Record<Width, string> = {
  full: 'sm:col-span-6',
  half: 'sm:col-span-3',
  third: 'sm:col-span-2',
}

/** Element id of a custom field's input, used to focus it when it has an error. */
export const customFieldInputId = (key: string) => `cf-${key}`
