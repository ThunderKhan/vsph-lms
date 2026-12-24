// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Modal from './Modal'

describe('Modal', () => {
  it('renders nothing when closed', () => {
    const { container } = render(<Modal open={false}>Content</Modal>)
    expect(container.innerHTML).toBe('')
  })

  it('renders children when open', () => {
    render(<Modal open>Hello Modal</Modal>)
    expect(screen.getByText('Hello Modal')).toBeInTheDocument()
  })

  it('shows close button when onClose provided', () => {
    render(<Modal open onClose={() => {}}>Content</Modal>)
    const closeButtons = screen.getAllByLabelText('Close')
    expect(closeButtons.length).toBeGreaterThanOrEqual(1)
  })

  it('renders with aria-modal', () => {
    const { container } = render(<Modal open>Content</Modal>)
    expect(container.querySelector('[aria-modal]')).toBeTruthy()
  })

  it('focuses the first control on open and closes on Escape', () => {
    const onClose = vi.fn()
    render(
      <Modal open onClose={onClose}>
        <button type="button">First</button>
      </Modal>,
    )
    expect(document.activeElement).toBe(screen.getByLabelText('Close'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('cycles Tab focus inside the modal', () => {
    render(
      <Modal open>
        <button type="button">First</button>
        <button type="button">Last</button>
      </Modal>,
    )
    const first = screen.getByRole('button', { name: 'First' })
    const last = screen.getByRole('button', { name: 'Last' })
    last.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
  })

  it('restores focus to the previously focused element on unmount', () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()
    const { unmount } = render(<Modal open>Content</Modal>)
    expect(document.activeElement).not.toBe(trigger)
    unmount()
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })
})
