// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react'
import { Loader2, MessageSquare, Send } from 'lucide-react'
import {
  createDiscussionReplyApi,
  createDiscussionThreadApi,
  getDiscussionThreadsApi,
  type ApiDiscussionThread,
} from '@/lib/api/organizations'
import { getStoredOrganizations } from '@/lib/auth'
import { showToast } from '@/lib/toastApi'

export interface DiscussionCourse {
  id: number
  title: string
}

const ROLE_LABELS: Record<string, string> = {
  teacher: 'Trainer',
  org_admin: 'Admin',
  student: 'Student',
}

function roleLabel(role: string): string {
  return ROLE_LABELS[role] ?? (role || 'Member')
}

function formatWhen(value: string): string {
  return new Date(value).toLocaleString()
}

export default function DiscussionBoard({ courses }: Readonly<{ courses: DiscussionCourse[] }>) {
  const orgId = String(getStoredOrganizations()[0]?.id ?? '')
  const [selectedCourseId, setSelectedCourseId] = useState('')
  const [threads, setThreads] = useState<ApiDiscussionThread[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [posting, setPosting] = useState(false)
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({})
  const [replyingTo, setReplyingTo] = useState<number | null>(null)

  useEffect(() => {
    if (courses.length === 0) {
      setSelectedCourseId('')
      return
    }
    if (!courses.some((c) => String(c.id) === selectedCourseId)) {
      setSelectedCourseId(String(courses[0].id))
    }
  }, [courses, selectedCourseId])

  useEffect(() => {
    if (!orgId || !selectedCourseId) {
      setThreads([])
      return
    }
    let cancelled = false
    setLoading(true)
    setLoadError('')
    getDiscussionThreadsApi(orgId, selectedCourseId)
      .then((data) => {
        if (!cancelled) setThreads(data)
      })
      .catch((err) => {
        if (cancelled) return
        setThreads([])
        setLoadError(err instanceof Error ? err.message : 'Failed to load discussions.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [orgId, selectedCourseId])

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!orgId || !selectedCourseId) return
    const trimmedTitle = title.trim()
    const trimmedBody = body.trim()
    if (!trimmedTitle || !trimmedBody) {
      showToast('Add a title and a message before posting.', 'warning')
      return
    }
    setPosting(true)
    try {
      const created = await createDiscussionThreadApi(orgId, selectedCourseId, {
        title: trimmedTitle,
        body: trimmedBody,
      })
      setThreads((prev) => [created, ...prev])
      setTitle('')
      setBody('')
      showToast('Discussion posted.', 'success')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to post discussion.', 'error')
    } finally {
      setPosting(false)
    }
  }

  const handleReply = async (e: React.FormEvent, threadId: number) => {
    e.preventDefault()
    const draft = (replyDrafts[threadId] ?? '').trim()
    if (!orgId || !selectedCourseId || !draft) return
    setReplyingTo(threadId)
    try {
      const created = await createDiscussionReplyApi(orgId, selectedCourseId, threadId, { body: draft })
      setThreads((prev) =>
        prev.map((thread) =>
          thread.id === threadId
            ? { ...thread, replies: [...thread.replies, created], reply_count: thread.reply_count + 1 }
            : thread,
        ),
      )
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }))
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to post reply.', 'error')
    } finally {
      setReplyingTo(null)
    }
  }

  if (courses.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-10 text-center text-slate-500">
        No courses are available for discussions yet.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
        <label htmlFor="discussion-course" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Course
        </label>
        <select
          id="discussion-course"
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          className="w-full sm:w-96 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-700 focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
        >
          {courses.map((course) => (
            <option key={course.id} value={String(course.id)}>
              {course.title}
            </option>
          ))}
        </select>
      </div>

      <form onSubmit={handleCreateThread} className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-brand-teal" />
          Start a discussion
        </h2>
        <div>
          <label htmlFor="discussion-title" className="sr-only">Topic title</label>
          <input
            id="discussion-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Topic title"
            maxLength={255}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
          />
        </div>
        <div>
          <label htmlFor="discussion-body" className="sr-only">Message</label>
          <textarea
            id="discussion-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share a question or start a topic..."
            rows={3}
            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none resize-y"
          />
        </div>
        <button
          type="submit"
          disabled={posting}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-teal text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {posting ? 'Posting...' : 'Post Discussion'}
        </button>
      </form>

      {loading && (
        <div className="flex items-center justify-center gap-3 py-10 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin text-brand-teal" />
          Loading discussions...
        </div>
      )}

      {!loading && loadError && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 text-sm">
          {loadError}
        </div>
      )}

      {!loading && !loadError && threads.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-10 text-center text-slate-500">
          No discussions yet. Start the first one above.
        </div>
      )}

      {!loading && !loadError && threads.map((thread) => (
        <article key={thread.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
          <header className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="h-8 w-8 rounded-full bg-brand-teal/10 text-brand-teal font-semibold flex items-center justify-center">
              {(thread.author_name || '?')[0].toUpperCase()}
            </span>
            <span className="font-semibold text-slate-700 text-sm">{thread.author_name}</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
              {roleLabel(thread.author_role)}
            </span>
            <span className="ml-auto">{formatWhen(thread.created_at)}</span>
          </header>
          <div>
            <h3 className="text-base font-semibold text-slate-800">{thread.title}</h3>
            <p className="mt-1 text-sm text-slate-600 whitespace-pre-wrap">{thread.body}</p>
          </div>

          {thread.replies.length > 0 && (
            <div className="border-l-2 border-slate-100 pl-4 space-y-3">
              {thread.replies.map((reply) => (
                <div key={reply.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{reply.author_name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                      {roleLabel(reply.author_role)}
                    </span>
                    <span>{formatWhen(reply.created_at)}</span>
                  </div>
                  <p className="mt-1 text-slate-600 whitespace-pre-wrap">{reply.body}</p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(e) => handleReply(e, thread.id)} className="flex flex-col sm:flex-row gap-2">
            <label htmlFor={`reply-${thread.id}`} className="sr-only">Reply to {thread.title}</label>
            <input
              id={`reply-${thread.id}`}
              type="text"
              value={replyDrafts[thread.id] ?? ''}
              onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [thread.id]: e.target.value }))}
              placeholder="Write a reply..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-brand-teal/20 focus:border-brand-teal outline-none"
            />
            <button
              type="submit"
              disabled={replyingTo === thread.id || !(replyDrafts[thread.id] ?? '').trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-brand-teal disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {replyingTo === thread.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Reply
            </button>
          </form>
        </article>
      ))}
    </div>
  )
}
