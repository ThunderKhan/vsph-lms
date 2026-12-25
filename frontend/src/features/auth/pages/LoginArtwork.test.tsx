// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import LoginArtwork from './LoginArtwork'

const OriginalIntersectionObserver = globalThis.IntersectionObserver

afterEach(() => {
  cleanup()
  globalThis.IntersectionObserver = OriginalIntersectionObserver
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function setupVisibleArtwork(desktop: boolean, reducedMotion: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
    matches: query.includes('min-width') ? desktop : reducedMotion,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
  const intersectionDisconnect = vi.fn()
  const resizeDisconnect = vi.fn()
  // The shared test setup defines this global writable but non-configurable.
  globalThis.IntersectionObserver = class {
    constructor(callback: IntersectionObserverCallback) {
      this.observe = () => callback(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      )
    }
    observe: () => void
    disconnect = intersectionDisconnect
  } as unknown as typeof IntersectionObserver
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) {
      this.observe = () => callback([], this as unknown as ResizeObserver)
    }
    observe: () => void
    disconnect = resizeDisconnect
  })
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 720, 560))
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
  let callback: FrameRequestCallback | undefined
  const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(next => {
    callback = next
    return 1
  })
  const cancelFrame = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
  return { getContext, requestFrame, cancelFrame, intersectionDisconnect, resizeDisconnect, nextFrame: () => {
    if (!callback) throw new Error('No requested frame')
    act(() => callback?.(16))
  } }
}

describe('LoginArtwork', () => {
  it.each([
    [false, false],
    [true, true],
  ])('does not animate when desktop=%s and reduced motion=%s', (desktop, reducedMotion) => {
    const harness = setupVisibleArtwork(desktop, reducedMotion)
    const { container, unmount } = render(<LoginArtwork />)
    expect(container.querySelector('canvas')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(harness.requestFrame).not.toHaveBeenCalled()
    expect(harness.getContext).not.toHaveBeenCalled()
    unmount()
    expect(harness.intersectionDisconnect).toHaveBeenCalledOnce()
    expect(harness.resizeDisconnect).toHaveBeenCalledOnce()
  })

  it('leaves the static artwork in place if WebGL is unavailable', () => {
    const harness = setupVisibleArtwork(true, false)
    const { container } = render(<LoginArtwork />)
    expect(harness.requestFrame).toHaveBeenCalledOnce()
    harness.nextFrame()
    expect(harness.getContext).toHaveBeenCalledOnce()
    expect(harness.requestFrame).toHaveBeenCalledOnce()
    expect(container.querySelector('canvas')).not.toHaveAttribute('data-ready')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('cancels a pending animation frame when the artwork unmounts', () => {
    const harness = setupVisibleArtwork(true, false)
    const { unmount } = render(<LoginArtwork />)
    expect(harness.requestFrame).toHaveBeenCalledOnce()
    unmount()
    expect(harness.cancelFrame).toHaveBeenCalledWith(1)
    expect(harness.getContext).not.toHaveBeenCalled()
  })
})
