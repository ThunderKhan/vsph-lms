// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import InstituteAdminSidebar from '@/features/institute-admin/layout/InstituteAdminSidebar'
import { getInstituteAdminTitle } from '@/features/institute-admin/nav'
import Header from '@/components/layout/Header'
import { exitActAs, getActAs } from '@/lib/actAs'

export default function InstituteAdminLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const title = getInstituteAdminTitle(pathname)
  const acting = getActAs()

  const handleExitActAs = () => {
    const previous = exitActAs()
    navigate(previous ? `/super-admin/organizations/${previous.orgId}` : '/super-admin/home')
  }

  return (
    <div className="h-full overflow-hidden flex bg-gradient-to-br from-slate-50 via-emerald-50/30 to-slate-50 relative">
      {!collapsed && (
        <div
          aria-hidden
          onClick={() => setCollapsed(true)}
          className="max-md:fixed max-md:inset-0 max-md:bg-black/50 max-md:z-40 md:hidden"
        />
      )}
      <InstituteAdminSidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden w-full">
        <Header
          title={title}
          onToggleSidebar={() => setCollapsed(!collapsed)}
        />
        {acting && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 px-5 py-2 bg-amber-50 border-b border-amber-200 text-sm text-amber-800"
          >
            <span>
              Acting as admin of <strong>{acting.orgName}</strong>
            </span>
            <button
              type="button"
              onClick={handleExitActAs}
              className="px-3 py-1 rounded-lg border border-amber-300 bg-white text-xs font-semibold hover:bg-amber-100"
            >
              Exit to Super Admin
            </button>
          </div>
        )}
        <main className="flex-1 min-h-0 overflow-auto p-6 sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
