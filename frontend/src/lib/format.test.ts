// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest'
import { config } from '@/config'
import { toAbsUrl } from './format'
import { resolveOrgLogoUrl } from './tenantUtils'

vi.mock('@/config', () => ({ config: { api: { baseUrl: '/lms/api' } } }))

describe('LMS media public paths', () => {
  it.each(['/lms/api', 'https://app.vsph.in/lms/api'])(
    'preserves the LMS prefix exactly once with %s',
    (base) => {
      config.api.baseUrl = base
      const mount = base.replace(/\/api$/, '')
      for (const resolve of [toAbsUrl, resolveOrgLogoUrl]) {
        expect(resolve('/lms/media/file.png')).toBe(mount + '/media/file.png')
        expect(resolve('/media/file.png')).toBe(mount + '/media/file.png')
        expect(resolve('https://private.example/file.png?signature=demo')).toBe(
          'https://private.example/file.png?signature=demo',
        )
      }
    },
  )
})
