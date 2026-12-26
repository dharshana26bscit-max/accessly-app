import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { db } from './db.mjs'

const PORT = '3089'
const BASE = `http://127.0.0.1:${PORT}/api`

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/health`)
      if (r.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error('Timed out waiting for Accessly API server')
}

async function req(path, opts = {}, cookie = '') {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers || {}),
    },
  })
  const setCookie = res.headers.get('set-cookie')
  const data = await res.json().catch(() => ({}))
  return {
    status: res.status,
    headers: res.headers,
    data,
    cookie: setCookie ? setCookie.split(';')[0] : cookie,
  }
}

async function run() {
  const proc = spawn('node', ['server/index.mjs'], {
    env: { ...process.env, PORT },
    stdio: 'pipe',
  })

  const tempEmail = `smoke_${Date.now()}@accessly.org`
  const tempPlaceId = `pl-suite-${Date.now()}`
  const tempUpdateId = `upd-suite-${Date.now()}`
  const tempAuditId = `aud-suite-${Date.now()}`
  let tempUserId = null
  let tempDiscId = null
  let tempSubId = null

  try {
    await waitForServer()

    // 1. Health + Security Headers
    const health = await req('/health')
    assert.equal(health.status, 200)
    assert.equal(health.data.ok, true)
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(health.headers.get('x-frame-options'), 'DENY')
    console.log('✓ Health & security headers')

    // 2. Auth: request-code, register, session, logout, login
    const codeRes = await req('/auth/request-code', {
      method: 'POST',
      body: JSON.stringify({ email: tempEmail }),
    })
    assert.equal(codeRes.status, 200)
    assert.ok(codeRes.data.demoCode)

    const regRes = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Smoke Tester',
        email: tempEmail,
        password: 'TestPassword@123',
        neighbourhood: 'Maplewood',
        role: 'Resident',
        code: codeRes.data.demoCode,
      }),
    })
    assert.equal(regRes.status, 201)
    assert.ok(regRes.cookie)
    tempUserId = regRes.data.session.userId

    const sessRes = await req('/auth/session', {}, regRes.cookie)
    assert.equal(sessRes.status, 200)
    assert.equal(sessRes.data.session.email, tempEmail)

    const logoutRes = await req('/auth/logout', { method: 'POST' }, regRes.cookie)
    assert.equal(logoutRes.status, 200)

    const loginRes = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: tempEmail, password: 'TestPassword@123' }),
    })
    assert.equal(loginRes.status, 200)
    const userCookie = loginRes.cookie
    console.log('✓ Auth lifecycle (request-code, register, session, logout, login)')

    // 3. Profile & Password
    const profGet = await req('/profile', {}, userCookie)
    assert.equal(profGet.status, 200)
    const profPatch = await req(
      '/profile',
      {
        method: 'PATCH',
        body: JSON.stringify({
          name: 'Smoke Tester Updated',
          neighbourhood: 'Oakridge',
          role: 'Caregiver',
          bio: 'Testing profile updates',
          phone: '+1 555-0100',
          accessibilityNeeds: ['Step-Free Routes'],
        }),
      },
      userCookie,
    )
    assert.equal(profPatch.status, 200)
    assert.equal(profPatch.data.profile.name, 'Smoke Tester Updated')

    const pwRes = await req(
      '/profile/password',
      {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: 'TestPassword@123',
          newPassword: 'TestPassword@456',
        }),
      },
      userCookie,
    )
    assert.equal(pwRes.status, 200)
    console.log('✓ Profile & password management')

    // 4. Submissions, Tracking, Comments, Bookmarks, Edit, Delete
    const subCreate = await req(
      '/submissions',
      {
        method: 'POST',
        body: JSON.stringify({
          type: 'complaint',
          issueSubtype: 'blocked_pathway',
          title: 'Smoke blocked sidewalk',
          location: '500 Oak St',
          neighbourhood: 'Oakridge',
          severity: 'high',
          description: 'End-to-end test blocked sidewalk report.',
        }),
      },
      userCookie,
    )
    assert.equal(subCreate.status, 201)
    tempSubId = subCreate.data.submission.id
    const refCode = subCreate.data.submission.referenceCode

    const trackRes = await req(`/submissions/track/${encodeURIComponent(refCode)}`)
    assert.equal(trackRes.status, 200)

    const cmtRes = await req(
      `/submissions/${tempSubId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({ body: 'Confirmed this blockage.', kind: 'confirm_issue' }),
      },
      userCookie,
    )
    assert.equal(cmtRes.status, 201)

    const bmkRes = await req(
      '/bookmarks/toggle',
      { method: 'POST', body: JSON.stringify({ submissionId: tempSubId }) },
      userCookie,
    )
    assert.equal(bmkRes.status, 200)
    assert.equal(bmkRes.data.bookmarked, true)

    const subPatch = await req(
      `/submissions/${tempSubId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          title: 'Smoke blocked sidewalk updated',
          location: '502 Oak St',
          landmarkNote: 'By bus stop',
          neighbourhood: 'Oakridge',
          severity: 'critical',
          description: 'Updated end-to-end test blocked sidewalk report.',
        }),
      },
      userCookie,
    )
    assert.equal(subPatch.status, 200)
    console.log('✓ Submissions, tracking, comments, bookmarks, and edits')

    // 5. Admin RBAC & Status/Response
    const nonAdmin = await req('/admin/overview', {}, userCookie)
    assert.equal(nonAdmin.status, 403)

    const adminLogin = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@accessly.org', password: 'Admin@2026' }),
    })
    assert.equal(adminLogin.status, 200)
    const adminCookie = adminLogin.cookie

    const adminOverview = await req('/admin/overview', {}, adminCookie)
    assert.equal(adminOverview.status, 200)

    const adminStatus = await req(
      `/admin/submissions/${tempSubId}/status`,
      {
        method: 'POST',
        body: JSON.stringify({ status: 'in_progress', adminNote: 'Crew dispatched' }),
      },
      adminCookie,
    )
    assert.equal(adminStatus.status, 200)
    assert.equal(adminStatus.data.submission.status, 'in_progress')

    const adminResp = await req(
      `/admin/submissions/${tempSubId}/responses`,
      {
        method: 'POST',
        body: JSON.stringify({ body: 'Public update: crew on site.', visibility: 'public' }),
      },
      adminCookie,
    )
    assert.equal(adminResp.status, 201)
    console.log('✓ Admin RBAC, status workflow, and official responses')

    // 6. Notifications
    const notifRes = await req('/notifications', {}, userCookie)
    assert.equal(notifRes.status, 200)
    assert.ok(notifRes.data.notifications.length >= 1)
    console.log('✓ Notifications')

    // 7. Audits + Ownership
    const auditCreate = await req(
      '/audits',
      {
        method: 'POST',
        body: JSON.stringify({
          id: tempAuditId,
          placeId: 'pl-library',
          placeName: 'Maplewood Civic Library',
          neighbourhood: 'Maplewood',
          category: 'Library',
          score: 95,
          ratings: { stepFree: 'yes' },
          note: 'Smoke audit',
          barrierTags: [],
          pointsEarned: 45,
        }),
      },
      userCookie,
    )
    assert.equal(auditCreate.status, 201)

    const mayaLogin = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'maya@accessly.org', password: 'Accessly@2026' }),
    })
    assert.equal(mayaLogin.status, 200)
    const forbiddenAuditDel = await req(`/audits/${tempAuditId}`, { method: 'DELETE' }, mayaLogin.cookie)
    assert.equal(forbiddenAuditDel.status, 403)

    const auditDel = await req(`/audits/${tempAuditId}`, { method: 'DELETE' }, userCookie)
    assert.equal(auditDel.status, 200)
    console.log('✓ Check-in audits & ownership enforcement')

    // 8. Discussions
    const discCreate = await req(
      '/discussions',
      {
        method: 'POST',
        body: JSON.stringify({
          title: 'Smoke discussion thread',
          body: 'Sharing accessibility improvement ideas for Maplewood.',
          topic: 'Sidewalks & Paths',
          neighbourhood: 'Maplewood',
          tags: ['curb-cuts'],
        }),
      },
      userCookie,
    )
    assert.equal(discCreate.status, 201)
    tempDiscId = discCreate.data.discussion.id
    const discReply = await req(
      `/discussions/${tempDiscId}/replies`,
      { method: 'POST', body: JSON.stringify({ body: 'Great idea!' }) },
      userCookie,
    )
    assert.equal(discReply.status, 201)
    console.log('✓ Community discussions & replies')

    // 9. Places, Updates & Preferences
    const placeCreate = await req(
      '/places',
      {
        method: 'POST',
        body: JSON.stringify({
          id: tempPlaceId,
          name: 'Suite Test Hub',
          address: '99 Test Plaza',
          category: 'Community',
          neighbourhood: 'Maplewood',
          score: 90,
          features: ['stepFree'],
          highlights: ['Automated doors'],
          mapX: 50,
          mapY: 50,
        }),
      },
      userCookie,
    )
    assert.equal(placeCreate.status, 201)

    const placeSave = await req(
      '/places/saved/toggle',
      { method: 'POST', body: JSON.stringify({ placeId: tempPlaceId }) },
      userCookie,
    )
    assert.equal(placeSave.status, 200)
    assert.equal(placeSave.data.saved, true)

    const updCreate = await req(
      '/updates',
      {
        method: 'POST',
        body: JSON.stringify({
          id: tempUpdateId,
          type: 'verified',
          title: 'Suite update',
          location: 'Suite Test Hub',
          neighbourhood: 'Maplewood',
          description: 'Verified ramp.',
        }),
      },
      userCookie,
    )
    assert.equal(updCreate.status, 201)

    const updPatch = await req(
      `/updates/${tempUpdateId}`,
      { method: 'PATCH', body: JSON.stringify({ resolved: true }) },
      userCookie,
    )
    assert.equal(updPatch.status, 200)

    const prefPut = await req(
      '/preferences',
      {
        method: 'PUT',
        body: JSON.stringify({
          neighbourhood: 'Oakridge',
          settings: { theme: 'dark', largeText: true, highContrast: false, reducedMotion: false, comfortableSpacing: true },
        }),
      },
      userCookie,
    )
    assert.equal(prefPut.status, 200)
    assert.equal(prefPut.data.settings.theme, 'dark')
    console.log('✓ Places, saved places, community updates & preferences')

    // Cleanup via API / DB
    if (tempSubId) {
      await req(`/submissions/${tempSubId}`, { method: 'DELETE' }, userCookie)
    }
    if (tempDiscId) {
      await req(`/discussions/${tempDiscId}`, { method: 'DELETE' }, userCookie)
    }
    console.log('ALL_FULL_STACK_TESTS_PASSED')
  } finally {
    proc.kill()
    if (tempPlaceId) db.prepare('DELETE FROM places WHERE id = ?').run(tempPlaceId)
    if (tempUpdateId) db.prepare('DELETE FROM community_updates WHERE id = ?').run(tempUpdateId)
    if (tempUserId) db.prepare('DELETE FROM users WHERE id = ?').run(tempUserId)
    db.prepare('DELETE FROM auth_audit_log WHERE email = ?').run(tempEmail)
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
