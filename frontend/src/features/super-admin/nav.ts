// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

const TITLE_MAP: Record<string, string> = {
  '/super-admin/home': 'Platform Overview',
  '/super-admin/organizations': 'Organizations',
  '/super-admin/users': 'Users',
  '/super-admin/audit-logs': 'Platform Audit Trail',
}

export function getSuperAdminTitle(pathname: string): string {
  if (pathname.startsWith('/super-admin/organizations/')) return 'Organization Details'
  if (pathname.startsWith('/super-admin/users/')) return 'User Details'
  return TITLE_MAP[pathname] ?? 'Super Admin'
}
