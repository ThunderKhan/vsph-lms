// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const mockGetAdminDashboardApi = vi.fn()
const mockGetOrganizationsPaginatedApi = vi.fn()
const mockCreateOrganizationApi = vi.fn()
const mockUpdateOrganizationApi = vi.fn()
const mockDeleteOrganizationApi = vi.fn()
const mockGetOrganizationByIdApi = vi.fn()
const mockGetBatchesPaginatedApi = vi.fn()
const mockGetStaffPaginatedApi = vi.fn()
const mockGetOrgStudentsPaginatedApi = vi.fn()
const mockGetPlatformAuditLogsPaginatedApi = vi.fn()
const mockGetAuditLogsPaginatedApi = vi.fn()

vi.mock('@/lib/api/organizations', () => ({
  getAdminDashboardApi: (...args: unknown[]) => mockGetAdminDashboardApi(...args),
  getOrganizationsPaginatedApi: (...args: unknown[]) => mockGetOrganizationsPaginatedApi(...args),
  createOrganizationApi: (...args: unknown[]) => mockCreateOrganizationApi(...args),
  updateOrganizationApi: (...args: unknown[]) => mockUpdateOrganizationApi(...args),
  deleteOrganizationApi: (...args: unknown[]) => mockDeleteOrganizationApi(...args),
  getOrganizationByIdApi: (...args: unknown[]) => mockGetOrganizationByIdApi(...args),
  getBatchesPaginatedApi: (...args: unknown[]) => mockGetBatchesPaginatedApi(...args),
  getStaffPaginatedApi: (...args: unknown[]) => mockGetStaffPaginatedApi(...args),
  getOrgStudentsPaginatedApi: (...args: unknown[]) => mockGetOrgStudentsPaginatedApi(...args),
  getPlatformAuditLogsPaginatedApi: (...args: unknown[]) => mockGetPlatformAuditLogsPaginatedApi(...args),
  getAuditLogsPaginatedApi: (...args: unknown[]) => mockGetAuditLogsPaginatedApi(...args),
}))
vi.mock('@/lib/auth', () => ({ getStoredOrganizations: () => [] }))
vi.mock('@/lib/toastApi', () => ({ showToast: vi.fn() }))

const org = {
  id: '1',
  name: 'Acme Academy',
  slug: 'acme-academy',
  code: 'ACME',
  contact_email: 'contact@acme.edu',
  contact_phone: '1234567890',
  industry: 'Education',
  logo: null,
  is_active: true,
  org_admin_email: '',
  created_at: '2026-01-01T00:00:00Z',
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Super Admin console', () => {
  it('renders platform KPIs', async () => {
    mockGetAdminDashboardApi.mockResolvedValue({
      total_organizations: 7,
      total_active_organizations: 5,
      total_new_organizations: 2,
      total_students: 120,
      total_org_admins: 9,
      total_staff: 14,
      total_users: 150,
    })
    const { default: Dashboard } = await import('../dashboard/Dashboard')
    render(<Dashboard />)

    expect(await screen.findByText('Platform Overview')).toBeTruthy()
    expect(await screen.findByText('7')).toBeTruthy()
    expect(screen.getByText('120')).toBeTruthy()
    expect(mockGetAdminDashboardApi).toHaveBeenCalledTimes(1)
  })

  it('lists organizations and creates a new one', async () => {
    mockGetOrganizationsPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [org],
    })
    mockCreateOrganizationApi.mockResolvedValue({ ...org, id: '2', name: 'New Org' })
    const { default: Organizations } = await import('../organizations/Organizations')
    render(
      <MemoryRouter>
        <Organizations />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Acme Academy')).toBeTruthy()
    expect(mockGetOrganizationsPaginatedApi).toHaveBeenCalledWith(1, undefined)

    fireEvent.click(screen.getByRole('button', { name: /New Organization/i }))
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'New Org' } })
    fireEvent.change(screen.getByLabelText(/^Contact Email/), {
      target: { value: 'hello@neworg.com' },
    })
    fireEvent.change(screen.getByLabelText(/^Organization Admin Email/), {
      target: { value: 'admin@neworg.com' },
    })
    fireEvent.change(screen.getByLabelText('Organization Admin Password'), {
      target: { value: 'FirstTime123!' },
    })
    fireEvent.change(screen.getByLabelText('Primary Colour'), {
      target: { value: '#123456' },
    })
    fireEvent.change(screen.getByLabelText('Accent Colour'), {
      target: { value: '#abcdef' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Create Organization/i }))

    await waitFor(() =>
      expect(mockCreateOrganizationApi).toHaveBeenCalledWith({
        name: 'New Org',
        code: '',
        contact_email: 'hello@neworg.com',
        contact_phone: '',
        industry: '',
        primary_color: '#123456',
        accent_color: '#abcdef',
        org_admin_email: 'admin@neworg.com',
        org_admin_password: 'FirstTime123!',
        is_active: true,
      }),
    )
  })

  it('shows organization batches, staff and students tabs', async () => {
    mockGetOrganizationByIdApi.mockResolvedValue(org)
    mockGetBatchesPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          name: 'Batch 1',
          start_date: '2026-01-01',
          end_date: '2026-12-31',
          is_active: true,
          courses_detail: [{ id: 1, title: 'Intro Course' }],
        },
      ],
    })
    mockGetStaffPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          user_detail: { id: 'u1', email: 'trainer@acme.edu', first_name: 'Trainer', last_name: 'One', is_active: true },
          role_detail: { id: 2, name: 'teacher' },
          is_active: true,
          joined_at: '2026-01-02T00:00:00Z',
          batch_detail: [{ id: 1, name: 'Batch 1' }],
        },
      ],
    })
    mockGetOrgStudentsPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 's1',
          email: 'student@acme.edu',
          first_name: 'Student',
          last_name: 'One',
          is_active: true,
          joined_at: '2026-01-03T00:00:00Z',
          batch_detail: [{ id: 1, name: 'Batch 1' }],
        },
      ],
    })
    const { default: OrganizationDetail } = await import('../organizations/OrganizationDetail')
    render(
      <MemoryRouter initialEntries={['/super-admin/organizations/1']}>
        <Routes>
          <Route path="/super-admin/organizations/:orgId" element={<OrganizationDetail />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Acme Academy')).toBeTruthy()
    expect(await screen.findByText('Batch 1')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Staff/i }))
    expect(await screen.findByText('trainer@acme.edu')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Students/i }))
    expect(await screen.findByText('student@acme.edu')).toBeTruthy()
  })

  it('loads platform audit trail entries', async () => {
    mockGetPlatformAuditLogsPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 1,
          organization: null,
          organization_name: 'Platform',
          user_email: 'super@acme.edu',
          action: 'Created',
          method: 'POST',
          path: '/api/organizations/',
          status_code: 201,
          ip_address: '127.0.0.1',
          created_at: '2026-01-01T10:00:00Z',
        },
      ],
    })
    const { default: AuditLogs } = await import('@/features/institute-admin/audit/AuditLogs')
    render(<AuditLogs platform />)

    expect(await screen.findByText('Platform Audit Trail')).toBeTruthy()
    expect(await screen.findByText('super@acme.edu')).toBeTruthy()
    expect(screen.getByText('/api/organizations/')).toBeTruthy()
    expect(mockGetPlatformAuditLogsPaginatedApi).toHaveBeenCalledWith({
      page: 1,
      search: undefined,
      method: undefined,
    })
  })
})
