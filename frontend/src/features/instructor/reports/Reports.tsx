// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Download,
  Loader2,
  TrendingUp,
  Users,
} from 'lucide-react'
import {
  exportAllLearnerProgressApi,
  getLearnerProgressPaginatedApi,
  getPublishedCoursesApi,
  getTeacherDashboardApi,
  type ApiCourse,
  type ApiLearnerProgress,
  type ApiTeacherDashboard,
} from '@/lib/api/organizations'
import { getStoredOrganizations, getStoredUser } from '@/lib/auth'
import { saveBlob } from '@/lib/download'
import { showToast } from '@/lib/toastApi'
import PageCard from '@/components/ui/PageCard'

interface CourseReport {
  id: number
  title: string
  learners: number
  avgCompletion: number
  completed: number
  inProgress: number
  notStarted: number
}

function buildCourseReports(courses: ApiCourse[], progress: ApiLearnerProgress[]): CourseReport[] {
  const grouped = new Map<number, { id: number; title: string; rows: ApiLearnerProgress[] }>()
  courses.forEach((course) => grouped.set(course.id, { id: course.id, title: course.title, rows: [] }))
  progress.forEach((row) => {
    const entry = grouped.get(row.course_id)
    if (entry) {
      entry.rows.push(row)
    } else {
      grouped.set(row.course_id, { id: row.course_id, title: row.course_title, rows: [row] })
    }
  })
  return [...grouped.values()]
    .map(({ id, title, rows }) => {
      const learners = rows.length
      const avgCompletion = learners
        ? Math.round(rows.reduce((sum, row) => sum + row.completion_percentage, 0) / learners)
        : 0
      return {
        id,
        title,
        learners,
        avgCompletion,
        completed: rows.filter((row) => row.completion_percentage >= 100).length,
        inProgress: rows.filter((row) => row.completion_percentage > 0 && row.completion_percentage < 100).length,
        notStarted: rows.filter((row) => row.completion_percentage === 0).length,
      }
    })
    .sort((a, b) => b.learners - a.learners || a.title.localeCompare(b.title))
}

export default function Reports() {
  const orgId = getStoredOrganizations()[0]?.id
  const teacherId = getStoredUser()?.id
  const [dashboard, setDashboard] = useState<ApiTeacherDashboard | null>(null)
  const [progress, setProgress] = useState<ApiLearnerProgress[]>([])
  const [courses, setCourses] = useState<ApiCourse[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')
  const [exporting, setExporting] = useState(false)
  const requestKey = `${orgId ?? ''}|${teacherId ?? ''}|${reloadKey}`
  const loading = !!orgId && !!teacherId && loadedKey !== requestKey

  const loadReport = useCallback(() => {
    if (!orgId || !teacherId) return
    Promise.all([
      getTeacherDashboardApi(String(orgId), String(teacherId)),
      getLearnerProgressPaginatedApi(String(orgId), String(teacherId), '-last_activity'),
      getPublishedCoursesApi(String(orgId)),
    ])
      .then(([dashboardData, progressPage, courseList]) => {
        setDashboard(dashboardData)
        // shortcut: first page of learner progress only (backend page size), paginate when cohorts grow
        setProgress(progressPage.results)
        setCourses(courseList)
        setLoadError('')
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Failed to load report data.')
      })
      .finally(() => setLoadedKey(requestKey))
  }, [orgId, teacherId, requestKey])

  useEffect(() => {
    loadReport()
  }, [loadReport])

  const courseReports = useMemo(() => buildCourseReports(courses, progress), [courses, progress])

  const needsAttention = useMemo(
    () =>
      [...progress]
        .filter((row) => row.completion_percentage < 50)
        .sort((a, b) => a.completion_percentage - b.completion_percentage)
        .slice(0, 10),
    [progress],
  )

  const overallAvg = progress.length
    ? Math.round(progress.reduce((sum, row) => sum + row.completion_percentage, 0) / progress.length)
    : 0

  const handleExport = async () => {
    if (!orgId || !teacherId) {
      showToast('Unable to export: missing teacher information.', 'error')
      return
    }
    setExporting(true)
    try {
      const blob = await exportAllLearnerProgressApi(String(orgId), {
        teacherId: String(teacherId),
        ordering: '-last_activity',
      })
      saveBlob(blob, `training-report-${new Date().toISOString().slice(0, 10)}.xlsx`)
      showToast('Report export started.', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export report.', 'error')
    } finally {
      setExporting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-brand-teal" />
        <p className="font-medium">Loading reports...</p>
      </div>
    )
  }

  return (
    <div className="w-full max-w-5xl lg:max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-brand-teal" />
            Reports
          </h1>
          <p className="text-slate-600 mt-1">Training performance summary across your courses and learners.</p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || progress.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-teal text-white font-medium hover:opacity-90 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exporting ? 'Exporting...' : 'Export Excel'}
        </button>
      </div>

      {loadError ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center text-red-700">
          <AlertCircle className="h-6 w-6 mx-auto mb-2" />
          <p className="text-sm font-medium mb-3">{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-4 py-2 rounded-xl bg-white border border-red-200 text-sm font-semibold hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-2 p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="h-10 w-10 rounded-xl bg-brand-green/10 flex items-center justify-center">
                <Users className="h-5 w-5 text-brand-green" />
              </div>
              <p className="text-xl font-bold text-slate-800">{dashboard?.student_count ?? 0}</p>
              <p className="text-sm text-slate-500">Students</p>
            </div>
            <div className="flex flex-col gap-2 p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="h-10 w-10 rounded-xl bg-brand-teal/10 flex items-center justify-center">
                <BookOpen className="h-5 w-5 text-brand-teal" />
              </div>
              <p className="text-xl font-bold text-slate-800">{dashboard?.course_count ?? courses.length}</p>
              <p className="text-sm text-slate-500">Courses</p>
            </div>
            <div className="flex flex-col gap-2 p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="h-10 w-10 rounded-xl bg-brand-lavender/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-brand-lavender" />
              </div>
              <p className="text-xl font-bold text-slate-800">
                {dashboard?.average_completion_percentage ?? overallAvg}%
              </p>
              <p className="text-sm text-slate-500">Average Completion</p>
            </div>
            <div className="flex flex-col gap-2 p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="h-10 w-10 rounded-xl bg-amber-100 flex items-center justify-center">
                <ClipboardCheck className="h-5 w-5 text-amber-600" />
              </div>
              <p className="text-xl font-bold text-slate-800">{dashboard?.pending_evaluations_count ?? 0}</p>
              <p className="text-sm text-slate-500">Pending Evaluations</p>
            </div>
          </div>

          <PageCard title="Course performance">
            {courseReports.length === 0 ? (
              <p className="text-sm text-slate-500">No learner progress to report yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
                      <th className="py-3 px-4">Course</th>
                      <th className="py-3 px-4 text-center">Learners</th>
                      <th className="py-3 px-4">Avg Completion</th>
                      <th className="py-3 px-4 text-center">Completed</th>
                      <th className="py-3 px-4 text-center">In Progress</th>
                      <th className="py-3 px-4 text-center">Not Started</th>
                    </tr>
                  </thead>
                  <tbody>
                    {courseReports.map((report) => (
                      <tr key={report.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 px-4 font-medium text-slate-800">{report.title}</td>
                        <td className="py-3 px-4 text-center text-slate-600">{report.learners}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 min-w-[140px]">
                            <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-brand-teal rounded-full"
                                style={{ width: `${report.avgCompletion}%` }}
                              />
                            </div>
                            <span className="text-sm font-medium text-slate-700 w-10 text-right">
                              {report.avgCompletion}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center text-emerald-600 font-medium">{report.completed}</td>
                        <td className="py-3 px-4 text-center text-slate-600">{report.inProgress}</td>
                        <td className="py-3 px-4 text-center text-slate-500">{report.notStarted}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </PageCard>

          <PageCard title="Learners needing attention">
            {needsAttention.length === 0 ? (
              <p className="text-sm text-slate-500">All learners are at or above 50% completion.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {needsAttention.map((row) => (
                  <li key={`${row.student_id}-${row.course_id}`} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-medium text-slate-800">{row.learner_name}</span>
                    <span className="text-sm text-slate-500">{row.course_title}</span>
                    <span className="ml-auto text-sm font-semibold text-amber-600">
                      {row.completion_percentage}% complete
                    </span>
                    {row.pending_tasks_count > 0 && (
                      <span className="text-xs text-slate-500">
                        {row.pending_tasks_count} pending task{row.pending_tasks_count === 1 ? '' : 's'}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </PageCard>
        </>
      )}
    </div>
  )
}
