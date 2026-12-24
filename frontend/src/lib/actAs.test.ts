// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, beforeEach } from 'vitest'
import {
  clearStoredUser,
  getStoredOrganizations,
  getStoredUser,
  setStoredOrganizations,
  setStoredUser,
} from './auth'
import { clearActAs, enterActAs, exitActAs, getActAs } from './actAs'

beforeEach(() => {
  localStorage.clear()
})

describe('act as admin', () => {
  it('switches a superadmin to the chosen org and restores the session on exit', () => {
    setStoredUser({
      id: 'u1',
      email: 'super@acme.edu',
      name: 'Super',
      role: 'superadmin',
      roles: ['superadmin', 'institute_admin'],
    })
    setStoredOrganizations([{ id: 1, name: 'Acme', role: 'org_admin' }])

    expect(enterActAs({ id: 2, name: 'Other Org', logo: null })).toBe(true)
    expect(getStoredUser()?.role).toBe('institute_admin')
    expect(getStoredUser()?.roles).toEqual(['institute_admin'])
    expect(getStoredOrganizations()).toEqual([
      expect.objectContaining({ id: 2, name: 'Other Org', role: 'org_admin' }),
    ])
    expect(getActAs()).toEqual({ orgId: 2, orgName: 'Other Org' })

    const previous = exitActAs()
    expect(previous).toEqual({ orgId: 2, orgName: 'Other Org' })
    expect(getStoredUser()?.role).toBe('superadmin')
    expect(getStoredUser()?.roles).toEqual(['superadmin', 'institute_admin'])
    expect(getStoredOrganizations()).toEqual([{ id: 1, name: 'Acme', role: 'org_admin' }])
    expect(getActAs()).toBeNull()
  })

  it('refuses non-superadmins and clears acting state on logout or login', () => {
    setStoredUser({ email: 'a@acme.edu', role: 'institute_admin', roles: ['institute_admin'] })
    setStoredOrganizations([{ id: 1, name: 'Acme', role: 'org_admin' }])
    expect(enterActAs({ id: 2, name: 'Other Org' })).toBe(false)
    expect(getActAs()).toBeNull()

    setStoredUser({ email: 'super@acme.edu', role: 'superadmin', roles: ['superadmin'] })
    enterActAs({ id: 2, name: 'Other Org' })
    clearStoredUser()
    expect(getActAs()).toBeNull()

    setStoredUser({ email: 'super@acme.edu', role: 'superadmin', roles: ['superadmin'] })
    enterActAs({ id: 2, name: 'Other Org' })
    clearActAs()
    expect(getActAs()).toBeNull()
  })
})
