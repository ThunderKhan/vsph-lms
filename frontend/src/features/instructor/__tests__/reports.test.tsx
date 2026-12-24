// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const mockGetTeacherDashboardApi = vi.fn()
const mockGetLearnerProgressPaginatedApi = vi.fn()
const mockGetPublishedCoursesApi = vi.fn()
const mockExportAllLearnerProgressApi = vi.fn()

vi.mock('@/lib/api/organizations', () => ({
  getTeacherDashboardApi: (...args: unknown[]) => mockGetTeacherDashboardApi(...args),
  getLearnerProgressPaginatedApi: (...args: unknown[]) => mockGetLearnerProgressPaginatedApi(...args),
  getPublishedCoursesApi: (...args: unknown[]) => mockGetPublishedCoursesApi(...args),
  exportAllLearnerProgressApi: (...args: unknown[]) => mockExportAllLearnerProgressApi(...args),
}))

const mockSaveBlob = vi.fn()
vi.mock('@/lib/download', () => ({
  saveBlob: (...args: unknown[]) => mockSaveBlob(...args),
}))

vi.mock('@/lib/auth', () => ({
  getStoredOrganizations: () => [{ id: 1 }],
  getStoredUser: () => ({ id: 'teacher-1' }),
}))

vi.mock('@/lib/toastApi', () => ({
  showToast: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Instructor Reports', () => {
  it('shows course performance and exports the report', async () => {
    mockGetTeacherDashboardApi.mockResolvedValue({
      student_count: 2,
      batch_count: 1,
      course_count: 1,
      pending_evaluations_count: 1,
      average_completion_percentage: 45,
      recent_submissions: [],
    })
    mockGetPublishedCoursesApi.mockResolvedValue([{ id: 1, title: 'Course 1' }])
    mockGetLearnerProgressPaginatedApi.mockResolvedValue({
      count: 2,
      next: null,
      previous: null,
      results: [
        {
          student_id: 's1',
          learner_name: 'Alice',
          course_id: 1,
          course_title: 'Course 1',
          completion_percentage: 80,
          modules_progress: '4/5',
          last_activity: null,
          pending_tasks_count: 0,
        },
        {
          student_id: 's2',
          learner_name: 'Bob',
          course_id: 1,
          course_title: 'Course 1',
          completion_percentage: 20,
          modules_progress: '1/5',
          last_activity: null,
          pending_tasks_count: 2,
        },
      ],
    })
    mockExportAllLearnerProgressApi.mockResolvedValue(new Blob(['xlsx']))

    const { default: Reports } = await import('../reports/Reports')
    render(<Reports />)

    expect(await screen.findByText('Course performance')).toBeTruthy()
    expect(screen.getByText('Bob')).toBeTruthy()
    expect(screen.getByText('20% complete')).toBeTruthy()
    expect(screen.getByText('50%')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Export Excel/i }))
    await waitFor(() =>
      expect(mockExportAllLearnerProgressApi).toHaveBeenCalledWith('1', {
        teacherId: 'teacher-1',
        ordering: '-last_activity',
      }),
    )
    expect(mockSaveBlob).toHaveBeenCalled()
  })
})
