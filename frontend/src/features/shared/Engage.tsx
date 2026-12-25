// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react'
import { Loader2, MessageSquare } from 'lucide-react'
import { getMyCoursesApi, getPublishedCoursesApi } from '@/lib/api/organizations'
import { getStoredOrganizations } from '@/lib/auth'
import { showToast } from '@/lib/toastApi'
import DiscussionBoard, { type DiscussionCourse } from './DiscussionBoard'

interface EngageProps {
  mode: 'trainer' | 'student'
}

export default function Engage({ mode }: Readonly<EngageProps>) {
  const isTrainer = mode === 'trainer'
  const orgId = getStoredOrganizations()[0]?.id
  const [courses, setCourses] = useState<DiscussionCourse[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const requestKey = `${orgId ?? ''}|${isTrainer}`
  const loading = !!orgId && loadedKey !== requestKey

  useEffect(() => {
    if (!orgId) return
    let cancelled = false
    const loadCourses = async (): Promise<DiscussionCourse[]> => {
      const data = isTrainer
        ? await getPublishedCoursesApi(String(orgId))
        : await getMyCoursesApi(String(orgId))
      return data.map((course) => ({ id: Number(course.id), title: course.title }))
    }
    loadCourses()
      .then((data) => {
        if (!cancelled) setCourses(data)
      })
      .catch((err) => {
        if (!cancelled) showToast(err instanceof Error ? err.message : 'Failed to load courses.', 'error')
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey)
      })
    return () => {
      cancelled = true
    }
  }, [orgId, isTrainer, requestKey])

  return (
    <div className="w-full max-w-5xl lg:max-w-6xl xl:max-w-7xl mx-auto animate-fade-in">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
          <MessageSquare className="h-6 w-6 text-brand-teal" />
          {isTrainer ? 'Engage / Discussion' : 'Interaction & Support'}
        </h1>
        <p className="text-slate-600 mt-1">
          {isTrainer
            ? 'Answer learner questions and keep course conversations going.'
            : 'Ask questions and discuss course topics with your trainer and peers.'}
        </p>
      </div>
      {loading ? (
        <div className="flex items-center gap-3 text-slate-500 py-12">
          <Loader2 className="h-6 w-6 animate-spin text-brand-teal" />
          Loading courses...
        </div>
      ) : (
        <DiscussionBoard courses={courses} />
      )}
    </div>
  )
}
