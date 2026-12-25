// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Building2, GitBranch, GraduationCap, UserCog } from 'lucide-react'
import PageCard from '@/components/ui/PageCard'
import { enterActAs } from '@/lib/actAs'
import {
  getBatchesPaginatedApi,
  getOrganizationByIdApi,
  getOrgStudentsPaginatedApi,
  getStaffPaginatedApi,
  type ApiBatch,
  type ApiOrganization,
  type ApiStaff,
  type ApiStudent,
} from '@/lib/api/organizations'

type TabKey = 'batches' | 'staff' | 'students'

const PAGE_SIZE = 20

function formatDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString()
}

function fullName(first?: string, last?: string, fallback = '—'): string {
  const name = `${first ?? ''} ${last ?? ''}`.trim()
  return name || fallback
}

function Pagination({
  page,
  count,
  onPage,
}: {
  readonly page: number
  readonly count: number
  readonly onPage: (page: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  return (
    <div className="flex items-center justify-between pt-4 text-sm text-slate-500">
      <span>
        {count} {count === 1 ? 'record' : 'records'} · Page {page} of {totalPages}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onPage(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:border-brand-teal/40 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Previous
        </button>
        <button
          type="button"
          onClick={() => onPage(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:border-brand-teal/40 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next
        </button>
      </div>
    </div>
  )
}

function TabMessage({ text, error = false }: { readonly text: string; readonly error?: boolean }) {
  return <p className={`py-10 text-center text-sm ${error ? 'text-red-600' : 'text-slate-500'}`}>{text}</p>
}

const thClass = 'py-3 px-4'
const tdClass = 'py-3 px-4'

function BatchesTab({ orgId }: { readonly orgId: string }) {
  const [rows, setRows] = useState<ApiBatch[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const requestKey = `${orgId}|${page}`
  const loading = loadedKey !== requestKey

  useEffect(() => {
    let active = true
    getBatchesPaginatedApi(orgId, page)
      .then((data) => {
        if (!active) return
        setRows(data.results)
        setCount(data.count)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load batches.')
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey)
      })
    return () => {
      active = false
    }
  }, [orgId, page, requestKey])

  if (loading) return <TabMessage text="Loading batches..." />
  if (error) return <TabMessage text={error} error />
  if (rows.length === 0) return <TabMessage text="No batches found." />

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
              <th className={thClass}>Batch</th>
              <th className={thClass}>Courses</th>
              <th className={thClass}>Start</th>
              <th className={thClass}>End</th>
              <th className={`${thClass} text-center`}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((batch) => (
              <tr key={batch.id} className="border-b border-slate-100 last:border-0">
                <td className={`${tdClass} font-medium text-slate-800`}>{batch.name}</td>
                <td className={`${tdClass} text-slate-600`}>
                  {(batch.courses_detail ?? []).map((c) => c.title).join(', ') || '—'}
                </td>
                <td className={`${tdClass} text-slate-500 whitespace-nowrap`}>{formatDate(batch.start_date)}</td>
                <td className={`${tdClass} text-slate-500 whitespace-nowrap`}>{formatDate(batch.end_date)}</td>
                <td className={`${tdClass} text-center`}>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      batch.is_active ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {batch.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} count={count} onPage={setPage} />
    </>
  )
}

function StaffTab({ orgId }: { readonly orgId: string }) {
  const [rows, setRows] = useState<ApiStaff[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const requestKey = `${orgId}|${page}`
  const loading = loadedKey !== requestKey

  useEffect(() => {
    let active = true
    getStaffPaginatedApi(orgId, page)
      .then((data) => {
        if (!active) return
        setRows(data.results)
        setCount(data.count)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load staff.')
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey)
      })
    return () => {
      active = false
    }
  }, [orgId, page, requestKey])

  if (loading) return <TabMessage text="Loading staff..." />
  if (error) return <TabMessage text={error} error />
  if (rows.length === 0) return <TabMessage text="No staff found." />

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
              <th className={thClass}>Name</th>
              <th className={thClass}>Email</th>
              <th className={thClass}>Role</th>
              <th className={thClass}>Batches</th>
              <th className={`${thClass} text-center`}>Status</th>
              <th className={thClass}>Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((member) => (
              <tr key={member.id} className="border-b border-slate-100 last:border-0">
                <td className={`${tdClass} font-medium text-slate-800`}>
                  {fullName(member.user_detail?.first_name, member.user_detail?.last_name)}
                </td>
                <td className={`${tdClass} text-slate-600`}>{member.user_detail?.email}</td>
                <td className={`${tdClass} text-slate-600`}>{member.role_detail?.name ?? '—'}</td>
                <td className={`${tdClass} text-slate-600`}>
                  {(member.batch_detail ?? []).map((b) => b.name).join(', ') || '—'}
                </td>
                <td className={`${tdClass} text-center`}>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      member.is_active ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {member.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className={`${tdClass} text-slate-500 whitespace-nowrap`}>{formatDate(member.joined_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} count={count} onPage={setPage} />
    </>
  )
}

function StudentsTab({ orgId }: { readonly orgId: string }) {
  const [rows, setRows] = useState<ApiStudent[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const requestKey = `${orgId}|${page}`
  const loading = loadedKey !== requestKey

  useEffect(() => {
    let active = true
    getOrgStudentsPaginatedApi(orgId, page)
      .then((data) => {
        if (!active) return
        setRows(data.results)
        setCount(data.count)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load students.')
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey)
      })
    return () => {
      active = false
    }
  }, [orgId, page, requestKey])

  if (loading) return <TabMessage text="Loading students..." />
  if (error) return <TabMessage text={error} error />
  if (rows.length === 0) return <TabMessage text="No students found." />

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-slate-200/80">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
              <th className={thClass}>Name</th>
              <th className={thClass}>Email</th>
              <th className={thClass}>Batches</th>
              <th className={`${thClass} text-center`}>Status</th>
              <th className={thClass}>Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((student) => (
              <tr key={student.id} className="border-b border-slate-100 last:border-0">
                <td className={`${tdClass} font-medium text-slate-800`}>
                  {fullName(student.first_name, student.last_name, student.email ?? '—')}
                </td>
                <td className={`${tdClass} text-slate-600`}>{student.email ?? '—'}</td>
                <td className={`${tdClass} text-slate-600`}>
                  {(student.batch_detail ?? []).map((b) => b.name).join(', ') || '—'}
                </td>
                <td className={`${tdClass} text-center`}>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      student.is_active ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {student.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className={`${tdClass} text-slate-500 whitespace-nowrap`}>{formatDate(student.joined_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} count={count} onPage={setPage} />
    </>
  )
}

const TABS: { key: TabKey; label: string; icon: typeof GitBranch }[] = [
  { key: 'batches', label: 'Batches', icon: GitBranch },
  { key: 'staff', label: 'Staff', icon: UserCog },
  { key: 'students', label: 'Students', icon: GraduationCap },
]

export default function OrganizationDetail() {
  const { orgId } = useParams<{ orgId: string }>()
  const navigate = useNavigate()
  const [org, setOrg] = useState<ApiOrganization | null>(null)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<TabKey>('batches')
  const loading = !!orgId && loadedKey !== orgId

  useEffect(() => {
    if (!orgId) return
    let active = true
    getOrganizationByIdApi(orgId)
      .then((data) => {
        if (!active) return
        setOrg(data)
        setError('')
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load organization.')
      })
      .finally(() => {
        if (active) setLoadedKey(orgId)
      })
    return () => {
      active = false
    }
  }, [orgId])

  return (
    <div className="w-full max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <Link
        to="/super-admin/organizations"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand-teal"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to organizations
      </Link>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-500">Loading organization...</p>
      ) : error || !org ? (
        <p className="py-10 text-center text-sm text-red-600">{error || 'Organization not found.'}</p>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-brand-teal/10 flex items-center justify-center">
                <Building2 className="h-6 w-6 text-brand-teal" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-800 tracking-tight">{org.name}</h1>
                <p className="text-sm text-slate-500">
                  {org.code ? `${org.code} · ` : ''}
                  {org.industry || 'Organization'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  if (enterActAs(org)) navigate('/org-admin/home')
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                Act as Admin
              </button>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                  org.is_active ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {org.is_active ? 'Active' : 'Inactive'}
              </span>
            </div>
          </div>

          <PageCard>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-400">Contact Email</dt>
                <dd className="mt-1 text-slate-700 break-all">{org.contact_email}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-400">Contact Phone</dt>
                <dd className="mt-1 text-slate-700">{org.contact_phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-400">Industry</dt>
                <dd className="mt-1 text-slate-700">{org.industry || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase text-slate-400">Created</dt>
                <dd className="mt-1 text-slate-700">{formatDate(org.created_at)}</dd>
              </div>
            </dl>
          </PageCard>

          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {TABS.map(({ key, label, icon: Icon }) => {
              const active = tab === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  aria-pressed={active}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    active ? 'bg-brand-teal text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              )
            })}
          </div>

          <PageCard>
            {orgId && tab === 'batches' && <BatchesTab key="batches" orgId={orgId} />}
            {orgId && tab === 'staff' && <StaffTab key="staff" orgId={orgId} />}
            {orgId && tab === 'students' && <StudentsTab key="students" orgId={orgId} />}
          </PageCard>
        </>
      )}
    </div>
  )
}
