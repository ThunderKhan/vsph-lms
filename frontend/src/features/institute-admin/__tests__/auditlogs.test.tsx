// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const mockGetAuditLogsPaginatedApi = vi.fn()

vi.mock('@/lib/api/organizations', () => ({
  getAuditLogsPaginatedApi: (...args: unknown[]) => mockGetAuditLogsPaginatedApi(...args),
}))
vi.mock('@/lib/auth', () => ({ getStoredOrganizations: () => [{ id: 1 }] }))
vi.mock('@/lib/toastApi', () => ({ showToast: vi.fn() }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Institute Admin Audit Logs', () => {
  it('lists audit entries and filters by search and method', async () => {
    mockGetAuditLogsPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          user_email: 'admin@acme.edu',
          action: 'Created',
          method: 'POST',
          path: '/api/organizations/1/courses/',
          status_code: 201,
          ip_address: '127.0.0.1',
          created_at: '2026-01-01T10:00:00Z',
        },
      ],
    })

    const { default: AuditLogs } = await import('../audit/AuditLogs')
    render(<AuditLogs />)

    expect(await screen.findByText('admin@acme.edu')).toBeTruthy()
    expect(screen.getByText('/api/organizations/1/courses/')).toBeTruthy()
    expect(screen.getByText('201')).toBeTruthy()
    expect(mockGetAuditLogsPaginatedApi).toHaveBeenCalledWith('1', {
      page: 1,
      search: undefined,
      method: undefined,
    })

    fireEvent.change(screen.getByPlaceholderText(/Search by email or path/), {
      target: { value: 'admin@acme.edu' },
    })
    fireEvent.click(screen.getByRole('button', { name: /^Search$/i }))
    await waitFor(() =>
      expect(mockGetAuditLogsPaginatedApi).toHaveBeenCalledWith('1', {
        page: 1,
        search: 'admin@acme.edu',
        method: undefined,
      }),
    )

    fireEvent.change(screen.getByLabelText('Filter by method'), { target: { value: 'DELETE' } })
    await waitFor(() =>
      expect(mockGetAuditLogsPaginatedApi).toHaveBeenCalledWith('1', {
        page: 1,
        search: 'admin@acme.edu',
        method: 'DELETE',
      }),
    )
  })
})
