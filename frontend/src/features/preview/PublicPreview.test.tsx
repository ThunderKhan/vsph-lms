// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from '@/App'

let request: ReturnType<typeof vi.fn>
beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState({}, '', '/lms/preview')
  request = vi.fn().mockRejectedValue(new Error('Preview must not request live data'))
  vi.stubGlobal('fetch', request)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('public LMS preview route', () => {
  it('opens Super Admin without any authentication, browser storage access or API request', async () => {
    const read = vi.spyOn(Storage.prototype, 'getItem')
    const write = vi.spyOn(Storage.prototype, 'setItem')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Platform Overview' })).toBeVisible()
    expect(screen.getByText(/All data is fictional/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Super Admin' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Northstar Learning Lab')).toBeVisible()

    fireEvent.click(screen.getByRole('button', { name: 'Organizations', exact: true }))
    const search = screen.getByRole('textbox', { name: 'Search organizations' })
    fireEvent.change(search, { target: { value: 'cedar' } })
    expect(screen.getByText('Cedar Skills Academy')).toBeVisible()
    expect(screen.queryByText('Northstar Learning Lab')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Users', exact: true }))
    expect(screen.getByText('avery@example.invalid')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Audit Trail', exact: true }))
    expect(screen.getByText('Preview platform operator')).toBeVisible()
    expect(request).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('switches to organization Admin and all sample sections without live requests', async () => {
    render(<App />)
    await screen.findByRole('heading', { name: 'Platform Overview' })
    fireEvent.click(screen.getByRole('button', { name: 'Admin', exact: true }))
    expect(await screen.findByRole('heading', { name: 'Organization Dashboard' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Admin', exact: true })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Manage Users', exact: true }))
    expect(screen.getByText('quinn@example.invalid')).toBeVisible()
    expect(screen.queryByText('parker@example.invalid')).not.toBeInTheDocument()
    for (const [section, data] of [
      ['Batches', 'DSF-01'],
      ['Courses & Content', 'Python Essentials'],
      ['Course Progress & Review', 'JavaScript Foundations'],
      ['Training Structure', 'Career Readiness'],
      ['Reporting', 'Completion by course'],
      ['Audit Logs', 'Published course'],
    ]) {
      fireEvent.click(screen.getByRole('button', { name: section, exact: true }))
      expect(screen.getAllByText(data).length).toBeGreaterThan(0)
    }
    expect(request).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('boundaries restrict section selection to that view and ignore arbitrary paths in the query', async () => {
    window.history.replaceState({}, '', '/lms/preview?view=admin&section=organizations')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Organization Dashboard' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Organizations', exact: true })).not.toBeInTheDocument()
    expect(request).not.toHaveBeenCalled()
  })

  it.each(['/lms/super-admin/home', '/lms/org-admin/home'])('does not unlock the real protected %s route', async path => {
    window.history.replaceState({}, '', path)
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/lms/login'))
    expect(await screen.findByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
    expect(localStorage.getItem('lms-token')).toBeNull()
  })
})
