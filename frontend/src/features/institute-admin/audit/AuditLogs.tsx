// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, History, Loader2, RefreshCw, Search } from 'lucide-react'
import {
  getAuditLogsPaginatedApi,
  getPlatformAuditLogsPaginatedApi,
  type ApiAuditLog,
} from '@/lib/api/organizations'
import { getStoredOrganizations } from '@/lib/auth'
import { showToast } from '@/lib/toastApi'
import PageCard from '@/components/ui/PageCard'

const METHOD_OPTIONS = ['', 'POST', 'PUT', 'PATCH', 'DELETE']

function formatWhen(value: string): string {
  return new Date(value).toLocaleString()
}

export default function AuditLogs({ platform = false }: { readonly platform?: boolean }) {
  const orgId = getStoredOrganizations()[0]?.id
  const [logs, setLogs] = useState<ApiAuditLog[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [method, setMethod] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')
  const pageSize = 20
  const requestKey = `${platform}|${orgId ?? ''}|${page}|${search}|${method}|${reloadKey}`
  const loading = (platform || !!orgId) && loadedKey !== requestKey

  const loadLogs = useCallback(() => {
    if (!platform && !orgId) return
    const params = {
      page,
      search: search || undefined,
      method: method || undefined,
    }
    const request = platform
      ? getPlatformAuditLogsPaginatedApi(params)
      : getAuditLogsPaginatedApi(String(orgId), params)
    request
      .then((data) => {
        setLogs(data.results)
        setCount(data.count)
        setLoadError('')
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Failed to load audit logs.'
        setLoadError(message)
        showToast(message, 'error')
      })
      .finally(() => setLoadedKey(requestKey))
  }, [platform, orgId, page, search, method, requestKey])

  useEffect(() => {
    loadLogs()
  }, [loadLogs])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const handleMethodChange = (value: string) => {
    setMethod(value)
    setPage(1)
  }

  const totalPages = Math.max(1, Math.ceil(count / pageSize))

  return (
    <div className="w-full max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <History className="h-6 w-6 text-brand-teal" />
            {platform ? 'Platform Audit Trail' : 'Audit Logs'}
          </h1>
          <p className="text-slate-600 mt-1">
            {platform
              ? 'Recorded changes across all organizations on the platform.'
              : 'Recorded changes made by members of your organization.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 hover:border-brand-teal/40 shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <label htmlFor="audit-search" className="sr-only">Search audit logs</label>
          <input
            id="audit-search"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by email or path..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
          />
        </div>
        <label htmlFor="audit-method" className="sr-only">Filter by method</label>
        <select
          id="audit-method"
          value={method}
          onChange={(e) => handleMethodChange(e.target.value)}
          className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
        >
          {METHOD_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option || 'All methods'}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-brand-teal text-white text-sm font-semibold hover:opacity-90"
        >
          Search
        </button>
      </form>

      <PageCard>
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-12 text-slate-500">
            <Loader2 className="h-6 w-6 animate-spin text-brand-teal" />
            Loading audit logs...
          </div>
        ) : loadError ? (
          <div className="text-center py-8 text-red-600">
            <AlertCircle className="h-6 w-6 mx-auto mb-2" />
            <p className="text-sm">{loadError}</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-10 text-slate-500 text-sm">
            No audit log entries found.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
                    <th className="py-3 px-4">When</th>
                    {platform && <th className="py-3 px-4">Organization</th>}
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Request</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{formatWhen(log.created_at)}</td>
                      {platform && (
                        <td className="py-3 px-4 text-slate-600">
                          {log.organization_name || log.organization || 'Platform'}
                        </td>
                      )}
                      <td className="py-3 px-4 font-medium text-slate-800">{log.user_email}</td>
                      <td className="py-3 px-4 text-slate-600">{log.action}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                            {log.method}
                          </span>
                          <span className="font-mono text-xs text-slate-500 break-all">{log.path}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            log.status_code >= 200 && log.status_code < 300
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {log.status_code}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{log.ip_address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between pt-4 text-sm text-slate-500">
              <span>
                {count} {count === 1 ? 'entry' : 'entries'} · Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:border-brand-teal/40 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:border-brand-teal/40 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </PageCard>
    </div>
  )
}
