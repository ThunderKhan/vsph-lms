// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import logo from '@/assets/vsph-logo-white.webp'
import mark from '@/assets/vsph-mark.webp'

export const APP_NAME = 'TutorLoom'

const SIZES = {
  sm: { logo: 'h-7', box: 'px-2.5 py-1.5' },
  md: { logo: 'h-10', box: 'px-3 py-1.5' },
  lg: { logo: 'h-14', box: 'px-4 py-2.5' },
} as const

interface BrandLogoProps {
  size?: keyof typeof SIZES
  /** Hide the wordmark and show the icon alone, e.g. in the collapsed sidebar. */
  iconOnly?: boolean
  className?: string
}

/** Platform logo: the VSPH wordmark on a dark badge so the white lettering stays legible. */
export default function BrandLogo({ size = 'md', iconOnly = false, className = '' }: Readonly<BrandLogoProps>) {
  if (iconOnly) {
    return (
      <span className={`inline-flex items-center justify-center rounded-lg bg-slate-900 p-1.5 ${className}`}>
        <img src={mark} alt="VSPH" className="h-7 w-7 object-contain" />
      </span>
    )
  }

  const s = SIZES[size]
  return (
    <span className={`inline-flex items-center justify-center rounded-xl bg-slate-900 ${s.box} ${className}`}>
      <img src={logo} alt="VSPH" className={`${s.logo} w-auto object-contain`} />
    </span>
  )
}
