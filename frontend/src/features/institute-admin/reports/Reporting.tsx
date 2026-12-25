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
  getTeacherDashboardApi,
  type ApiLearnerProgress,
  type ApiTeacherDashboard,
} from '@/lib/api/organizations'
import { getStoredOrganizations, getStoredUser } from '@/lib/auth'
import { saveBlob } from '@/lib/download'
import { showToast } from '@/lib/toastApi'
import PageCard from '@/components/ui/PageCard'
import OrganizationAnalytics from '../dashboard/analytics/OrganizationAnalytics'

function formatWhen(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleString()
}

export default function Reporting() {
  const orgId = getStoredOrganizations()[0]?.id
  const adminId = getStoredUser()?.id
  const [dashboard, setDashboard] = useState<ApiTeacherDashboard | null>(null)
  const [progress, setProgress] = useState<ApiLearnerProgress[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [loadError, setLoadError] = useState('')
  const [exporting, setExporting] = useState(false)
  const requestKey = `${orgId ?? ''}|${adminId ?? ''}|${reloadKey}`
  const loading = !!orgId && !!adminId && loadedKey !== requestKey

  const loadReport = useCallback(() => {
    if (!orgId || !adminId) return
    Promise.all([
      getTeacherDashboardApi(String(orgId), String(adminId)),
      getLearnerProgressPaginatedApi(String(orgId), String(adminId), '-last_activity'),
    ])
      .then(([dashboardData, progressPage]) => {
        setDashboard(dashboardData)
        setProgress(progressPage.results)
        setLoadError('')
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Failed to load reporting data.')
      })
      .finally(() => setLoadedKey(requestKey))
  }, [orgId, adminId, requestKey])

  useEffect(() => {
    loadReport()
  }, [loadReport])

  const summary = useMemo(() => {
    const avgCompletion = progress.length
      ? Math.round(progress.reduce((sum, row) => sum + row.completion_percentage, 0) / progress.length)
      : 0
    return {
      avgCompletion,
      completed: progress.filter((row) => row.completion_percentage >= 100).length,
      pendingTasks: progress.reduce((sum, row) => sum + row.pending_tasks_count, 0),
    }
  }, [progress])

  const handleExport = async () => {
    if (!orgId || !adminId) {
      showToast('Unable to export: missing organization information.', 'error')
      return
    }
    setExporting(true)
    try {
      const blob = await exportAllLearnerProgressApi(String(orgId), {
        teacherId: String(adminId),
        ordering: '-last_activity',
      })
      saveBlob(blob, `organization-report-${new Date().toISOString().slice(0, 10)}.xlsx`)
      showToast('Report export started.', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export report.', 'error')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="w-full max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-brand-teal" />
            Reporting
          </h1>
          <p className="text-slate-600 mt-1">Organization training performance and learner progress.</p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || loading || progress.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-brand-teal text-white font-medium hover:opacity-90 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {exporting ? 'Exporting...' : 'Export Excel'}
        </button>
      </div>

      {orgId && <OrganizationAnalytics orgId={String(orgId)} />}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
          <Loader2 className="h-8 w-8 animate-spin text-brand-teal" />
          <p className="font-medium">Loading learner progress...</p>
        </div>
      ) : loadError ? (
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
              <p className="text-xl font-bold text-slate-800">{dashboard?.course_count ?? 0}</p>
              <p className="text-sm text-slate-500">Courses</p>
            </div>
            <div className="flex flex-col gap-2 p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="h-10 w-10 rounded-xl bg-brand-lavender/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-brand-lavender" />
              </div>
              <p className="text-xl font-bold text-slate-800">
                {dashboard?.average_completion_percentage ?? summary.avgCompletion}%
              </p>
              <p className="text-sm text-slate-500">Average Completion</p>
            </div>
            <div className="flex flex-col gap-2 p-5 bg-white rounded-2xl border border-slate-200/80 shadow-sm">
              <div className="h-10 w-10 rounded-xl bg-amber-100 flex items-center justify-center">
                <ClipboardCheck className="h-5 w-5 text-amber-600" />
              </div>
              <p className="text-xl font-bold text-slate-800">{dashboard?.pending_evaluations_count ?? summary.pendingTasks}</p>
              <p className="text-sm text-slate-500">Pending Evaluations</p>
            </div>
          </div>

          <PageCard title="Learner progress">
            {progress.length === 0 ? (
              <p className="text-sm text-slate-500">No learner progress to report yet.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
                      <th className="py-3 px-4">Learner</th>
                      <th className="py-3 px-4">Course</th>
                      <th className="py-3 px-4">Progress</th>
                      <th className="py-3 px-4 text-center">Completion</th>
                      <th className="py-3 px-4 text-center">Pending Tasks</th>
                      <th className="py-3 px-4">Last Activity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {progress.map((row) => (
                      <tr key={`${row.student_id}-${row.course_id}`} className="border-b border-slate-100 last:border-0">
                        <td className="py-3 px-4 font-medium text-slate-800">{row.learner_name}</td>
                        <td className="py-3 px-4 text-slate-600">{row.course_title}</td>
                        <td className="py-3 px-4 text-slate-600">{row.modules_progress}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2 min-w-[140px]">
                            <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full bg-brand-teal rounded-full"
                                style={{ width: `${Math.min(100, row.completion_percentage)}%` }}
                              />
                            </div>
                            <span className="text-sm font-medium text-slate-700 w-10 text-right">
                              {row.completion_percentage}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-center text-slate-600">{row.pending_tasks_count}</td>
                        <td className="py-3 px-4 text-slate-500">{formatWhen(row.last_activity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </PageCard>
        </>
      )}
    </div>
  )
}
