// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { StrictMode } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  getStoredToken: vi.fn(),
  clearStoredUser: vi.fn(),
  setStoredOrganizations: vi.fn(),
  setStoredUser: vi.fn(),
  setStoredToken: vi.fn(),
  setStoredRefreshToken: vi.fn(),
  clearActAs: vi.fn(),
}))
vi.mock('@/lib/auth', () => auth)
vi.mock('@/lib/actAs', () => ({ clearActAs: auth.clearActAs }))
vi.mock('@/lib/constants', () => ({ ROLE_PATHS: { institute_admin: '/org-admin', trainer: '/trainer', student: '/student' } }))

const fetchMock = vi.fn()
const replaceMock = vi.fn()
const originalLocation = window.location
function payload() {
  return {
    access: 'synthetic-native-access',
    refresh: 'synthetic-native-refresh',
    portal_role: 'org_admin',
    must_change_password: false,
    user: {
      id: 'synthetic-native-account',
      email: 'native@example.invalid',
      first_name: 'Synthetic',
      last_name: 'Account',
      is_active: true,
      is_superuser: false,
      roles: ['org_admin'],
      organizations: [{ org_id: 7, name: 'Synthetic tenant', role: 'org_admin' }],
    },
  }
}
function respond(value: unknown, ok = true) {
  fetchMock.mockResolvedValue({ ok, json: async () => value })
}
async function open() {
  const { default: PortalLogin } = await import('./PortalLogin')
  render(<StrictMode><PortalLogin /></StrictMode>)
}
beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  auth.getStoredToken.mockReset().mockReturnValue(null)
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, replace: replaceMock } })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
})

describe('One-use portal completion', () => {
  it('completes once under StrictMode and enters only the exact native role and organization', async () => {
    respond(payload())
    await open()
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/lms/org-admin/home'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/lms/api/auth/portal/complete/', expect.objectContaining({
      method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' },
    }))
    expect(auth.setStoredOrganizations).toHaveBeenCalledWith([expect.objectContaining({ id: 7, name: 'Synthetic tenant' })])
    expect(auth.setStoredUser).toHaveBeenCalledWith(expect.objectContaining({
      id: 'synthetic-native-account', role: 'institute_admin', roles: ['institute_admin'],
    }))
    expect(auth.setStoredToken).toHaveBeenCalledWith('synthetic-native-access')
    expect(auth.setStoredRefreshToken).toHaveBeenCalledWith('synthetic-native-refresh')
  })

  it('does not replace a previously signed-in account', async () => {
    auth.getStoredToken.mockReturnValue('existing-native')
    respond({}, false)
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign out of your current LMS account')
    expect(fetchMock).toHaveBeenCalledWith('/lms/api/auth/portal/complete/', expect.objectContaining({
      headers: { Accept: 'application/json', Authorization: 'Bearer existing-native' },
    }))
    expect(auth.clearStoredUser).not.toHaveBeenCalled()
    expect(auth.setStoredToken).not.toHaveBeenCalled()
    expect(replaceMock).not.toHaveBeenCalled()
  })

  it('never turns a platform-level response into an LMS portal session', async () => {
    const result = payload()
    result.user.is_superuser = true
    result.portal_role = 'superadmin'
    respond(result)
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not verify your LMS account')
    expect(auth.setStoredToken).not.toHaveBeenCalled()
    expect(replaceMock).not.toHaveBeenCalled()
  })

  it('does not silently overwrite a native session that appeared during completion', async () => {
    auth.getStoredToken.mockReturnValueOnce(null).mockReturnValueOnce(null).mockReturnValue('another-native')
    respond(payload())
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign out of your current LMS account')
    expect(auth.clearStoredUser).not.toHaveBeenCalled()
    expect(auth.setStoredToken).not.toHaveBeenCalled()
  })
})
