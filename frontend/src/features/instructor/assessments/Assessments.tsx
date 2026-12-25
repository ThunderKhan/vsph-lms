// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardCheck, Loader2, Search, Users } from 'lucide-react'
import Dropdown from '@/components/ui/Dropdown'
import EvaluateSubmissionsDrawer from '../progress/components/EvaluateSubmissionsDrawer'
import {
  getPendingEvaluationsApi,
  getPublishedCoursesApi,
  type ApiAssessmentEvaluation,
  type ApiCourse,
  type ApiQuizEvaluation,
} from '@/lib/api/organizations'
import { getStoredOrganizations, getStoredUser } from '@/lib/auth'
import { showToast } from '@/lib/toastApi'

type Evaluation = ApiAssessmentEvaluation | ApiQuizEvaluation

const isAssessment = (item: Evaluation): item is ApiAssessmentEvaluation =>
  'task_title' in item

const getStatus = (item: Evaluation): string =>
  isAssessment(item)
    ? item.status ?? 'Pending'
    : item.passed == null
      ? 'Pending'
      : item.passed
        ? 'Passed'
        : 'Failed'

export default function Assessments() {
  const orgId = getStoredOrganizations()?.[0]?.id
  const teacherId = getStoredUser()?.id

  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [evaluations, setEvaluations] = useState<Evaluation[]>([])
  const [count, setCount] = useState(0)
  const [courses, setCourses] = useState<ApiCourse[]>([])
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [filterType, setFilterType] = useState<'assessment' | 'quiz' | ''>('assessment')
  const [filterStatus, setFilterStatus] = useState<'pending' | 'completed' | ''>('pending')
  const [filterCourse, setFilterCourse] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [evaluating, setEvaluating] = useState<Evaluation | null>(null)

  const totalPages = Math.max(1, Math.ceil(count / pageSize))
  const requestKey = `${orgId ?? ''}|${teacherId ?? ''}|${filterType}|${filterStatus}|${filterCourse}|${search}|${page}`
  const loading = !!orgId && !!teacherId && loadedKey !== requestKey

  const fetchEvaluations = useCallback(() => {
    if (!orgId || !teacherId) return
    getPendingEvaluationsApi(String(orgId), {
      type: filterType || undefined,
      status: filterStatus || undefined,
      course_id: filterCourse || undefined,
      search: search || undefined,
      page,
    })
      .then((data) => {
        setEvaluations(data.results as Evaluation[])
        setCount(data.count)
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Failed to load assessments.', 'error')
        setEvaluations([])
        setCount(0)
      })
      .finally(() => setLoadedKey(requestKey))
  }, [orgId, teacherId, filterType, filterStatus, filterCourse, search, page, requestKey])

  const fetchCourses = useCallback(() => {
    if (!orgId) return
    getPublishedCoursesApi(String(orgId))
      .then(setCourses)
      .catch(() => {
        // Courses are optional for filtering; fail silently.
      })
  }, [orgId])

  useEffect(() => {
    fetchEvaluations()
  }, [fetchEvaluations])

  useEffect(() => {
    fetchCourses()
  }, [fetchCourses])

  const pendingCount = useMemo(
    () =>
      evaluations.filter((e) => getStatus(e).toLowerCase() === 'pending').length,
    [evaluations],
  )

  const handleGrade = (item: Evaluation) => {
    setEvaluating(item)
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  const handlePageChange = (next: number) => {
    if (next < 1 || next > totalPages) return
    setPage(next)
  }

  const courseIdForDrawer = filterCourse ? Number(filterCourse) : undefined

  return (
    <div className="w-full max-w-6xl xl:max-w-7xl mx-auto animate-fade-in space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-brand-teal" />
            Assessments &amp; Grading
          </h1>
          <p className="text-slate-600 mt-1">
            Review and grade pending student task submissions and quiz attempts.
            {pendingCount > 0 && (
              <span className="ml-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                {pendingCount} pending
              </span>
            )}
          </p>
        </div>
        <Users className="hidden sm:block h-6 w-6 text-slate-400" />
      </div>

      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3 items-end">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <label htmlFor="assessments-search" className="sr-only">Search assessments</label>
          <input
            id="assessments-search"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by student, task, or course..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
          />
        </div>
        <label htmlFor="assessments-type" className="sr-only">Submission type</label>
        <select
          id="assessments-type"
          value={filterType}
          onChange={(e) => {
            setFilterType(e.target.value as 'assessment' | 'quiz' | '')
            setPage(1)
          }}
          className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
        >
          <option value="">All types</option>
          <option value="assessment">Assessments</option>
          <option value="quiz">Quizzes</option>
        </select>
        <label htmlFor="assessments-status" className="sr-only">Status</label>
        <select
          id="assessments-status"
          value={filterStatus}
          onChange={(e) => {
            setFilterStatus(e.target.value as 'pending' | 'completed' | '')
            setPage(1)
          }}
          className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
        >
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
          <option value="">All</option>
        </select>
        <Dropdown
          value={filterCourse}
          options={[
            { value: '', label: 'All courses' },
            ...courses.map((c) => ({ value: String(c.id), label: c.title })),
          ]}
          onChange={(v) => {
            setFilterCourse(v)
            setPage(1)
          }}
          className="sm:w-48"
          label="Course"
        />
        <button
          type="submit"
          className="px-4 py-2.5 rounded-xl bg-brand-teal text-white text-sm font-semibold hover:opacity-90"
        >
          Search
        </button>
      </form>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-slate-500">
          <Loader2 className="h-8 w-8 animate-spin text-brand-teal" />
          <p className="font-medium">Loading assessments...</p>
        </div>
      ) : evaluations.length === 0 ? (
        <div className="p-16 text-center text-slate-500">
          <ClipboardCheck className="h-8 w-8 mx-auto mb-3 text-slate-300" />
          <p className="text-sm">No assessments to grade.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200/80">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs font-semibold uppercase text-slate-500">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Task / Quiz</th>
                  <th className="py-3 px-4">Module</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Score</th>
                  <th className="py-3 px-4 text-right">Submitted</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {evaluations.map((item) => {
                  const title = isAssessment(item) ? item.task_title : item.quiz_name
                  const status = getStatus(item)
                  const isPending =
                    status.toLowerCase() === 'pending' || status.toLowerCase() === 'failed'
                  return (
                    <tr
                      key={item.id}
                      className={`border-b border-slate-100 last:border-0 hover:bg-slate-50/50`}
                    >
                      <td className="py-3 px-4 font-medium text-slate-800">
                        {item.student_name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{item.module_title}</td>
                      <td className="py-3 px-4 truncate max-w-[160px] text-slate-600">
                        {title}
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs truncate max-w-[120px]">
                        {item.node_title}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            isPending
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-slate-600">
                        {isAssessment(item)
                          ? item.awarded_score != null
                            ? `${item.awarded_score} / 100`
                            : '—'
                          : item.score != null
                            ? `${item.score}%`
                            : '—'}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-500 text-xs whitespace-nowrap">
                        {new Date(item.submitted_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isAssessment(item) && isPending ? (
                          <button
                            type="button"
                            onClick={() => handleGrade(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-teal/30 bg-brand-teal/5 px-2.5 py-1.5 text-sm font-medium text-brand-teal hover:bg-brand-teal/10"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            Grade
                          </button>
                        ) : (
                          <span className="text-slate-400 text-xs">Graded</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between pt-4 text-sm text-slate-500">
            <span>
              {count} {count === 1 ? 'submission' : 'submissions'} &nbsp;·&nbsp; Page {page} of{' '}
              {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handlePageChange(page - 1)}
                disabled={page <= 1}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:border-brand-teal/40 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => handlePageChange(page + 1)}
                disabled={page >= totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-medium hover:border-brand-teal/40 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}

      {evaluating !== null && orgId !== undefined && (
        <EvaluateSubmissionsDrawer
          key={String(evaluating.id)}
          open
          onClose={() => setEvaluating(null)}
          orgId={String(orgId)}
          studentId={evaluating.student_id}
          studentName={evaluating.student_name}
          courseId={courseIdForDrawer ?? 0}
          courseTitle={evaluating.module_title}
        />
      )}
    </div>
  )
}
