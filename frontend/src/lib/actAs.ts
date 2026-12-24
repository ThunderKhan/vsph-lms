// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import * as auth from '@/lib/auth'

const ACT_AS_KEY = 'lms-act-as'

interface ActAsBackup {
  user: auth.User
  orgs: auth.StoredOrganization[]
  orgId: number
  orgName: string
}

export interface ActingAs {
  orgId: number
  orgName: string
}

/** The org a superadmin is currently acting as admin of, if any. */
export function getActAs(): ActingAs | null {
  try {
    const raw = localStorage.getItem(ACT_AS_KEY)
    if (!raw) return null
    const backup = JSON.parse(raw) as ActAsBackup
    if (!backup?.orgId || !backup?.orgName || !backup?.user) return null
    return { orgId: backup.orgId, orgName: backup.orgName }
  } catch {
    return null
  }
}

/**
 * Enter the org-admin console as this organization. Stores the superadmin's
 * user/orgs so exiting (or logging out) restores a normal superadmin session.
 */
export function enterActAs(org: {
  id: string | number
  name: string
  logo?: string | null
  primary_color?: string | null
  accent_color?: string | null
}): boolean {
  const user = auth.getStoredUser()
  if (!user || !(user.roles?.includes('superadmin') || user.role === 'superadmin')) {
    return false
  }
  const backup: ActAsBackup = {
    user,
    orgs: auth.getStoredOrganizations(),
    orgId: Number(org.id),
    orgName: org.name,
  }
  localStorage.setItem(ACT_AS_KEY, JSON.stringify(backup))
  auth.setStoredUser({ ...user, role: 'institute_admin', roles: ['institute_admin'] })
  auth.setStoredOrganizations([
    {
      id: Number(org.id),
      name: org.name,
      role: 'org_admin',
      logo: org.logo ?? null,
      primary_color: org.primary_color ?? null,
      accent_color: org.accent_color ?? null,
    },
  ])
  return true
}

/** Restore the superadmin session saved by enterActAs. */
export function exitActAs(): ActingAs | null {
  const acting = getActAs()
  try {
    const raw = localStorage.getItem(ACT_AS_KEY)
    if (raw) {
      const backup = JSON.parse(raw) as ActAsBackup
      auth.setStoredUser(backup.user)
      auth.setStoredOrganizations(backup.orgs)
    }
  } catch {
    // Corrupt backup: just drop the acting state below.
  }
  localStorage.removeItem(ACT_AS_KEY)
  return acting
}

export function clearActAs(): void {
  localStorage.removeItem(ACT_AS_KEY)
}
