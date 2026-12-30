// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

// Every name, event and count in this file is invented for the public preview.
// No data, identifiers or credentials from the live LMS may be added here.
export const organizations = [
  { name: 'Northstar Learning Lab', location: 'Pune', students: 128, staff: 12, status: 'Active', since: '06 Dec 2026' },
  { name: 'Cedar Skills Academy', location: 'Bengaluru', students: 96, staff: 9, status: 'Active', since: '14 Dec 2026' },
  { name: 'Harbor Digital Institute', location: 'Kochi', students: 84, staff: 8, status: 'Active', since: '21 Nov 2026' },
  { name: 'Maple Training Studio', location: 'Jaipur', students: 0, staff: 2, status: 'Inactive', since: '02 Nov 2026' },
] as const

export const batches = [
  { name: 'Data Science Foundations', code: 'DSF-01', learners: 36, courses: 3, progress: 76, trainer: 'Avery Reed', status: 'Active' },
  { name: 'Web Development', code: 'WEB-02', learners: 42, courses: 3, progress: 64, trainer: 'Jordan Lake', status: 'Active' },
  { name: 'Design Fundamentals', code: 'DES-01', learners: 28, courses: 2, progress: 83, trainer: 'Casey Quinn', status: 'Active' },
  { name: 'Career Readiness', code: 'CAR-03', learners: 22, courses: 2, progress: 91, trainer: 'Morgan Ellis', status: 'Completed' },
] as const

export const courses = [
  { title: 'Python Essentials', category: 'Data Science', modules: 8, learners: 36, completion: 78, status: 'Published' },
  { title: 'Working with Data', category: 'Data Science', modules: 6, learners: 36, completion: 74, status: 'Published' },
  { title: 'Modern HTML & CSS', category: 'Web Development', modules: 10, learners: 42, completion: 82, status: 'Published' },
  { title: 'JavaScript Foundations', category: 'Web Development', modules: 9, learners: 42, completion: 46, status: 'Published' },
  { title: 'Design Systems', category: 'Design', modules: 6, learners: 28, completion: 83, status: 'Published' },
  { title: 'Career Launchpad', category: 'Professional Skills', modules: 5, learners: 22, completion: 91, status: 'Published' },
] as const

export const users = [
  { name: 'Avery Reed', email: 'avery@example.invalid', role: 'Trainer', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Jordan Lake', email: 'jordan@example.invalid', role: 'Trainer', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Casey Quinn', email: 'casey@example.invalid', role: 'Trainer', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Morgan Ellis', email: 'morgan@example.invalid', role: 'Trainer', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Riley Hart', email: 'riley@example.invalid', role: 'Student', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Taylor Brooks', email: 'taylor@example.invalid', role: 'Student', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Quinn Rowan', email: 'quinn@example.invalid', role: 'Admin', organization: 'Northstar Learning Lab', status: 'Active' },
  { name: 'Skyler Moss', email: 'skyler@example.invalid', role: 'Student', organization: 'Northstar Learning Lab', status: 'Invited' },
  { name: 'Parker Snow', email: 'parker@example.invalid', role: 'Admin', organization: 'Cedar Skills Academy', status: 'Active' },
  { name: 'Jamie Vale', email: 'jamie@example.invalid', role: 'Trainer', organization: 'Harbor Digital Institute', status: 'Active' },
] as const

export const audit = [
  { time: '29 Dec 2026 · 10:42', actor: 'Quinn Rowan', action: 'Published course', target: 'Python Essentials', scope: 'Northstar Learning Lab' },
  { time: '29 Dec 2026 · 09:15', actor: 'Avery Reed', action: 'Reviewed assessment', target: 'DSF-01', scope: 'Northstar Learning Lab' },
  { time: '28 Dec 2026 · 15:30', actor: 'Jordan Lake', action: 'Updated batch', target: 'WEB-02', scope: 'Northstar Learning Lab' },
  { time: '28 Dec 2026 · 12:12', actor: 'Quinn Rowan', action: 'Enrolled learners', target: 'DES-01', scope: 'Northstar Learning Lab' },
  { time: '28 Dec 2026 · 10:04', actor: 'Parker Snow', action: 'Updated course', target: 'Foundations', scope: 'Cedar Skills Academy' },
  { time: '27 Dec 2026 · 11:20', actor: 'Preview platform operator', action: 'Reviewed organization', target: 'Harbor Digital Institute', scope: 'Platform' },
] as const

export const programs = [
  { title: 'Technology', specialization: 'Data Science', duration: '12 weeks', batches: 1 },
  { title: 'Technology', specialization: 'Web Development', duration: '14 weeks', batches: 1 },
  { title: 'Creative Skills', specialization: 'Design', duration: '10 weeks', batches: 1 },
  { title: 'Professional Development', specialization: 'Career Readiness', duration: '6 weeks', batches: 1 },
] as const
