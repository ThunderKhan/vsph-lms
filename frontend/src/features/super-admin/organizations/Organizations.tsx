// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Plus, Search } from 'lucide-react'
import PageCard from '@/components/ui/PageCard'
import Button from '@/components/ui/Button'
import ConfirmationModal from '@/components/ui/ConfirmationModal'
import { showToast } from '@/lib/toastApi'
import {
  deleteOrganizationApi,
  getOrganizationsPaginatedApi,
  type ApiOrganization,
} from '@/lib/api/organizations'
import OrganizationFormModal from './OrganizationFormModal'
import { enterActAs } from '@/lib/actAs'

const PAGE_SIZE = 20

function formatDate(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString()
}

export default function Organizations() {
  const navigate = useNavigate()
  const [orgs, setOrgs] = useState<ApiOrganization[]>([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ApiOrganization | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ApiOrganization | null>(null)
  const [deleting, setDeleting] = useState(false)

  const requestKey = `${page}|${search}|${reloadKey}`
  const loading = loadedKey !== requestKey

  const loadOrgs = useCallback(() => {
    getOrganizationsPaginatedApi(page, search || undefined)
      .then((data) => {
        setOrgs(data.results)
        setCount(data.count)
        setError('')
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load organizations.')
      })
      .finally(() => {
        setLoadedKey(requestKey)
      })
  }, [page, search, requestKey])

  useEffect(() => {
    loadOrgs()
  }, [loadOrgs])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (org: ApiOrganization) => {
    setEditing(org)
    setFormOpen(true)
  }

  const closeForm = () => {
    setFormOpen(false)
    setEditing(null)
  }

  const handleSaved = () => {
    showToast(editing ? 'Organization updated.' : 'Organization created.', 'success')
    closeForm()
    setReloadKey((k) => k + 1)
  }

  const handleActAs = (org: ApiOrganization) => {
    if (enterActAs(org)) navigate('/org-admin/home')
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteOrganizationApi(String(deleteTarget.id))
      showToast('Organization deleted.', 'success')
      setDeleteTarget(null)
      if (orgs.length === 1 && page > 1) setPage((p) => p - 1)
      else setReloadKey((k) => k + 1)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete organization.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE))

  return (
    <div className="w-full max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Building2 className="h-6 w-6 text-brand-teal" />
            Organizations
          </h1>
          <p className="text-slate-600 mt-1">Every organization on the platform.</p>
        </div>
        <Button onClick={openCreate} leftIcon={<Plus className="h-4 w-4" />}>
          New Organization
        </Button>
      </div>

      <form onSubmit={handleSearch} className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <label htmlFor="org-search" className="sr-only">
            Search organizations
          </label>
          <input
            id="org-search"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, code, email or industry..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-brand-teal text-white text-sm font-semibold hover:opacity-90"
        >
          Search
        </button>
      </form>

      <PageCard>
        {loading ? (
          <p className="py-12 text-center text-slate-500 text-sm">Loading organizations...</p>
        ) : error ? (
          <div className="py-8 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="mt-3 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:border-brand-teal/40"
            >
              Retry
            </button>
          </div>
        ) : orgs.length === 0 ? (
          <p className="py-10 text-center text-slate-500 text-sm">No organizations found.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
                    <th className="py-3 px-4">Organization</th>
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Contact Email</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4">Created</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orgs.map((org) => (
                    <tr key={org.id} className="border-b border-slate-100 last:border-0">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => navigate(`/super-admin/organizations/${org.id}`)}
                          className="font-semibold text-brand-teal hover:underline"
                        >
                          {org.name}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-slate-600">{org.code || '—'}</td>
                      <td className="py-3 px-4 text-slate-600">{org.contact_email}</td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            org.is_active
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {org.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {formatDate(org.created_at)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/super-admin/organizations/${org.id}`)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(org)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-brand-teal hover:bg-brand-teal/10"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleActAs(org)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-amber-700 hover:bg-amber-50"
                          >
                            Act as Admin
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(org)}
                            className="px-2.5 py-1 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between pt-4 text-sm text-slate-500">
              <span>
                {count} {count === 1 ? 'organization' : 'organizations'} · Page {page} of {totalPages}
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

      {formOpen && (
        <OrganizationFormModal
          key={editing ? String(editing.id) : 'new'}
          open
          initial={editing}
          onClose={closeForm}
          onSaved={handleSaved}
        />
      )}

      <ConfirmationModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete organization"
        message={
          <>
            Delete <span className="font-semibold">{deleteTarget?.name}</span>? Members will lose
            access immediately and the organization will be soft-deleted.
          </>
        }
        confirmText="Delete"
        isLoading={deleting}
      />
    </div>
  )
}
