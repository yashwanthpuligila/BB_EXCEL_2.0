import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Building2, Users, FileSpreadsheet, Database, Save, UserPlus, Download, Upload, CheckCircle2, Lock, Info } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { settingsApi, authApi, reportsApi, systemApi } from '@/services/api'
import { BUILD_INFO, formatBuildTime } from '@/lib/buildInfo'
import type { BusinessSettings } from '@/types'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/utils'
import { getApiErrorMessage } from '@/lib/errors'
import { EmptyState, ErrorState, LoadingState, PageHeader, Spinner } from '@/components/ui/States'
import { useUnsavedChangesGuard } from '@/hooks/useUiHelpers'
import { toast } from 'sonner'
import { ResetBusinessData } from './ResetBusinessData'

type TabId = 'business' | 'users' | 'excel' | 'db' | 'about'

const EMPTY_BUSINESS: Partial<BusinessSettings> = {
  business_name: '',
  owner_name: '',
  gstin: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  state: 'Telangana',
  state_code: '36',
  bank_name: '',
  account_number: '',
  ifsc_code: '',
  invoice_prefix: 'INV',
  terms_and_conditions: '',
}

const BUSINESS_KEYS = Object.keys(EMPTY_BUSINESS) as (keyof BusinessSettings)[]
const pickBusiness = (b: Partial<BusinessSettings>) =>
  Object.fromEntries(BUSINESS_KEYS.map((k) => [k, (b[k] ?? '') as string])) as Record<keyof BusinessSettings, string>

/** Labelled text input used across the business form. */
const TextField: React.FC<{
  label: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  required?: boolean
  error?: string
  type?: string
  placeholder?: string
  className?: string
  inputClassName?: string
  hint?: string
  maxLength?: number
}> = ({ label, value, onChange, disabled, required, error, type = 'text', placeholder, className, inputClassName, hint, maxLength }) => {
  const id = useId()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">
        {label}
        {required && ' *'}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn('field-input', inputClassName)}
      />
      {error ? (
        <p id={`${id}-err`} className="field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [searchParams, setSearchParams] = useSearchParams()
  const inviteEmailId = useId()
  const inviteRoleId = useId()
  const fileInputId = useId()
  const addressId = useId()
  const termsId = useId()

  const tabs = useMemo(
    () =>
      [
        { id: 'business' as const, label: 'Business profile', icon: Building2 },
        ...(isAdmin ? [{ id: 'users' as const, label: 'Users', icon: Users }] : []),
        { id: 'excel' as const, label: 'Excel import / export', icon: FileSpreadsheet },
        { id: 'db' as const, label: 'Database', icon: Database },
        { id: 'about' as const, label: 'About', icon: Info },
      ],
    [isAdmin]
  )
  const requestedTab = searchParams.get('tab') as TabId | null
  const activeTab: TabId = tabs.some((t) => t.id === requestedTab) ? (requestedTab as TabId) : 'business'
  const setActiveTab = (id: TabId) => setSearchParams(id === 'business' ? {} : { tab: id }, { replace: true })
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const onTabKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = -1
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = tabs.length - 1
    if (next < 0) return
    e.preventDefault()
    setActiveTab(tabs[next].id)
    tabRefs.current[tabs[next].id]?.focus()
  }

  // ---- Business profile -------------------------------------------------------
  const {
    data: business,
    isLoading: isBusinessLoading,
    isError: isBusinessError,
    error: businessError,
    refetch: refetchBusiness,
  } = useQuery({ queryKey: ['businessSettings'], queryFn: settingsApi.get })

  const [businessForm, setBusinessForm] = useState(() => pickBusiness(EMPTY_BUSINESS))
  const [savedBusiness, setSavedBusiness] = useState<string | null>(null)
  const [businessErrors, setBusinessErrors] = useState<{ business_name?: string }>({})

  useEffect(() => {
    if (!business) return
    const loaded = pickBusiness(business)
    setBusinessForm(loaded)
    setSavedBusiness(JSON.stringify(loaded))
  }, [business])

  const businessDirty = savedBusiness !== null && JSON.stringify(businessForm) !== savedBusiness
  useUnsavedChangesGuard(businessDirty, 'Your business profile changes are not saved. Leave and discard them?')

  const setBiz = (key: keyof BusinessSettings) => (v: string) => {
    setBusinessForm((f) => ({ ...f, [key]: v }))
    if (key === 'business_name' && businessErrors.business_name) setBusinessErrors({})
  }

  const updateSettingsMutation = useMutation({
    mutationFn: settingsApi.update,
    onSuccess: (saved) => {
      queryClient.setQueryData(['businessSettings'], saved)
      queryClient.invalidateQueries({ queryKey: ['setupStatus'] })
      setSavedBusiness(JSON.stringify(pickBusiness(saved)))
      toast.success('Business profile saved.')
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not save the business profile.')),
  })

  const submitBusiness = (e: React.FormEvent) => {
    e.preventDefault()
    if (!businessForm.business_name.trim()) {
      setBusinessErrors({ business_name: 'Enter the business name shown on invoices.' })
      return
    }
    updateSettingsMutation.mutate({
      ...businessForm,
      business_name: businessForm.business_name.trim(),
      gstin: businessForm.gstin.trim().toUpperCase(),
      ifsc_code: businessForm.ifsc_code.trim().toUpperCase(),
      invoice_prefix: businessForm.invoice_prefix.trim().toUpperCase() || 'INV',
    } as unknown as Partial<BusinessSettings>)
  }

  // ---- Users ------------------------------------------------------------------
  const {
    data: usersList = [],
    isLoading: isUsersLoading,
    isError: isUsersError,
    error: usersError,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: ['usersList'],
    queryFn: authApi.listUsers,
    enabled: isAdmin && activeTab === 'users',
  })

  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('STAFF')
  const [inviteError, setInviteError] = useState('')

  const inviteMutation = useMutation({
    mutationFn: (v: { email: string; role: string }) => authApi.inviteUser(v.email, v.role),
    onSuccess: (data: any) => {
      toast.success(data?.message || 'Invitation created.')
      setInviteEmail('')
      queryClient.invalidateQueries({ queryKey: ['usersList'] })
    },
    onError: (err) => setInviteError(getApiErrorMessage(err, 'Could not create the invitation.')),
  })

  const submitInvite = (e: React.FormEvent) => {
    e.preventDefault()
    const email = inviteEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteError('Enter a valid email address.')
      return
    }
    setInviteError('')
    inviteMutation.mutate({ email, role: inviteRole })
  }

  // ---- Excel import -----------------------------------------------------------
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importPreview, setImportPreview] = useState<any>(null)
  const [isUploading, setIsUploading] = useState(false)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow choosing the same file again
    if (!file) return
    setImportFile(file)
    const formData = new FormData()
    formData.append('file', file)
    try {
      setIsUploading(true)
      const preview = await reportsApi.previewImportCustomers(formData)
      setImportPreview(preview)
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not read that Excel file.'))
      setImportPreview(null)
    } finally {
      setIsUploading(false)
    }
  }

  const handleConfirmImport = async () => {
    if (!importPreview?.rows) return
    try {
      setIsUploading(true)
      const res = await reportsApi.confirmImportCustomers(importPreview.rows)
      toast.success(res?.message || 'Customers imported.')
      setImportPreview(null)
      setImportFile(null)
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Import failed.'))
    } finally {
      setIsUploading(false)
    }
  }

  // ---- Database ---------------------------------------------------------------
  const {
    data: dbStatus,
    isLoading: isDbLoading,
    isError: isDbError,
    error: dbError,
    refetch: refetchDb,
  } = useQuery({
    queryKey: ['databaseStatus'],
    queryFn: settingsApi.getDatabase,
    enabled: activeTab === 'db',
  })

  // ---- About ------------------------------------------------------------------
  const { data: serverHealth } = useQuery({
    queryKey: ['systemHealth'],
    queryFn: systemApi.health,
    enabled: activeTab === 'about',
  })
  const versionsMatch = !serverHealth?.version || serverHealth.version === BUILD_INFO.version

  const bizDisabled = !isAdmin || updateSettingsMutation.isPending

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="Business details, team access, Excel files and your database." />

      {/* Tabs */}
      <div role="tablist" aria-label="Settings sections" className="flex items-center gap-1.5 border-b border-line pb-2 overflow-x-auto">
        {tabs.map((t, i) => {
          const Icon = t.icon
          const selected = activeTab === t.id
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el
              }}
              id={`settings-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`settings-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={cn(
                'px-4 py-2 rounded-full text-[13px] font-semibold transition-colors flex items-center gap-2 whitespace-nowrap',
                selected ? 'bg-primary-soft text-primary-ink' : 'text-ink-secondary hover:text-ink hover:bg-surface-hover'
              )}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Business profile */}
      {activeTab === 'business' && (
        <section id="settings-panel-business" role="tabpanel" aria-labelledby="settings-tab-business" className="card p-6">
          {isBusinessLoading ? (
            <LoadingState label="Loading business profile…" />
          ) : isBusinessError ? (
            <ErrorState title="Couldn't load the business profile" error={businessError} onRetry={() => refetchBusiness()} />
          ) : (
            <form onSubmit={submitBusiness} noValidate className="flex flex-col gap-5 max-w-3xl">
              {!isAdmin && (
                <p className="flex items-center gap-2 rounded-[12px] border border-line-strong bg-surface-sunken px-3.5 py-2.5 text-[12.5px] text-ink-secondary">
                  <Lock className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                  Only administrators can change the business profile.
                </p>
              )}

              <fieldset className="grid grid-cols-1 md:grid-cols-2 gap-4" disabled={bizDisabled}>
                <legend className="text-[14px] font-bold text-ink mb-3 md:col-span-2">Business details</legend>
                <TextField label="Business name" required value={businessForm.business_name} onChange={setBiz('business_name')} error={businessErrors.business_name} />
                <TextField label="Owner / contact name" value={businessForm.owner_name} onChange={setBiz('owner_name')} />
                <TextField label="GSTIN" value={businessForm.gstin} onChange={setBiz('gstin')} inputClassName="uppercase font-mono" maxLength={15} />
                <TextField label="Phone" type="tel" value={businessForm.phone} onChange={setBiz('phone')} />
                <TextField label="Email" type="email" value={businessForm.email} onChange={setBiz('email')} />
                <TextField label="City" value={businessForm.city} onChange={setBiz('city')} />
                <div className="grid grid-cols-3 gap-2">
                  <TextField label="State" value={businessForm.state} onChange={setBiz('state')} className="col-span-2" />
                  <TextField label="State code" value={businessForm.state_code} onChange={setBiz('state_code')} inputClassName="font-mono text-center" maxLength={2} />
                </div>
                <TextField
                  label="Invoice number prefix"
                  value={businessForm.invoice_prefix}
                  onChange={setBiz('invoice_prefix')}
                  inputClassName="uppercase font-mono"
                  maxLength={10}
                  hint="Used at the start of new invoice numbers, e.g. INV-…"
                />
                <div className="md:col-span-2">
                  <label htmlFor={addressId} className="field-label">
                    Address
                  </label>
                  <textarea
                    id={addressId}
                    rows={2}
                    value={businessForm.address}
                    onChange={(e) => setBiz('address')(e.target.value)}
                    className="field-input h-auto py-2.5"
                  />
                </div>
              </fieldset>

              <fieldset className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-line" disabled={bizDisabled}>
                <legend className="text-[14px] font-bold text-ink mb-3 md:col-span-3 pt-4">Bank details (printed on invoices)</legend>
                <TextField label="Bank name" value={businessForm.bank_name} onChange={setBiz('bank_name')} />
                <TextField label="Account number" value={businessForm.account_number} onChange={setBiz('account_number')} inputClassName="font-mono" />
                <TextField label="IFSC code" value={businessForm.ifsc_code} onChange={setBiz('ifsc_code')} inputClassName="uppercase font-mono" maxLength={11} />
              </fieldset>

              <div className="pt-4 border-t border-line">
                <label htmlFor={termsId} className="field-label">
                  Terms &amp; conditions
                </label>
                <textarea
                  id={termsId}
                  rows={3}
                  value={businessForm.terms_and_conditions}
                  disabled={bizDisabled}
                  onChange={(e) => setBiz('terms_and_conditions')(e.target.value)}
                  className="field-input h-auto py-2.5"
                />
              </div>

              {isAdmin && (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button type="submit" disabled={!businessDirty || updateSettingsMutation.isPending} aria-busy={updateSettingsMutation.isPending} className="btn-primary">
                    {updateSettingsMutation.isPending ? (
                      <Spinner className="w-4 h-4 border-white border-t-transparent" label="Saving" />
                    ) : (
                      <Save className="w-4 h-4" aria-hidden="true" />
                    )}
                    {updateSettingsMutation.isPending ? 'Saving…' : 'Save changes'}
                  </button>
                  {businessDirty && (
                    <button
                      type="button"
                      onClick={() => savedBusiness && setBusinessForm(JSON.parse(savedBusiness))}
                      disabled={updateSettingsMutation.isPending}
                      className="btn-secondary"
                    >
                      Undo changes
                    </button>
                  )}
                  <span className="text-[12px] text-ink-muted" aria-live="polite">
                    {businessDirty ? 'You have unsaved changes.' : 'All changes saved.'}
                  </span>
                </div>
              )}
            </form>
          )}
        </section>
      )}

      {/* Users (admins only) */}
      {activeTab === 'users' && isAdmin && (
        <section id="settings-panel-users" role="tabpanel" aria-labelledby="settings-tab-users" className="card p-6 flex flex-col gap-6">
          <form onSubmit={submitInvite} noValidate className="bg-surface-sunken border border-line rounded-[14px] p-5">
            <h2 className="text-[14px] font-bold text-ink mb-1">Invite a team member</h2>
            <p className="text-[12.5px] text-ink-secondary mb-4">
              They can sign in with Google using this email. Invitations last 7 days; inviting again renews it.
            </p>
            <div className="flex flex-col sm:flex-row sm:items-start gap-3 max-w-2xl">
              <div className="flex-1">
                <label htmlFor={inviteEmailId} className="sr-only">
                  Email address
                </label>
                <input
                  id={inviteEmailId}
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => {
                    setInviteEmail(e.target.value)
                    setInviteError('')
                  }}
                  placeholder="colleague@example.com"
                  aria-invalid={inviteError ? true : undefined}
                  aria-describedby={inviteError ? `${inviteEmailId}-err` : undefined}
                  className="field-input bg-surface"
                />
                {inviteError && (
                  <p id={`${inviteEmailId}-err`} role="alert" className="field-error">
                    {inviteError}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor={inviteRoleId} className="sr-only">
                  Role
                </label>
                <select id={inviteRoleId} value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="field-input bg-surface">
                  <option value="STAFF">Staff (create &amp; edit)</option>
                  <option value="VIEWER">Viewer (read only)</option>
                  <option value="ADMIN">Administrator</option>
                </select>
              </div>
              <button type="submit" disabled={inviteMutation.isPending} aria-busy={inviteMutation.isPending} className="btn-primary flex-shrink-0">
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                {inviteMutation.isPending ? 'Inviting…' : 'Invite'}
              </button>
            </div>
          </form>

          <div>
            <h2 className="text-[14px] font-bold text-ink mb-3">People with access</h2>
            <div className="border border-line rounded-[14px] overflow-x-auto">
              {isUsersLoading ? (
                <LoadingState label="Loading users…" className="py-8" />
              ) : isUsersError ? (
                <ErrorState title="Couldn't load users" error={usersError} onRetry={() => refetchUsers()} className="py-8" />
              ) : usersList.length === 0 ? (
                <EmptyState title="No users yet" className="py-8" />
              ) : (
                <table className="w-full text-left text-[13px] min-w-[560px]">
                  <caption className="sr-only">Users with access</caption>
                  <thead className="table-head">
                    <tr>
                      <th scope="col" className="py-2.5 px-4">Name</th>
                      <th scope="col" className="py-2.5 px-4">Email</th>
                      <th scope="col" className="py-2.5 px-3">Role</th>
                      <th scope="col" className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-surface-muted">
                        <td className="py-3 px-4 font-semibold text-ink">
                          {u.name}
                          {u.id === user?.id && <span className="ml-1.5 text-[11px] font-normal text-ink-muted">(you)</span>}
                        </td>
                        <td className="py-3 px-4 text-ink-secondary break-all">{u.email}</td>
                        <td className="py-3 px-3">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary-soft text-primary-ink">
                            {u.role.charAt(0) + u.role.slice(1).toLowerCase()}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={cn(
                              'px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
                              u.status === 'ACTIVE' ? 'bg-success-soft text-success-ink' : 'bg-surface-hover text-ink-body'
                            )}
                          >
                            {u.status.charAt(0) + u.status.slice(1).toLowerCase()}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Excel */}
      {activeTab === 'excel' && (
        <section id="settings-panel-excel" role="tabpanel" aria-labelledby="settings-tab-excel" className="card p-6 flex flex-col gap-6">
          <div>
            <h2 className="text-[15px] font-bold text-ink mb-3">Download Excel files</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { href: reportsApi.exportCustomersUrl, title: 'Customers', desc: 'All customer records' },
                { href: reportsApi.exportProductsUrl, title: 'Products', desc: 'Catalog and prices' },
                { href: reportsApi.exportInvoicesUrl, title: 'Invoices', desc: 'Full sales history' },
              ].map((x) => (
                <a
                  key={x.title}
                  href={x.href}
                  download
                  className="p-4 border border-line-strong rounded-[14px] hover:border-primary hover:bg-surface-sunken transition-colors flex items-center justify-between gap-3"
                >
                  <span>
                    <span className="font-bold text-[13px] text-ink block">Export {x.title.toLowerCase()}</span>
                    <span className="text-[11.5px] text-ink-secondary">{x.desc}</span>
                  </span>
                  <Download className="w-4 h-4 text-primary-accent flex-shrink-0" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          <div className="pt-5 border-t border-line">
            <h2 className="text-[15px] font-bold text-ink mb-1">Import customers from Excel</h2>
            <p className="text-[12.5px] text-ink-secondary mb-4">
              Use an .xlsx file with the columns <strong>Customer Name</strong>, <strong>Area</strong>, <strong>Business Name</strong> and{' '}
              <strong>Phone</strong>. You'll see a preview before anything is saved.
            </p>

            <div className="flex flex-wrap items-center gap-4">
              <div className="relative">
                <input id={fileInputId} type="file" accept=".xlsx,.xls" onChange={handleFileChange} disabled={isUploading} className="peer sr-only" />
                <label
                  htmlFor={fileInputId}
                  className={cn(
                    'btn bg-primary-soft text-primary-ink hover:bg-primary-soft-strong peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary peer-focus-visible:outline-offset-2',
                    isUploading && 'opacity-60 cursor-not-allowed'
                  )}
                >
                  {isUploading ? <Spinner className="w-4 h-4" label="Reading file" /> : <Upload className="w-4 h-4" aria-hidden="true" />}
                  {isUploading ? 'Reading…' : 'Choose .xlsx file'}
                </label>
              </div>
              {importFile && (
                <span className="text-[13px] font-medium text-ink">
                  {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
                </span>
              )}
            </div>

            {importPreview && (
              <div className="mt-4 border border-line rounded-[14px] p-4 bg-surface-sunken">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <p className="flex items-center gap-2 text-[13px] font-bold text-ink" role="status">
                    <CheckCircle2 className="w-4 h-4 text-success-ink" aria-hidden="true" />
                    {importPreview.valid_rows} ready to import
                    {importPreview.invalid_rows > 0 && <span className="text-danger-ink">· {importPreview.invalid_rows} with problems (skipped)</span>}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setImportPreview(null)
                        setImportFile(null)
                      }}
                      disabled={isUploading}
                      className="btn-secondary btn-sm"
                    >
                      Discard
                    </button>
                    <button type="button" onClick={handleConfirmImport} disabled={isUploading || importPreview.valid_rows === 0} className="btn-primary btn-sm">
                      Import {importPreview.valid_rows} customers
                    </button>
                  </div>
                </div>

                <div className="max-h-64 overflow-auto border border-line rounded-[10px] bg-surface">
                  <table className="w-full text-left text-[12.5px] min-w-[520px]">
                    <caption className="sr-only">Import preview</caption>
                    <thead className="table-head sticky top-0">
                      <tr>
                        <th scope="col" className="p-2">Row</th>
                        <th scope="col" className="p-2">Customer</th>
                        <th scope="col" className="p-2">Area</th>
                        <th scope="col" className="p-2">Phone</th>
                        <th scope="col" className="p-2">Check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {importPreview.rows?.map((r: any, idx: number) => (
                        <tr key={idx}>
                          <td className="p-2 text-ink-secondary">{r.row_index}</td>
                          <td className="p-2 font-semibold text-ink">{r.name}</td>
                          <td className="p-2 text-ink-secondary">{r.area}</td>
                          <td className="p-2 text-ink-secondary">{r.phone || '—'}</td>
                          <td className="p-2">
                            {r.is_valid ? (
                              <span className="text-success-ink font-semibold">OK</span>
                            ) : (
                              <span className="text-danger-ink font-semibold">{r.errors?.join(', ')}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 4: Database & Diagnostics */}
      {activeTab === 'db' && (
        <section
          id="settings-panel-db"
          role="tabpanel"
          aria-labelledby="settings-tab-db"
          className="card p-6 flex flex-col gap-6 max-w-2xl"
        >
          <div>
            <h2 className="text-[15px] font-bold text-ink mb-1">Database</h2>
            <p className="text-[12px] text-ink-muted">Where BB_EXL stores your business records.</p>
          </div>

          {isDbLoading ? (
            <LoadingState label="Checking the database…" className="py-8" />
          ) : isDbError ? (
            <ErrorState title="Couldn't read the database status" error={dbError} onRetry={() => refetchDb()} className="py-8" />
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-line rounded-[14px] p-4 bg-surface-sunken text-[13px]">
              <div>
                <dt className="text-[11px] text-ink-muted">Connection</dt>
                <dd className="font-bold text-success-ink flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true"></span>
                  Connected
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Engine</dt>
                <dd className="font-bold text-ink mt-0.5">{dbStatus?.engine || 'Unknown'}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Location</dt>
                <dd className="font-semibold text-ink mt-0.5 break-all">
                  {dbStatus?.database_name}
                  {dbStatus?.host ? <span className="block text-[11px] font-normal text-ink-muted">{dbStatus.host}</span> : null}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-ink-muted">Records</dt>
                <dd className="font-bold text-ink mt-0.5">
                  {(dbStatus?.total_records ?? 0).toLocaleString('en-IN')} across {dbStatus?.public_tables ?? 0} tables
                </dd>
              </div>
            </dl>
          )}

          <div className="flex flex-col gap-2">
            <a href={reportsApi.exportInvoicesUrl} className="btn-primary w-fit" download>
              <Download className="w-4 h-4" aria-hidden="true" />
              Export invoices (.xlsx)
            </a>
            <p className="text-[12px] text-ink-muted">
              Keep a copy somewhere safe. Customers and products can be exported from the Excel tab.
            </p>
          </div>

          {isAdmin && <ResetBusinessData />}
        </section>
      )}

      {/* Tab 5: About this build */}
      {activeTab === 'about' && (
        <section
          id="settings-panel-about"
          role="tabpanel"
          aria-labelledby="settings-tab-about"
          className="card p-6 flex flex-col gap-6 max-w-2xl"
        >
          <div>
            <h2 className="text-[15px] font-bold text-ink mb-1">About BB_EXCEL</h2>
            <p className="text-[12px] text-ink-muted">
              The exact build you are using. It should match the version on the GitHub release you installed.
            </p>
          </div>

          <dl
            data-testid="about-build"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 border border-line rounded-[14px] p-4 bg-surface-sunken text-[13px]"
          >
            <div>
              <dt className="text-[11px] text-ink-muted">App version</dt>
              <dd className="font-bold text-ink mt-0.5" data-testid="about-version">v{BUILD_INFO.version}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-muted">Build</dt>
              <dd className="font-bold text-ink mt-0.5">
                {BUILD_INFO.release ? 'Release build' : 'Local build'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-muted">Git commit</dt>
              <dd className="font-mono font-semibold text-ink mt-0.5" data-testid="about-commit">{BUILD_INFO.commit}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-muted">Built on</dt>
              <dd className="font-semibold text-ink mt-0.5">{formatBuildTime()}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-ink-muted">Server version</dt>
              <dd className="font-semibold text-ink mt-0.5" data-testid="about-server-version">
                {serverHealth?.version ? `v${serverHealth.version}` : 'Checking…'}
              </dd>
            </div>
          </dl>

          {!versionsMatch && (
            <p role="alert" className="text-[12.5px] font-semibold text-warning-ink">
              This screen (v{BUILD_INFO.version}) does not match the running server (v{serverHealth?.version}). Close BB_EXCEL
              and open it again from its shortcut.
            </p>
          )}
        </section>
      )}
    </div>
  )
}
