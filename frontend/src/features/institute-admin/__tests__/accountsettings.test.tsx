// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/lib/auth', () => ({
  getStoredUser: () => ({ id: 'admin-1', email: 'admin@acme.edu', name: 'Demo Admin' }),
}))
vi.mock('@/lib/api/auth', () => ({ changePasswordApi: vi.fn() }))
vi.mock('@/lib/toastApi', () => ({ showToast: vi.fn() }))

afterEach(() => cleanup())

describe('Institute Admin Account Settings', () => {
  it('shows account details and the change password form', async () => {
    const { default: AccountSettings } = await import('../settings/AccountSettings')
    render(
      <MemoryRouter>
        <AccountSettings />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Account Settings' })).toBeTruthy()
    expect(screen.getByText('Demo Admin')).toBeTruthy()
    expect(screen.getByText('admin@acme.edu')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Edit Profile' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Change Password' })).toBeTruthy()
  })
})
