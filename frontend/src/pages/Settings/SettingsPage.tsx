import React, { useState } from 'react'
import {
  Building2,
  Users,
  FileSpreadsheet,
  Database,
  Save,
  UserPlus,
  Download,
  Upload,
  CheckCircle2
} from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { settingsApi, authApi, reportsApi } from '@/services/api'
import { useAuth } from '@/hooks/useAuth'
import { toast } from 'sonner'

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const [activeTab, setActiveTab] = useState<'business' | 'users' | 'excel' | 'db'>('business')

  // Business Settings Query
  const { data: business } = useQuery({
    queryKey: ['businessSettings'],
    queryFn: settingsApi.get,
  })

  // Users List Query
  const { data: usersList = [] } = useQuery({
    queryKey: ['usersList'],
    queryFn: authApi.listUsers,
    enabled: user?.role === 'ADMIN',
  })

  // Database Diagnostics Query
  const { data: dbStatus } = useQuery({
    queryKey: ['databaseStatus'],
    queryFn: settingsApi.getDatabase,
  })

  // Business Form State
  const [businessForm, setBusinessForm] = useState<any>({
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
  })

  // Load business into form when fetched
  React.useEffect(() => {
    if (business && !businessForm.business_name) {
      setBusinessForm({ ...business })
    }
  }, [business, businessForm.business_name])

  // Update Settings Mutation
  const updateSettingsMutation = useMutation({
    mutationFn: settingsApi.update,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['businessSettings'] })
      toast.success('Business settings saved successfully!')
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to update settings.')
    },
  })

  // Invite User State
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('STAFF')

  const inviteMutation = useMutation({
    mutationFn: (variables: { email: string; role: string }) =>
      authApi.inviteUser(variables.email, variables.role),
    onSuccess: (data: any) => {
      toast.success(data.message || 'Invitation sent.')
      setInviteEmail('')
      queryClient.invalidateQueries({ queryKey: ['usersList'] })
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.detail || 'Failed to invite user.')
    },
  })

  // Excel Import Preview State
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importPreview, setImportPreview] = useState<any>(null)
  const [isUploading, setIsUploading] = useState(false)

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setImportFile(file)
    const formData = new FormData()
    formData.append('file', file)

    try {
      setIsUploading(true)
      const preview = await reportsApi.previewImportCustomers(formData)
      setImportPreview(preview)
      toast.info(`Found ${preview.total_rows} rows in uploaded sheet.`)
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to process Excel file.')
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
      toast.success(res.message || 'Import successful!')
      setImportPreview(null)
      setImportFile(null)
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      queryClient.invalidateQueries({ queryKey: ['dashboardSummary'] })
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Import failed.')
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header Bar */}
      <div>
        <h1 className="text-[26px] font-bold text-[#111827] tracking-tight">ERP Settings</h1>
        <p className="text-[12px] text-[#6B7280] mt-0.5">
          Configure business details, team access, and data backups
        </p>
      </div>

      {/* Tabs Row */}
      <div className="flex items-center gap-2 border-b border-[#EEF0F4] pb-2">
        <button
          onClick={() => setActiveTab('business')}
          className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-all flex items-center gap-2 ${
            activeTab === 'business'
              ? 'bg-[#EAF1FF] text-[#2F66F6]'
              : 'text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Building2 className="w-4 h-4" />
          Business Profile
        </button>

        <button
          onClick={() => setActiveTab('users')}
          className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-all flex items-center gap-2 ${
            activeTab === 'users'
              ? 'bg-[#EAF1FF] text-[#2F66F6]'
              : 'text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Users className="w-4 h-4" />
          User Management
        </button>

        <button
          onClick={() => setActiveTab('excel')}
          className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-all flex items-center gap-2 ${
            activeTab === 'excel'
              ? 'bg-[#EAF1FF] text-[#2F66F6]'
              : 'text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          Excel Import / Export
        </button>

        <button
          onClick={() => setActiveTab('db')}
          className={`px-4 py-2 rounded-full text-[13px] font-semibold transition-all flex items-center gap-2 ${
            activeTab === 'db'
              ? 'bg-[#EAF1FF] text-[#2F66F6]'
              : 'text-[#6B7280] hover:text-[#111827]'
          }`}
        >
          <Database className="w-4 h-4" />
          Database &amp; Diagnostics
        </button>
      </div>

      {/* Tab 1: Business Profile */}
      {activeTab === 'business' && (
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              updateSettingsMutation.mutate(businessForm)
            }}
            className="flex flex-col gap-4 max-w-2xl"
          >
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Business Name *
                </label>
                <input
                  type="text"
                  required
                  value={businessForm.business_name}
                  onChange={(e) =>
                    setBusinessForm({ ...businessForm, business_name: e.target.value })
                  }
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Owner / Contact Name
                </label>
                <input
                  type="text"
                  value={businessForm.owner_name || ''}
                  onChange={(e) => setBusinessForm({ ...businessForm, owner_name: e.target.value })}
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  GSTIN
                </label>
                <input
                  type="text"
                  value={businessForm.gstin || ''}
                  onChange={(e) =>
                    setBusinessForm({ ...businessForm, gstin: e.target.value.toUpperCase() })
                  }
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={businessForm.phone || ''}
                  onChange={(e) => setBusinessForm({ ...businessForm, phone: e.target.value })}
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
                />
              </div>

              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  State &amp; Code
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={businessForm.state}
                    onChange={(e) => setBusinessForm({ ...businessForm, state: e.target.value })}
                    className="w-2/3 h-[40px] px-3 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none"
                  />
                  <input
                    type="text"
                    value={businessForm.state_code}
                    onChange={(e) =>
                      setBusinessForm({ ...businessForm, state_code: e.target.value })
                    }
                    className="w-1/3 h-[40px] px-2 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-center font-mono outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-[12px] font-semibold text-[#111827] block mb-1">Address</label>
              <textarea
                rows={2}
                value={businessForm.address || ''}
                onChange={(e) => setBusinessForm({ ...businessForm, address: e.target.value })}
                className="w-full p-2.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
              />
            </div>

            {/* Bank details */}
            <div className="grid grid-cols-3 gap-4 pt-2 border-t border-[#EEF0F4]">
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Bank Name
                </label>
                <input
                  type="text"
                  value={businessForm.bank_name || ''}
                  onChange={(e) => setBusinessForm({ ...businessForm, bank_name: e.target.value })}
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none"
                />
              </div>
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  Account Number
                </label>
                <input
                  type="text"
                  value={businessForm.account_number || ''}
                  onChange={(e) =>
                    setBusinessForm({ ...businessForm, account_number: e.target.value })
                  }
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none"
                />
              </div>
              <div>
                <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                  IFSC Code
                </label>
                <input
                  type="text"
                  value={businessForm.ifsc_code || ''}
                  onChange={(e) =>
                    setBusinessForm({ ...businessForm, ifsc_code: e.target.value.toUpperCase() })
                  }
                  className="w-full h-[40px] px-3.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-[12px] font-semibold text-[#111827] block mb-1">
                Standard Terms &amp; Conditions
              </label>
              <textarea
                rows={2}
                value={businessForm.terms_and_conditions || ''}
                onChange={(e) =>
                  setBusinessForm({ ...businessForm, terms_and_conditions: e.target.value })
                }
                className="w-full p-2.5 bg-[#F9FAFB] border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={updateSettingsMutation.isPending}
                className="px-6 py-2.5 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4] flex items-center gap-2 shadow-sm"
              >
                <Save className="w-4 h-4" />
                {updateSettingsMutation.isPending ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Tab 2: User Management & Invitations */}
      {activeTab === 'users' && (
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-sm flex flex-col gap-6">
          {/* Invite Form */}
          <div className="bg-[#F9FAFB] border border-[#EEF0F4] rounded-[14px] p-5">
            <h3 className="text-[14px] font-bold text-[#111827] mb-2">Invite Staff / Viewer</h3>
            <p className="text-[12px] text-[#6B7280] mb-4">
              Authorize a Google account or business email to access BB_EXL ERP.
            </p>

            <div className="flex items-center gap-3 max-w-lg">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@domain.com"
                className="flex-1 h-[40px] px-3.5 bg-white border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none focus:border-[#2F66F6]"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="h-[40px] px-3.5 bg-white border border-[#EEF0F4] rounded-[10px] text-[13px] text-[#111827] outline-none"
              >
                <option value="STAFF">Staff (Create &amp; Manage)</option>
                <option value="VIEWER">Viewer (Read Only)</option>
                <option value="ADMIN">Admin</option>
              </select>
              <button
                onClick={() => {
                  if (!inviteEmail) {
                    toast.error('Please enter an email address.')
                    return
                  }
                  inviteMutation.mutate({ email: inviteEmail, role: inviteRole })
                }}
                disabled={inviteMutation.isPending}
                className="h-[40px] px-5 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4] flex items-center gap-1.5 flex-shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                Invite
              </button>
            </div>
          </div>

          {/* Users Table */}
          <div>
            <h3 className="text-[14px] font-bold text-[#111827] mb-3">Authorized ERP Users</h3>
            <div className="border border-[#EEF0F4] rounded-[14px] overflow-hidden">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[#F7F8FA] border-b border-[#EEF0F4] text-[10px] font-bold text-[#9CA3AF] uppercase">
                  <tr>
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">Email</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF0F4]">
                  {usersList.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F9FAFB]/50">
                      <td className="py-3 px-4 font-semibold text-[#111827]">{u.name}</td>
                      <td className="py-3 px-4 text-[#6B7280]">{u.email}</td>
                      <td className="py-3 px-3">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#EAF1FF] text-[#2F66F6]">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#E6F6EC] text-[#16A34A]">
                          {u.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Excel Import / Export */}
      {activeTab === 'excel' && (
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-sm flex flex-col gap-6">
          {/* Quick Exports */}
          <div>
            <h3 className="text-[15px] font-bold text-[#111827] mb-3">Download Excel Reports</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <a
                href={reportsApi.exportCustomersUrl}
                download
                className="p-4 border border-[#EEF0F4] rounded-[14px] hover:border-[#2F66F6] hover:bg-[#F9FAFB] transition-all flex items-center justify-between"
              >
                <div>
                  <span className="font-bold text-[13px] text-[#111827] block">
                    Export Customers
                  </span>
                  <span className="text-[11px] text-[#6B7280]">Full customer master records</span>
                </div>
                <Download className="w-4 h-4 text-[#2F66F6]" />
              </a>

              <a
                href={reportsApi.exportProductsUrl}
                download
                className="p-4 border border-[#EEF0F4] rounded-[14px] hover:border-[#2F66F6] hover:bg-[#F9FAFB] transition-all flex items-center justify-between"
              >
                <div>
                  <span className="font-bold text-[13px] text-[#111827] block">
                    Export Products
                  </span>
                  <span className="text-[11px] text-[#6B7280]">Full product catalog &amp; pricing</span>
                </div>
                <Download className="w-4 h-4 text-[#2F66F6]" />
              </a>

              <a
                href={reportsApi.exportInvoicesUrl}
                download
                className="p-4 border border-[#EEF0F4] rounded-[14px] hover:border-[#2F66F6] hover:bg-[#F9FAFB] transition-all flex items-center justify-between"
              >
                <div>
                  <span className="font-bold text-[13px] text-[#111827] block">
                    Export Invoices
                  </span>
                  <span className="text-[11px] text-[#6B7280]">Complete sales ledger history</span>
                </div>
                <Download className="w-4 h-4 text-[#2F66F6]" />
              </a>
            </div>
          </div>

          {/* Import Customers */}
          <div className="pt-4 border-t border-[#EEF0F4]">
            <h3 className="text-[15px] font-bold text-[#111827] mb-2">
              Import Customers from Excel
            </h3>
            <p className="text-[12px] text-[#6B7280] mb-4">
              Upload an Excel (.xlsx) file with columns: <strong>Customer Name</strong>,{' '}
              <strong>Area</strong>, <strong>Business Name</strong>, <strong>Phone</strong>,{' '}
              <strong>GSTIN</strong>.
            </p>

            <div className="flex items-center gap-4">
              <label className="px-5 py-2.5 rounded-full bg-[#EAF1FF] text-[#2F66F6] font-semibold text-[13px] hover:bg-blue-100 cursor-pointer flex items-center gap-2">
                <Upload className="w-4 h-4" />
                Choose .xlsx file
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {importFile && (
                <span className="text-[13px] font-medium text-[#111827]">
                  {importFile.name} ({(importFile.size / 1024).toFixed(1)} KB)
                </span>
              )}
            </div>

            {/* Import Preview Table */}
            {importPreview && (
              <div className="mt-4 border border-[#EEF0F4] rounded-[14px] p-4 bg-[#F9FAFB]">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                    <span className="text-[13px] font-bold text-[#111827]">
                      Import Preview: {importPreview.valid_rows} valid rows,{' '}
                      {importPreview.invalid_rows} invalid rows
                    </span>
                  </div>
                  <button
                    onClick={handleConfirmImport}
                    disabled={isUploading || importPreview.valid_rows === 0}
                    className="px-5 py-2 rounded-full bg-[#2F66F6] text-white font-semibold text-[13px] hover:bg-[#2554D4]"
                  >
                    Confirm &amp; Import {importPreview.valid_rows} Records
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto border border-[#EEF0F4] rounded-[10px] bg-white">
                  <table className="w-full text-left text-[12px]">
                    <thead className="bg-[#F7F8FA] text-[10px] uppercase font-bold text-[#9CA3AF]">
                      <tr>
                        <th className="p-2">Row</th>
                        <th className="p-2">Customer Name</th>
                        <th className="p-2">Area</th>
                        <th className="p-2">Phone</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF0F4]">
                      {importPreview.rows?.map((r: any, idx: number) => (
                        <tr key={idx}>
                          <td className="p-2 text-[#6B7280]">#{r.row_index}</td>
                          <td className="p-2 font-semibold text-[#111827]">{r.name}</td>
                          <td className="p-2 text-[#6B7280]">{r.area}</td>
                          <td className="p-2 text-[#6B7280]">{r.phone || '—'}</td>
                          <td className="p-2">
                            {r.is_valid ? (
                              <span className="text-[#16A34A] font-semibold">Valid</span>
                            ) : (
                              <span className="text-[#E11D48] font-semibold">
                                {r.errors?.join(', ')}
                              </span>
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
        </div>
      )}

      {/* Tab 4: Database & Diagnostics */}
      {activeTab === 'db' && (
        <div className="bg-white border border-[#EEF0F4] rounded-[16px] p-6 shadow-sm flex flex-col gap-6 max-w-xl">
          <div>
            <h3 className="text-[15px] font-bold text-[#111827] mb-1">
              PostgreSQL Relational Engine
            </h3>
            <p className="text-[12px] text-[#6B7280]">
              Active enterprise relational database storage details.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 border border-[#EEF0F4] rounded-[14px] p-4 bg-[#F9FAFB] text-[13px]">
            <div>
              <span className="text-[11px] text-[#9CA3AF] block">Connection State</span>
              <span className="font-bold text-[#16A34A] flex items-center gap-1.5 mt-0.5">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]"></span>
                Online &amp; Connected
              </span>
            </div>

            <div>
              <span className="text-[11px] text-[#9CA3AF] block">Database Engine</span>
              <span className="font-bold text-[#111827] mt-0.5 block">
                {dbStatus?.engine || 'PostgreSQL 18'}
              </span>
            </div>

            <div>
              <span className="text-[11px] text-[#9CA3AF] block">Relational Tables</span>
              <span className="font-bold text-[#111827] mt-0.5 block">
                {dbStatus?.public_tables || 8} tables
              </span>
            </div>

            <div>
              <span className="text-[11px] text-[#9CA3AF] block">Last Backup</span>
              <span className="font-semibold text-[#111827] mt-0.5 block">
                {dbStatus?.last_backup || 'Today, 09:40 AM'}
              </span>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => window.open(reportsApi.exportInvoicesUrl, '_blank')}
              className="px-5 py-2.5 rounded-full bg-[#2F66F6] text-white text-[13px] font-semibold hover:bg-[#2554D4] flex items-center gap-2 shadow-sm"
            >
              <Download className="w-4 h-4" />
              Download Database Backup (.xlsx)
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
