// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import BrandLogo from '@/components/ui/BrandLogo'
import { clearStoredUser, getStoredToken, setStoredOrganizations, setStoredUser, setStoredToken, setStoredRefreshToken, type UserRole } from '@/lib/auth'
import { clearActAs } from '@/lib/actAs'
import { ROLE_PATHS } from '@/lib/constants'
import type { LoginResponse } from '@/lib/api/auth'

type PortalResponse = LoginResponse & { portal_role: string }
const roles: Record<string, UserRole> = { org_admin: 'institute_admin', teacher: 'trainer', student: 'student' }
/** StrictMode deliberately remounts effects: one completion request per page. */
let completion: Promise<PortalResponse> | undefined
function finishPortalLogin(): Promise<PortalResponse> {
  if (!completion) completion = (async () => {
    const existing = getStoredToken()
    const response = await fetch('/lms/api/auth/portal/complete/', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json', ...(existing ? { Authorization: `Bearer ${existing}` } : {}) },
    })
    if (existing || getStoredToken()) throw new Error('Sign out of your current LMS account, then open LMS from the portal again.')
    if (!response.ok) throw new Error('Could not complete portal sign-in. Open LMS from the portal again.')
    const result = await response.json() as PortalResponse
    const user = result.user
    if (!user || user.is_superuser || user.must_change_password || result.must_change_password || !user.is_active ||
      !result.access || !result.refresh || !user.id || !user.email ||
      !Object.prototype.hasOwnProperty.call(roles, result.portal_role) || user.organizations?.length !== 1 ||
      !Number.isSafeInteger(Number(user.organizations[0].org_id ?? user.organizations[0].id)) ||
      Number(user.organizations[0].org_id ?? user.organizations[0].id) < 1) {
      throw new Error('Could not verify your LMS account. Open LMS from the portal again.')
    }
    return result
  })()
  return completion
}

export default function PortalLogin() {
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    void finishPortalLogin().then(result => {
      if (!active) return
      // Never silently replace an independent or another-tab LMS login.
      if (getStoredToken()) {
        setError('Sign out of your current LMS account, then open LMS from the portal again.')
        return
      }
      const user = result.user, org = user.organizations![0], role = roles[result.portal_role]
      const nativeRoles = (user.roles ?? []).filter(value => Object.prototype.hasOwnProperty.call(roles, value)).map(value => roles[value])
      clearStoredUser()
      clearActAs()
      setStoredOrganizations([{ id: Number(org.org_id ?? org.id), name: org.name, role: org.role,
        logo: org.logo, primary_color: org.primary_color, accent_color: org.accent_color }])
      setStoredUser({ id: user.id, email: user.email, name: `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email,
        role, roles: Array.from(new Set([role, ...nativeRoles])) })
      // These are only native LMS JWTs bound to a server-side LMS session;
      // the portal entitlement, secret and code/verifier never enter storage.
      setStoredToken(result.access)
      setStoredRefreshToken(result.refresh)
      window.location.replace(`/lms${ROLE_PATHS[role]}/home`)
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not complete portal sign-in. Open LMS from the portal again.')
    })
    return () => { active = false }
  }, [])
  return <main className="min-h-screen grid place-items-center p-6 bg-white">
    <section className="max-w-sm text-center space-y-5">
      <BrandLogo />
      <h1 className="text-2xl font-semibold text-gray-900">{error ? 'Portal sign-in unavailable' : 'Opening LMS'}</h1>
      {error ? <><p role="alert" className="text-gray-600">{error}</p>
        <div className="flex flex-col gap-3"><a className="text-brand-teal font-medium" href="/dashboard">Return to the portal</a><a className="text-gray-700" href="/lms/login">Open LMS sign-in</a></div>
      </> : <p role="status" className="flex items-center justify-center gap-2 text-gray-600"><Loader2 aria-hidden="true" className="size-5 animate-spin text-brand-teal motion-reduce:animate-none"/>Verifying your access…</p>}
    </section>
  </main>
}
