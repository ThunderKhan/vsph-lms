// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react'
import {
  Building2,
  CheckCircle2,
  GraduationCap,
  PlusCircle,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react'
import StatCard from '@/components/ui/StatCard'
import { getAdminDashboardApi, type ApiAdminDashboard } from '@/lib/api/organizations'

export default function SuperAdminDashboard() {
  const [data, setData] = useState<ApiAdminDashboard | null>(null)
  const [loadedKey, setLoadedKey] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const loading = loadedKey !== reloadKey

  useEffect(() => {
    let active = true
    getAdminDashboardApi()
      .then((res) => {
        if (active) {
          setData(res)
          setError('')
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load platform metrics.')
      })
      .finally(() => {
        if (active) setLoadedKey(reloadKey)
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  const cards = data
    ? [
        { label: 'Total Organizations', value: data.total_organizations, icon: Building2, iconClass: 'bg-indigo-50 text-indigo-600' },
        { label: 'Active Organizations', value: data.total_active_organizations, icon: CheckCircle2, iconClass: 'bg-emerald-50 text-emerald-600' },
        { label: 'New Organizations (30 days)', value: data.total_new_organizations, icon: PlusCircle, iconClass: 'bg-sky-50 text-sky-600' },
        { label: 'Total Users', value: data.total_users, icon: Users, iconClass: 'bg-brand-teal/10 text-brand-teal' },
        { label: 'Students', value: data.total_students, icon: GraduationCap, iconClass: 'bg-amber-50 text-amber-600' },
        { label: 'Organization Admins', value: data.total_org_admins, icon: ShieldCheck, iconClass: 'bg-violet-50 text-violet-600' },
        { label: 'Staff', value: data.total_staff, icon: UserCog, iconClass: 'bg-rose-50 text-rose-600' },
      ]
    : []

  return (
    <div className="w-full max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 tracking-tight">Platform Overview</h1>
        <p className="text-slate-600 mt-1">Key metrics across every organization on the platform</p>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl border border-slate-200/80 bg-white animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 px-4 py-2 rounded-xl bg-white border border-red-200 text-sm font-semibold text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => (
            <StatCard
              key={card.label}
              label={card.label}
              value={card.value}
              icon={card.icon}
              iconClass={card.iconClass}
            />
          ))}
        </div>
      )}
    </div>
  )
}
