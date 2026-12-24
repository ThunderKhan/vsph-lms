// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { LayoutDashboard, Building2, History, Users } from 'lucide-react'
import Sidebar, { type SidebarNavItem } from '@/components/layout/Sidebar'

const MAIN_NAV: SidebarNavItem[] = [
  { to: '/home', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/organizations', label: 'Organizations', icon: Building2 },
  { to: '/users', label: 'Users', icon: Users },
  { to: '/audit-logs', label: 'Audit Trail', icon: History },
]

interface SuperAdminSidebarProps {
  readonly collapsed: boolean
  readonly onToggle?: () => void
}

export default function SuperAdminSidebar({ collapsed, onToggle }: SuperAdminSidebarProps) {
  return (
    <Sidebar
      basePath="/super-admin"
      navItems={MAIN_NAV}
      collapsed={collapsed}
      onToggle={onToggle}
    />
  )
}
