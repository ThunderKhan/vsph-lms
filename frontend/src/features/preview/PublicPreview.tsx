// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, BarChart3, BookOpen, Building2, CheckCircle2, ClipboardCheck,
  Eye, GitBranch, GraduationCap, History, LayoutDashboard, Search, ShieldCheck,
  UserCog, Users, type LucideIcon,
} from 'lucide-react'
import BrandLogo from '@/components/ui/BrandLogo'
import StatCard from '@/components/ui/StatCard'
import ChartCard from '@/components/ui/charts/ChartCard'
import BarChart from '@/components/ui/charts/BarChart'
import ProgressBar from '@/components/ui/ProgressBar'
import { audit, batches, courses, organizations, programs, users } from './previewData'

type View = 'super-admin' | 'admin'
type Section = 'home' | 'organizations' | 'users' | 'audit' | 'batches' | 'courses' | 'progress' | 'training' | 'reporting'
type Nav = { id: Section; label: string; icon: LucideIcon }

const superNav: Nav[] = [
  { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'organizations', label: 'Organizations', icon: Building2 },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'audit', label: 'Audit Trail', icon: History },
]
const adminNav: Nav[] = [
  { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'batches', label: 'Batches', icon: GitBranch },
  { id: 'users', label: 'Manage Users', icon: Users },
  { id: 'courses', label: 'Courses & Content', icon: BookOpen },
  { id: 'progress', label: 'Course Progress & Review', icon: ClipboardCheck },
  { id: 'training', label: 'Training Structure', icon: GraduationCap },
  { id: 'reporting', label: 'Reporting', icon: BarChart3 },
  { id: 'audit', label: 'Audit Logs', icon: History },
]

const organization = organizations[0].name
const orgUsers = users.filter(user => user.organization === organization)
const orgAudit = audit.filter(event => event.scope === organization)
const countStudents = organizations.reduce((sum, org) => sum + org.students, 0)
const countStaff = organizations.reduce((sum, org) => sum + org.staff, 0)
const orgAdmins = organizations.filter(org => org.status === 'Active').length + 1
const completion = Math.round(courses.reduce((sum, course) => sum + course.completion, 0) / courses.length)

const buttonStyle = 'inline-flex items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vsph-core-blue'

function Status({ value }: Readonly<{ value: string }>) {
  const tone = ['Active', 'Published', 'Completed'].includes(value)
    ? 'bg-emerald-50 text-emerald-800'
    : value === 'Inactive' ? 'bg-slate-100 text-slate-700' : 'bg-amber-50 text-amber-800'
  return <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full whitespace-nowrap text-xs font-medium ${tone}`}><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />{value}</span>
}

type Row = { key: string; search: string; cells: ReactNode[] }

function SampleTable({ title, description, columns, rows, searchable = false }: Readonly<{
  title: string; description: string; columns: string[]; rows: Row[]; searchable?: boolean
}>) {
  const [query, setQuery] = useState('')
  const filtered = rows.filter(row => row.search.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm min-w-0">
      <div className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-slate-800">{title}</h2>
          <p className="text-sm text-slate-500 mt-1">{description}</p>
        </div>
        {searchable && (
          <label className="h-10 flex items-center gap-2 rounded-xl border border-slate-200 px-3 w-full sm:w-64 bg-white text-slate-500">
            <Search className="size-4 shrink-0" aria-hidden />
            <input aria-label={`Search ${title.toLowerCase()}`} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search sample records" className="min-w-0 w-full text-sm text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-vsph-core-blue rounded-sm" />
          </label>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left min-w-max">
          <thead className="bg-slate-50 border-y border-slate-200 text-slate-600">
            <tr>{columns.map(column => <th key={column} scope="col" className="px-5 py-3 font-medium whitespace-nowrap">{column}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map(row => <tr key={row.key} className="hover:bg-slate-50/70">{row.cells.map((cell, index) => <td key={columns[index]} className={`px-5 py-4 whitespace-nowrap ${index === 0 ? 'font-semibold text-slate-800' : 'text-slate-600'}`}>{cell}</td>)}</tr>)}
            {!filtered.length && <tr><td colSpan={columns.length} className="px-5 py-10 text-center text-slate-500">No sample records match your search.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 border-t border-slate-100 text-xs text-slate-500" aria-live="polite">{filtered.length} of {rows.length} sample records · Read-only</p>
    </section>
  )
}

function MetricGrid({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="grid gap-4 grid-cols-2 xl:grid-cols-4">{children}</div>
}

function OrganizationTable() {
  return <SampleTable title="Organizations" description="Example organization directory across the platform." columns={['Organization', 'Location', 'Learners', 'Staff', 'Status', 'Created']} rows={organizations.map(org => ({ key: org.name, search: Object.values(org).join(' '), cells: [org.name, org.location, org.students, org.staff, <Status value={org.status} />, org.since] }))} searchable />
}

function UsersTable({ view }: Readonly<{ view: View }>) {
  return <SampleTable title={view === 'admin' ? 'Manage Users' : 'Users'} description="A selection of fictional learners, trainers and administrators." columns={['Name', 'Email', 'Role', 'Organization', 'Status']} rows={(view === 'admin' ? orgUsers : users).map(user => ({ key: user.email, search: Object.values(user).join(' '), cells: [user.name, user.email, user.role, user.organization, <Status value={user.status} />] }))} searchable />
}

function AuditTable({ view }: Readonly<{ view: View }>) {
  return <SampleTable title={view === 'admin' ? 'Audit Logs' : 'Platform Audit Trail'} description="Illustrative activity, not a record of any real user." columns={['Event time', 'Actor', 'Activity', 'Resource', 'Scope']} rows={(view === 'admin' ? orgAudit : audit).map(event => ({ key: event.time, search: Object.values(event).join(' '), cells: [event.time, event.actor, event.action, event.target, event.scope] }))} searchable />
}

function BatchTable() {
  return <SampleTable title="Batches" description="Training cohorts and example learner enrollment." columns={['Batch', 'Code', 'Trainer', 'Learners', 'Courses', 'Progress', 'Status']} rows={batches.map(batch => ({ key: batch.code, search: Object.values(batch).join(' '), cells: [batch.name, batch.code, batch.trainer, batch.learners, batch.courses, <ProgressBar value={batch.progress} />, <Status value={batch.status} />] }))} searchable />
}

function CoursesTable({ progress = false }: Readonly<{ progress?: boolean }>) {
  return <SampleTable title={progress ? 'Course Progress & Review' : 'Courses & Content'} description={progress ? 'Example aggregate completion across published courses.' : 'Explore a sample course catalog.'} columns={['Course', 'Category', 'Modules', 'Learners', 'Completion', 'Status']} rows={courses.map(course => ({ key: course.title, search: Object.values(course).join(' '), cells: [course.title, course.category, course.modules, course.learners, <ProgressBar value={course.completion} />, <Status value={course.status} />] }))} searchable />
}

function SuperOverview({ navigate }: Readonly<{ navigate: (section: Section) => void }>) {
  return <>
    <MetricGrid>
      <StatCard label="Total Organizations" icon={Building2} value={organizations.length} iconClass="bg-indigo-50 text-indigo-600" />
      <StatCard label="Active Organizations" icon={CheckCircle2} value={3} iconClass="bg-emerald-50 text-emerald-600" />
      <StatCard label="Total Users" icon={Users} value={countStudents + countStaff + 1} />
      <StatCard label="Students" icon={GraduationCap} value={countStudents} iconClass="bg-amber-50 text-amber-600" />
      <StatCard label="New Organizations (30 days)" icon={Building2} value={2} iconClass="bg-sky-50 text-sky-600" />
      <StatCard label="Organization Admins" icon={ShieldCheck} value={orgAdmins} iconClass="bg-violet-50 text-violet-600" />
      <StatCard label="Staff" icon={UserCog} value={countStaff} iconClass="bg-rose-50 text-rose-600" />
    </MetricGrid>
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Learners by organization" subtitle="Illustrative enrollment distribution" icon={BarChart3}><BarChart data={organizations.map(org => ({ label: org.name.split(' ')[0], value: org.students }))} /></ChartCard>
      <ChartCard title="Organization status" subtitle="4 fictional training organizations" icon={Building2}>
        <div className="flex overflow-hidden rounded-full h-4 mt-3" aria-hidden><span className="w-3/4 bg-brand-teal" /><span className="w-1/4 bg-slate-200" /></div>
        <div className="mt-5 flex gap-6 text-sm"><span><b className="text-slate-800">3</b> Active</span><span><b className="text-slate-800">1</b> Inactive</span></div>
        <button className={`${buttonStyle} mt-5 text-vsph-core-blue hover:text-vsph-navy`} onClick={() => navigate('organizations')}>Explore organizations <ArrowRight className="size-4" aria-hidden /></button>
      </ChartCard>
    </div>
    <OrganizationTable />
  </>
}

function AdminOverview({ navigate }: Readonly<{ navigate: (section: Section) => void }>) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {([{ label: 'Manage Users', sub: 'Trainers & Students', section: 'users', icon: Users }, { label: 'Courses & Content', sub: 'Course listing, content library', section: 'courses', icon: GraduationCap }] as const).map(item => <button key={item.section} onClick={() => navigate(item.section)} className="flex items-center gap-3 p-4 text-left bg-white border border-slate-200 rounded-2xl shadow-sm hover:border-brand-teal/50 focus-visible:outline-vsph-core-blue focus-visible:outline-2 transition-colors">
        <span className="size-11 shrink-0 rounded-xl bg-brand-teal/10 text-brand-teal grid place-items-center"><item.icon className="size-5" aria-hidden /></span><span className="min-w-0"><span className="block font-semibold text-slate-800">{item.label}</span><span className="block mt-0.5 text-sm text-slate-500">{item.sub}</span></span><ArrowRight className="size-4 text-slate-400 ml-auto shrink-0" aria-hidden />
      </button>)}
    </div>
    <MetricGrid>
      <StatCard label="Batches" icon={GitBranch} value={batches.length} hint="3 active" />
      <StatCard label="Staff" icon={UserCog} value={organizations[0].staff} iconClass="bg-violet-50 text-violet-600" hint="10 active" />
      <StatCard label="Students" icon={Users} value={organizations[0].students} iconClass="bg-brand-blue/10 text-brand-blue" hint="120 active" />
      <StatCard label="Courses in library" icon={BookOpen} value={courses.length} iconClass="bg-amber-50 text-amber-600" />
    </MetricGrid>
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Students per Batch" subtitle="Enrollment distribution across cohorts" icon={BarChart3}><BarChart data={batches.map(batch => ({ label: batch.name, value: batch.learners }))} /></ChartCard>
      <ChartCard title="Course completion" subtitle="Illustrative learner progression" icon={ClipboardCheck}>
        <div className="flex items-baseline gap-2"><p className="text-3xl font-bold text-vsph-navy">{completion}%</p><span className="text-sm text-slate-500">Average course completion</span></div>
        <div className="mt-4 space-y-4">{courses.slice(0, 3).map(course => <div key={course.title}><p className="text-xs font-medium text-slate-600 mb-1">{course.title}</p><ProgressBar value={course.completion} /></div>)}</div>
      </ChartCard>
    </div>
    <BatchTable />
  </>
}

function SectionContent({ section, view, navigate }: Readonly<{ section: Section; view: View; navigate: (section: Section) => void }>) {
  switch (section) {
    case 'home': return view === 'super-admin' ? <SuperOverview navigate={navigate} /> : <AdminOverview navigate={navigate} />
    case 'organizations': return <OrganizationTable />
    case 'users': return <UsersTable view={view} />
    case 'audit': return <AuditTable view={view} />
    case 'batches': return <BatchTable />
    case 'courses': return <div className="space-y-5"><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{courses.map(course => <article key={course.title} className="border border-slate-200 rounded-2xl bg-white p-5 shadow-sm"><span className="flex items-center justify-between mb-4"><span className="size-10 rounded-xl bg-brand-teal/10 grid place-items-center text-brand-teal"><BookOpen className="size-5" aria-hidden /></span><Status value={course.status} /></span><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{course.category}</p><h2 className="mt-1 font-bold text-slate-800">{course.title}</h2><p className="mt-1 text-sm text-slate-500">{course.modules} modules · {course.learners} learners</p><div className="mt-4"><ProgressBar value={course.completion} /></div></article>)}</div><CoursesTable /></div>
    case 'progress': return <CoursesTable progress />
    case 'training': return <SampleTable title="Training Structure" description="Example programs and specializations." columns={['Program', 'Specialization', 'Duration', 'Batches']} rows={programs.map(program => ({ key: program.specialization, search: Object.values(program).join(' '), cells: [program.title, program.specialization, program.duration, program.batches] }))} searchable />
    case 'reporting': return <div className="space-y-4"><MetricGrid><StatCard label="Learners" icon={Users} value={128} /><StatCard label="Course completion" icon={ClipboardCheck} value={`${completion}%`} /><StatCard label="Active batches" icon={GitBranch} value={3} /><StatCard label="Courses" icon={BookOpen} value={6} /></MetricGrid><ChartCard title="Completion by course" subtitle="Fictional report, not a live export" icon={BarChart3}><BarChart data={courses.map(course => ({ label: course.title, value: course.completion }))} maxBars={6} valueFormatter={value => `${value}%`} /></ChartCard><CoursesTable progress /></div>
  }
}

export default function PublicPreview() {
  const [params, setParams] = useSearchParams()
  const view: View = params.get('view') === 'admin' ? 'admin' : 'super-admin'
  const nav = view === 'admin' ? adminNav : superNav
  const section = nav.find(item => item.id === params.get('section'))?.id ?? 'home'
  const title = section === 'home' ? view === 'admin' ? 'Organization Dashboard' : 'Platform Overview' : nav.find(item => item.id === section)?.label
  const navigate = (id: Section) => setParams({ view, section: id })
  const switchView = (target: View) => setParams({ view: target, section: 'home' })

  return <div className="min-h-screen flex flex-col bg-slate-50 text-slate-800">
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="px-4 md:px-6 py-3 flex flex-wrap gap-x-5 gap-y-3 items-center justify-between">
        <div className="flex items-center gap-2"><BrandLogo size="sm" /><span className="border-l border-slate-200 pl-3 text-xs font-semibold text-slate-600 tracking-wide">LMS PREVIEW</span></div>
        <div role="group" aria-label="Preview view" className="flex rounded-xl bg-slate-100 p-1 border border-slate-200 gap-1">
          {([{ id: 'super-admin', text: 'Super Admin', icon: ShieldCheck }, { id: 'admin', text: 'Admin', icon: Building2 }] as const).map(option => <button type="button" key={option.id} onClick={() => switchView(option.id)} aria-pressed={view === option.id} className={`${buttonStyle} px-3 py-2 ${view === option.id ? 'bg-white text-vsph-navy shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-vsph-navy'}`}><option.icon className="size-4" aria-hidden />{option.text}</button>)}
        </div>
        <Link className={`${buttonStyle} text-vsph-core-blue hover:text-vsph-navy`} to="/login">Go to sign in <ArrowRight className="size-4" aria-hidden /></Link>
      </div>
      <div className="bg-sky-50 text-vsph-navy border-t border-sky-100 px-4 md:px-6 py-2.5 text-sm flex items-start sm:items-center justify-center gap-2"><Eye className="size-4 mt-0.5 shrink-0" aria-hidden /><p><strong>Public preview</strong> · All data is fictional. Read-only; no sign-in required.</p></div>
    </header>
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="md:w-[248px] md:shrink-0 border-b md:border-b-0 md:border-r border-slate-200 bg-white">
        <div className="hidden md:flex items-center gap-3 px-4 pt-6 pb-4">
          <span className="size-10 rounded-xl grid place-items-center bg-brand-teal/10 text-brand-teal shrink-0">{view === 'admin' ? <Building2 className="size-5" aria-hidden /> : <ShieldCheck className="size-5" aria-hidden />}</span>
          <div className="min-w-0"><p className="text-sm font-semibold truncate">{view === 'admin' ? organization : 'Platform administration'}</p><p className="text-xs text-slate-500 mt-0.5">{view === 'admin' ? 'Organization Admin view' : 'Super Admin view'}</p></div>
        </div>
        <nav aria-label="Preview navigation" className="px-3 py-3 md:py-2 flex flex-wrap md:flex-col gap-1">
          {nav.map(item => <button key={item.id} type="button" onClick={() => navigate(item.id)} aria-current={section === item.id ? 'page' : undefined} className={`flex items-center gap-2.5 text-left text-xs md:text-sm rounded-xl px-3 py-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-vsph-core-blue ${section === item.id ? 'bg-brand-teal/10 text-vsph-navy ring-1 ring-brand-teal/25' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}><item.icon className="size-4 md:size-5 shrink-0" aria-hidden />{item.label}</button>)}
        </nav>
        <p className="hidden md:block text-xs text-slate-500 px-5 py-5">Sample workspace · No live records</p>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 md:p-8">
        <div className="w-full max-w-7xl mx-auto space-y-6" key={`${view}/${section}`}>
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div><p className="text-xs text-slate-500 font-medium mb-1.5">{view === 'admin' ? organization : 'All organizations'}</p><h1 className="text-2xl font-bold tracking-tight text-vsph-navy">{title}</h1><p className="mt-1.5 text-sm text-slate-600">{section === 'home' ? view === 'admin' ? 'Snapshot of organization training performance' : 'Key metrics across every organization on the platform' : 'Explore illustrative records in this workspace.'}</p></div>
            <span className="px-3 py-1.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-600">Sample snapshot · Dec 2026</span>
          </div>
          <SectionContent section={section} view={view} navigate={navigate} />
        </div>
      </main>
    </div>
    <footer className="border-t border-slate-200 bg-white text-center text-xs text-slate-500 py-4 px-4">VSPH LMS · Public product preview · Fictional data only</footer>
  </div>
}
