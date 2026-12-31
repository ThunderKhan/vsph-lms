// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'

// Keep the anonymous preview outside the real tenant/authentication tree.
// Its lazy bundle never mounts live-data providers, layouts or session code.
const Preview = lazy(() => import('@/features/preview/PublicPreview'))
const AuthenticatedApp = lazy(() => import('@/AuthenticatedApp'))
const PortalLogin = lazy(() => import('@/features/auth/pages/PortalLogin'))

function App() {
  return <BrowserRouter basename="/lms">
    <Suspense fallback={<div className="min-h-screen grid place-items-center" role="status" aria-label="Loading"><Loader2 className="size-8 animate-spin text-brand-teal" /></div>}>
      <Routes>
        <Route path="/preview" element={<Preview />} />
        <Route path="/portal-login" element={<PortalLogin />} />
        <Route path="*" element={<AuthenticatedApp />} />
      </Routes>
    </Suspense>
  </BrowserRouter>
}

export default App
