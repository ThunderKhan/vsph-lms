// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

const mockGetDiscussionThreadsApi = vi.fn()
const mockCreateDiscussionThreadApi = vi.fn()
const mockCreateDiscussionReplyApi = vi.fn()

vi.mock('@/lib/api/organizations', () => ({
  getDiscussionThreadsApi: (...args: unknown[]) => mockGetDiscussionThreadsApi(...args),
  createDiscussionThreadApi: (...args: unknown[]) => mockCreateDiscussionThreadApi(...args),
  createDiscussionReplyApi: (...args: unknown[]) => mockCreateDiscussionReplyApi(...args),
  getPublishedCoursesApi: vi.fn().mockResolvedValue([{ id: 1, title: 'Course 1' }]),
  getMyCoursesApi: vi.fn().mockResolvedValue([{ id: 1, title: 'Course 1' }]),
}))

vi.mock('@/lib/auth', () => ({
  getStoredOrganizations: () => [{ id: 1 }],
}))

vi.mock('@/lib/toastApi', () => ({
  showToast: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('DiscussionBoard', () => {
  it('loads threads, posts a reply and starts a new discussion', async () => {
    mockGetDiscussionThreadsApi.mockResolvedValue([
      {
        id: 10,
        course: 1,
        title: 'Welcome',
        body: 'Ask questions here.',
        author_name: 'Tina Trainer',
        author_role: 'teacher',
        replies: [],
        reply_count: 0,
        created_at: '2026-01-01T10:00:00Z',
      },
    ])
    mockCreateDiscussionReplyApi.mockResolvedValue({
      id: 20,
      body: 'My reply',
      author_name: 'Sam Student',
      author_role: 'student',
      created_at: '2026-01-01T12:00:00Z',
    })
    mockCreateDiscussionThreadApi.mockResolvedValue({
      id: 11,
      course: 1,
      title: 'New topic',
      body: 'Hello class',
      author_name: 'Tina Trainer',
      author_role: 'teacher',
      replies: [],
      reply_count: 0,
      created_at: '2026-01-01T11:00:00Z',
    })

    const { default: DiscussionBoard } = await import('../DiscussionBoard')
    render(<DiscussionBoard courses={[{ id: 1, title: 'Course 1' }]} />)

    expect(await screen.findByText('Welcome')).toBeTruthy()
    expect(screen.getByText('Tina Trainer')).toBeTruthy()
    expect(mockGetDiscussionThreadsApi).toHaveBeenCalledWith('1', '1')

    fireEvent.change(screen.getByPlaceholderText('Write a reply...'), { target: { value: 'My reply' } })
    fireEvent.click(screen.getByRole('button', { name: /^Reply$/i }))
    await waitFor(() =>
      expect(mockCreateDiscussionReplyApi).toHaveBeenCalledWith('1', '1', 10, { body: 'My reply' }),
    )
    expect(await screen.findByText('My reply')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('Topic title'), { target: { value: 'New topic' } })
    fireEvent.change(screen.getByPlaceholderText(/Share a question/), { target: { value: 'Hello class' } })
    fireEvent.click(screen.getByRole('button', { name: /Post Discussion/i }))
    await waitFor(() =>
      expect(mockCreateDiscussionThreadApi).toHaveBeenCalledWith('1', '1', {
        title: 'New topic',
        body: 'Hello class',
      }),
    )
    expect(await screen.findByText('New topic')).toBeTruthy()
  })
})
