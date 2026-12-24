// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mockGetPendingEvaluationsApi = vi.fn()
const mockGetPublishedCoursesApi = vi.fn()

vi.mock('@/lib/api/organizations', () => ({
  getPendingEvaluationsApi: (...args: unknown[]) => mockGetPendingEvaluationsApi(...args),
  getPublishedCoursesApi: (...args: unknown[]) => mockGetPublishedCoursesApi(...args),
}))
vi.mock('@/lib/auth', () => ({
  getStoredOrganizations: () => [{ id: 1 }],
  getStoredUser: () => ({ id: 't1', email: 'trainer@acme.edu', role: 'trainer' }),
}))
vi.mock('@/lib/toastApi', () => ({ showToast: vi.fn() }))
vi.mock('../progress/components/EvaluateSubmissionsDrawer', () => ({
  default: () => <div data-testid="evaluate-drawer">Evaluate Drawer</div>,
}))
import Assessments from '../assessments/Assessments'

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderAssessments() {
  return render(
    <MemoryRouter>
      <Assessments />
    </MemoryRouter>,
  )
}

describe('Instructor Assessments & Grading', () => {
  it('lists pending assessments and opens the grade drawer', async () => {
    mockGetPendingEvaluationsApi.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 42,
          student_id: 's1',
          student_name: 'Demo Student',
          student_email: 's@acme.edu',
          task_title: 'React Task',
          node_id: 7,
          node_title: 'Components',
          module_id: 3,
          module_title: 'Web Development Fundamentals',
          submitted_at: '2026-01-01T10:00:00Z',
          status: 'Pending',
          file_url: null,
          feedback: null,
        },
      ],
    })
    mockGetPublishedCoursesApi.mockResolvedValue([
      { id: 1, title: 'Web Development Fundamentals' },
    ])

    renderAssessments()

    await waitFor(() =>
      expect(screen.getByText('Demo Student')).toBeTruthy(),
    )
    expect(screen.getByText('React Task')).toBeTruthy()
    expect(screen.getByText('Web Development Fundamentals')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Grade/i })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Grade/i }))
    await waitFor(() =>
      expect(screen.getByTestId('evaluate-drawer')).toBeTruthy(),
    )
  })

  it('shows completed assessments when status filter changes', async () => {
    mockGetPendingEvaluationsApi.mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    })
    mockGetPublishedCoursesApi.mockResolvedValue([])

    renderAssessments()

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'completed' },
    })
    await waitFor(() =>
      expect(mockGetPendingEvaluationsApi).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({ status: 'completed' }),
      ),
    )
  })

  it('shows empty state when there are no assessments', async () => {
    mockGetPendingEvaluationsApi.mockResolvedValue({
      count: 0,
      next: null,
      previous: null,
      results: [],
    })
    mockGetPublishedCoursesApi.mockResolvedValue([])

    renderAssessments()

    expect(await screen.findByText('No assessments to grade.')).toBeTruthy()
  })
})
