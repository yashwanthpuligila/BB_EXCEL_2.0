import React, { useEffect, useId, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import {
  BLOCK_SPECS,
  FIELD_TYPES,
  LIMITS,
  SUGGESTED_FIELDS,
  WIDTHS,
  blockOption,
  checkFieldValue,
  cleanLine,
  newField,
  type CustomFieldDef,
  type FieldType,
  type FormBlock,
  type InvoiceFormLayout,
} from '@/lib/invoiceForm/layout'
import { cn } from '@/lib/utils'

interface Props {
  layout: InvoiceFormLayout
  blockId: string | null
  onClose: () => void
  onApply: (block: FormBlock) => void
}

const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }> = ({
  checked,
  onChange,
  label,
  hint,
  disabled,
}) => (
  <label className={cn('flex items-start gap-2.5 text-[13px] text-ink cursor-pointer', disabled && 'opacity-60 cursor-not-allowed')}>
    <input
      type="checkbox"
      className="mt-0.5 w-4 h-4 accent-primary"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
    <span>
      <span className="font-semibold">{label}</span>
      {hint && <span className="block text-[11.5px] text-ink-muted">{hint}</span>}
    </span>
  </label>
)

/** Editor for one custom field. */
const FieldEditor: React.FC<{
  field: CustomFieldDef
  onChange: (f: CustomFieldDef) => void
}> = ({ field, onChange }) => {
  const id = useId()
  const set = (patch: Partial<CustomFieldDef>) => onChange({ ...field, ...patch })
  const defaultError = field.default_value ? checkFieldValue(field, field.default_value).error : undefined

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
      <div>
        <label htmlFor={`${id}-label`} className="field-label">
          Field label
        </label>
        <input
          id={`${id}-label`}
          className="field-input"
          value={field.label}
          maxLength={LIMITS.fieldLabel}
          onChange={(e) => set({ label: e.target.value })}
          aria-invalid={!cleanLine(field.label) ? true : undefined}
        />
        {!cleanLine(field.label) && <p className="field-error">Enter a label.</p>}
      </div>
      <div>
        <label htmlFor={`${id}-type`} className="field-label">
          Field type
        </label>
        <select
          id={`${id}-type`}
          className="field-input"
          value={field.type}
          onChange={(e) => set({ type: e.target.value as FieldType, default_value: null })}
        >
          {FIELD_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      {field.type !== 'date' && (
        <div>
          <label htmlFor={`${id}-ph`} className="field-label">
            {field.type === 'checkbox' ? 'Checkbox text' : field.type === 'select' ? 'Empty choice text' : 'Placeholder text'}
          </label>
          <input
            id={`${id}-ph`}
            className="field-input"
            value={field.placeholder}
            maxLength={LIMITS.placeholder}
            onChange={(e) => set({ placeholder: e.target.value })}
          />
        </div>
      )}
      <div>
        <label htmlFor={`${id}-help`} className="field-label">
          Help text
        </label>
        <input
          id={`${id}-help`}
          className="field-input"
          value={field.help_text}
          maxLength={LIMITS.helpText}
          onChange={(e) => set({ help_text: e.target.value })}
        />
      </div>
      {field.type === 'select' && (
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-opts`} className="field-label">
            Dropdown options <span className="font-normal text-ink-muted">(one per line)</span>
          </label>
          <textarea
            id={`${id}-opts`}
            className="field-input h-auto py-2 min-h-[84px]"
            value={field.options.join('\n')}
            onChange={(e) => set({ options: e.target.value.split('\n').slice(0, LIMITS.selectOptions) })}
            aria-invalid={field.options.filter((o) => cleanLine(o)).length === 0 ? true : undefined}
          />
          {field.options.filter((o) => cleanLine(o)).length === 0 && <p className="field-error">Add at least one option.</p>}
        </div>
      )}
      <div>
        <label htmlFor={`${id}-def`} className="field-label">
          Default value <span className="font-normal text-ink-muted">(new invoices)</span>
        </label>
        {field.type === 'checkbox' ? (
          <select
            id={`${id}-def`}
            className="field-input"
            value={field.default_value === 'true' ? 'true' : ''}
            onChange={(e) => set({ default_value: e.target.value || null })}
          >
            <option value="">Not ticked</option>
            <option value="true">Ticked</option>
          </select>
        ) : field.type === 'select' ? (
          <select
            id={`${id}-def`}
            className="field-input"
            value={field.default_value ?? ''}
            onChange={(e) => set({ default_value: e.target.value || null })}
          >
            <option value="">No default</option>
            {field.options
              .map(cleanLine)
              .filter(Boolean)
              .map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
          </select>
        ) : (
          <input
            id={`${id}-def`}
            className="field-input"
            type={field.type === 'date' ? 'date' : 'text'}
            value={field.default_value ?? ''}
            maxLength={LIMITS.defaultValue}
            onChange={(e) => set({ default_value: e.target.value || null })}
            aria-invalid={defaultError ? true : undefined}
          />
        )}
        {defaultError && <p className="field-error">Default value {defaultError}.</p>}
      </div>
      <div>
        <label htmlFor={`${id}-w`} className="field-label">
          Display width
        </label>
        <select id={`${id}-w`} className="field-input" value={field.width} onChange={(e) => set({ width: e.target.value as CustomFieldDef['width'] })}>
          {WIDTHS.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2 flex flex-wrap gap-x-6 gap-y-2.5 pt-1">
        <Toggle checked={field.required} onChange={(v) => set({ required: v })} label="Required" />
        <Toggle checked={field.visible} onChange={(v) => set({ visible: v })} label="Visible" />
        <Toggle checked={field.show_on_pdf} onChange={(v) => set({ show_on_pdf: v })} label="Print on the invoice PDF" />
      </div>
    </div>
  )
}

/**
 * Edit one block: title, description, visibility, column, width, the built-in parts it shows,
 * and (for field blocks) its custom fields. Changes apply to the preview when "Apply" is pressed;
 * nothing is saved until "Save changes" in Customise form mode.
 */
export const BlockSettingsDialog: React.FC<Props> = ({ layout, blockId, onClose, onApply }) => {
  const id = useId()
  const original = layout.blocks.find((b) => b.id === blockId) ?? null
  const [draft, setDraft] = useState<FormBlock | null>(original)
  const [openField, setOpenField] = useState<string | null>(null)

  useEffect(() => {
    setDraft(original ? JSON.parse(JSON.stringify(original)) : null)
    setOpenField(null)
    // only when another block is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockId])

  if (!draft) return <Modal open={false} onClose={onClose} title="">{null}</Modal>

  const spec = BLOCK_SPECS[draft.type]
  const set = (patch: Partial<FormBlock>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const takenKeys = () =>
    new Set([...layout.blocks.filter((b) => b.id !== draft.id).flatMap((b) => b.fields.map((f) => f.key)), ...draft.fields.map((f) => f.key)])
  const addField = (preset: Omit<CustomFieldDef, 'key'>) => {
    const f = newField(preset, takenKeys())
    set({ fields: [...draft.fields, f] })
    setOpenField(f.key)
  }
  const moveField = (i: number, delta: -1 | 1) => {
    const fields = [...draft.fields]
    const [f] = fields.splice(i, 1)
    fields.splice(i + delta, 0, f)
    set({ fields })
  }
  const fieldProblems = draft.fields.some(
    (f) =>
      !cleanLine(f.label) ||
      (f.type === 'select' && f.options.filter((o) => cleanLine(o)).length === 0) ||
      (f.default_value && checkFieldValue({ ...f, options: f.options.map(cleanLine) }, f.default_value).error)
  )

  return (
    <Modal
      open={Boolean(blockId)}
      onClose={onClose}
      size="lg"
      title={`Edit block: ${spec.label}`}
      description={spec.core ? 'Needed to create an invoice: it can be moved, renamed, resized or collapsed, not removed.' : spec.summary}
      footer={
        <>
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={Boolean(fieldProblems)}
            onClick={() => {
              onApply({
                ...draft,
                fields: draft.fields.map((f) => ({
                  ...f,
                  options: f.type === 'select' ? f.options.map(cleanLine).filter(Boolean) : [],
                })),
              })
              onClose()
            }}
          >
            Apply to preview
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {draft.type !== 'divider' && (
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-title`} className="field-label">
                Title
              </label>
              <input
                id={`${id}-title`}
                className="field-input"
                value={draft.title ?? ''}
                placeholder={spec.defaultTitle || spec.label}
                maxLength={LIMITS.blockTitle}
                onChange={(e) => set({ title: e.target.value || null })}
              />
              <p className="field-hint">Leave empty to use “{spec.defaultTitle || spec.label}”.</p>
            </div>
          )}
          {draft.type !== 'divider' && (
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-desc`} className="field-label">
                Description
              </label>
              <input
                id={`${id}-desc`}
                className="field-input"
                value={draft.description ?? ''}
                placeholder={spec.defaultDescription || 'No description'}
                maxLength={LIMITS.blockDescription}
                onChange={(e) => set({ description: e.target.value === '' ? null : e.target.value })}
              />
            </div>
          )}
          <div>
            <label htmlFor={`${id}-zone`} className="field-label">
              Column
            </label>
            <select id={`${id}-zone`} className="field-input" value={draft.zone} onChange={(e) => set({ zone: e.target.value as FormBlock['zone'] })}>
              <option value="main">Main column</option>
              <option value="side">Side column (summary)</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-width`} className="field-label">
              Block width
            </label>
            <select id={`${id}-width`} className="field-input" value={draft.width} onChange={(e) => set({ width: e.target.value as FormBlock['width'] })}>
              {WIDTHS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label} of the column
                </option>
              ))}
            </select>
            <p className="field-hint">On phones and small windows every block is full width.</p>
          </div>
          <div className="sm:col-span-2">
            <Toggle
              checked={draft.visible}
              onChange={(v) => set({ visible: v })}
              label={spec.core ? 'Expanded' : 'Visible'}
              hint={
                spec.core
                  ? 'When off, the block is shown collapsed (title only) and can be opened while creating an invoice.'
                  : 'When off, the block is not shown and its fields are not asked for.'
              }
            />
          </div>
        </div>

        {spec.options.length > 0 && (
          <fieldset className="border-t border-line pt-4">
            <legend className="text-[13px] font-bold text-ink mb-2.5">Show in this block</legend>
            <div className="flex flex-col gap-2.5">
              {spec.options.map((o) => (
                <Toggle
                  key={o.key}
                  checked={blockOption(draft, o.key)}
                  onChange={(v) => set({ options: { ...draft.options, [o.key]: v } })}
                  label={o.label}
                />
              ))}
            </div>
            {draft.type === 'customer' && (
              <p className="field-hint mt-2">The shop name is always shown: every invoice needs a customer.</p>
            )}
          </fieldset>
        )}

        {draft.type === 'info' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-line pt-4">
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-text`} className="field-label">
                Text
              </label>
              <textarea
                id={`${id}-text`}
                className="field-input h-auto py-2 min-h-[96px]"
                value={draft.text ?? ''}
                maxLength={LIMITS.infoText}
                onChange={(e) => set({ text: e.target.value })}
              />
              <p className="field-hint">Plain text only; links and formatting are shown as typed.</p>
            </div>
            <div>
              <label htmlFor={`${id}-tone`} className="field-label">
                Style
              </label>
              <select id={`${id}-tone`} className="field-input" value={draft.tone} onChange={(e) => set({ tone: e.target.value as FormBlock['tone'] })}>
                <option value="neutral">Neutral</option>
                <option value="info">Information</option>
                <option value="success">Success</option>
                <option value="warning">Warning</option>
              </select>
            </div>
          </div>
        )}

        {draft.type === 'divider' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-line pt-4">
            <div>
              <label htmlFor={`${id}-sp`} className="field-label">
                Space
              </label>
              <select id={`${id}-sp`} className="field-input" value={draft.spacing} onChange={(e) => set({ spacing: e.target.value as FormBlock['spacing'] })}>
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </div>
            <div className="sm:pt-7">
              <Toggle checked={draft.show_line} onChange={(v) => set({ show_line: v })} label="Show a line" />
            </div>
          </div>
        )}

        {spec.holdsFields && (
          <section className="border-t border-line pt-4" aria-labelledby={`${id}-fields`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 id={`${id}-fields`} className="text-[13px] font-bold text-ink">
                Fields <span className="text-ink-muted font-semibold">({draft.fields.length})</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Add a common field"
                  className="field-input h-8 w-auto text-[12px]"
                  value=""
                  disabled={draft.fields.length >= LIMITS.fieldsPerBlock}
                  onChange={(e) => {
                    const preset = SUGGESTED_FIELDS.find((f) => f.label === e.target.value)
                    if (preset) addField(preset)
                  }}
                >
                  <option value="">Add a common field…</option>
                  {SUGGESTED_FIELDS.map((f) => (
                    <option key={f.label} value={f.label}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={draft.fields.length >= LIMITS.fieldsPerBlock}
                  onClick={() =>
                    addField({
                      label: 'New field',
                      type: 'text',
                      placeholder: '',
                      help_text: '',
                      required: false,
                      default_value: null,
                      options: [],
                      visible: true,
                      width: 'half',
                      show_on_pdf: true,
                    })
                  }
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add field
                </button>
              </div>
            </div>
            {draft.fields.length === 0 ? (
              <p className="text-[12.5px] text-ink-muted">No fields yet. Add one above.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {draft.fields.map((f, i) => {
                  const open = openField === f.key
                  return (
                    <li key={f.key} className="border border-line rounded-[12px] px-3 py-2.5 bg-surface-sunken">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left text-[13px] font-semibold text-ink"
                          aria-expanded={open}
                          onClick={() => setOpenField(open ? null : f.key)}
                        >
                          {open ? <ChevronDown className="w-4 h-4 flex-shrink-0" aria-hidden="true" /> : <ChevronRight className="w-4 h-4 flex-shrink-0" aria-hidden="true" />}
                          <span className="truncate">{cleanLine(f.label) || 'Untitled field'}</span>
                          <span className="text-[11px] font-normal text-ink-muted flex-shrink-0">
                            {FIELD_TYPES.find((t) => t.value === f.type)?.label}
                            {f.required ? ' · required' : ''}
                            {!f.visible ? ' · hidden' : ''}
                          </span>
                        </button>
                        <button type="button" className="icon-btn w-7 h-7" aria-label={`Move ${f.label} up`} disabled={i === 0} onClick={() => moveField(i, -1)}>
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn w-7 h-7"
                          aria-label={`Move ${f.label} down`}
                          disabled={i === draft.fields.length - 1}
                          onClick={() => moveField(i, 1)}
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn-danger w-7 h-7"
                          aria-label={`Remove ${f.label}`}
                          onClick={() => {
                            if (window.confirm(`Remove the field “${cleanLine(f.label) || 'Untitled'}” from this block? Values already saved on invoices are kept.`)) {
                              set({ fields: draft.fields.filter((x) => x.key !== f.key) })
                            }
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {open && (
                        <FieldEditor field={f} onChange={(nf) => set({ fields: draft.fields.map((x) => (x.key === f.key ? nf : x)) })} />
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    </Modal>
  )
}
