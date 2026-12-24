// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const mockGetTeacherDashboardApi = vi.fn()
const mockGetLearnerProgressPaginatedApi = vi.fn()
const mockExportAllLearnerProgressApi = vi.fn()

vi.mock('@/lib/api/organizations', () => ({
  getTeacherDashboardApi: (...args: unknown[]) => mockGetTeacherDashboardApi(...args),
  getLearnerProgressPaginatedApi: (...args: unknown[]) => mockGetLearnerProgressPaginatedApi(...args),
  exportAllLearnerProgressApi: (...args: unknown[]) => mockExportAllLearnerProgressApi(...args),
}))

vi.mock('@/lib/download', () => ({ saveBlob: vi.fn() }))
vi.mock('@/lib/toastApi', () => ({ showToast: vi.fn() }))
vi.mock('@/lib/auth', () => ({
  getStoredOrganizations: () => [{ id: 1 }],
  getStoredUser: () => ({ id: 'admin-1', email: 'admin@acme.edu' }),
}))
vi.mock('../dashboard/analytics/OrganizationAnalytics', () => ({
  default: () => <div>Organization analytics</div>,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Institute Admin Reporting', () => {
  it('shows organization analytics, learner progress and exports the report', async () => {
    mockGetTeacherDashboardApi.mockResolvedValue({
      student_count: 1,
      batch_count: 1,
      course_count: 2,
      pending_evaluations_count: 1,
      average_completion_percentage: 33,
      recent_submissions: [],
    })
    mockGetLearnerProgressPaginatedApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          student_id: 's1',
          learner_name: 'Demo Student',
          course_id: 1,
          course_title: 'Web Development Fundamentals',
          completion_percentage: 45,
          modules_progress: '5/11',
          last_activity: null,
          pending_tasks_count: 2,
        },
      ],
    })
    mockExportAllLearnerProgressApi.mockResolvedValue(new Blob(['xlsx']))

    const { default: Reporting } = await import('../reports/Reporting')
    render(<Reporting />)

    expect(await screen.findByText('Learner progress')).toBeTruthy()
    expect(screen.getByText('Organization analytics')).toBeTruthy()
    expect(screen.getByText('Demo Student')).toBeTruthy()
    expect(screen.getByText('Web Development Fundamentals')).toBeTruthy()
    expect(screen.getByText('45%')).toBeTruthy()
    expect(mockGetLearnerProgressPaginatedApi).toHaveBeenCalledWith('1', 'admin-1', '-last_activity')

    fireEvent.click(screen.getByRole('button', { name: /Export Excel/i }))
    await waitFor(() =>
      expect(mockExportAllLearnerProgressApi).toHaveBeenCalledWith('1', {
        teacherId: 'admin-1',
        ordering: '-last_activity',
      }),
    )
  })
})
