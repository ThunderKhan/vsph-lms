// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('@/lib/auth', () => ({
  setStoredUser: vi.fn(),
  setStoredToken: vi.fn(),
  setStoredRefreshToken: vi.fn(),
  setStoredOrganizations: vi.fn(),
  getStoredUser: vi.fn().mockReturnValue(null),
}))

vi.mock('@/lib/toastApi', () => ({ showToast: vi.fn() }))
vi.mock('@/lib/auditLog', () => ({ appendLoginAudit: vi.fn() }))
vi.mock('@/lib/api/auth', () => ({ loginApi: vi.fn().mockResolvedValue({}) }))
vi.mock('@/lib/constants', () => ({
  ROLE_PATHS: { super_admin: '/super-admin', institute_admin: '/institute-admin', instructor: '/instructor', student: '/student' },
}))

import Login from './Login'

describe('Login', () => {
  it('renders the welcome message and accessible, empty credential fields', () => {
    render(<MemoryRouter><Login /></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Welcome Back!' })).toBeVisible()
    expect(screen.getByText('Sign in to your learning workspace.')).toBeVisible()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Welcome Back!' })).toHaveAttribute('novalidate')

    const email = screen.getByLabelText(/^email$/i)
    expect(email).toHaveAttribute('type', 'email')
    expect(email).toHaveAttribute('placeholder', 'name@example.com')
    expect(email).toHaveAttribute('autocomplete', 'username')
    expect(email).toHaveAttribute('name', 'email')
    expect(email).toHaveAttribute('spellcheck', 'false')
    expect(email).toHaveAttribute('autocapitalize', 'none')
    expect(email).toBeRequired()
    expect(email).toHaveValue('')

    const password = screen.getByLabelText(/^password$/i)
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveAttribute('autocomplete', 'current-password')
    expect(password).toHaveAttribute('name', 'password')
    expect(password).toBeRequired()
    expect(password).not.toHaveAttribute('placeholder')
    expect(password).toHaveValue('')

    expect(screen.getByRole('button', { name: /^sign in$/i })).toBeEnabled()
    expect(screen.getByRole('link', { name: /forgot password/i })).toHaveAttribute('href', '/forgot-password')
  })

  it('renders the page without crashing', () => {
    const { container } = render(<MemoryRouter><Login /></MemoryRouter>)
    expect(container.firstChild).toBeTruthy()
  })
})
