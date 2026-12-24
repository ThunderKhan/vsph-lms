// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { Link } from 'react-router-dom'
import { Settings, User } from 'lucide-react'
import PageCard from '@/components/ui/PageCard'
import ChangePassword from '@/features/shared/ChangePassword'
import { getStoredUser } from '@/lib/auth'

export default function AccountSettings() {
  const user = getStoredUser()

  return (
    <div className="w-full max-w-4xl mx-auto animate-fade-in space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
          <Settings className="h-6 w-6 text-brand-teal" />
          Account Settings
        </h1>
        <p className="text-slate-600 mt-1">Manage your account details and password.</p>
      </div>

      <PageCard title="Account">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-brand-teal/10 flex items-center justify-center">
              <User className="h-5 w-5 text-brand-teal" />
            </div>
            <div>
              <p className="font-semibold text-slate-800">{user?.name || user?.email || '—'}</p>
              <p className="text-sm text-slate-500">{user?.email}</p>
            </div>
          </div>
          <Link
            to="/org-admin/profile"
            className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:border-brand-teal/40 transition"
          >
            Edit Profile
          </Link>
        </div>
      </PageCard>

      <ChangePassword />
    </div>
  )
}
