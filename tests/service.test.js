import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createFixture } from './fixture.js'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 0, 1)
const ATTACHMENT_A = `sha256:${'a'.repeat(64)}`
const ATTACHMENT_B = `sha256:${'b'.repeat(64)}`

function standardSessions() {
  return [
    {
      id: 'session-old', createdAt: NOW - 60 * DAY, title: 'Old conversation',
      messages: [{ type: 'user/message', time: NOW - 40 * DAY }],
    },
    {
      id: 'session-child', createdAt: NOW - 59 * DAY, parentSession: 'session-old', origin: 'subagent',
      messages: [{ type: 'user/message', time: NOW - 35 * DAY }],
    },
    {
      id: 'session-grand', createdAt: NOW - 58 * DAY, parentSession: 'session-child', origin: 'subagent',
      messages: [{ type: 'user/message', time: NOW - 34 * DAY }],
    },
    {
      id: 'session-fork', createdAt: NOW - 57 * DAY, parentSession: 'session-old',
      messages: [{ type: 'assistant/message', time: NOW - 50 * DAY }],
    },
    {
      id: 'session-recent', createdAt: NOW - 10 * DAY, title: 'Recent conversation',
      messages: [{ type: 'assistant/message', time: NOW - 5 * DAY }],
    },
  ]
}

const STANDARD_ARCHIVED = ['session-old', 'session-recent']

test('a preview counts expired roots, cascade subagents, and keeps forks independent', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    const expired = await fixture.service.preview('expired')
    assert.equal(expired.counts.roots, 1)
    assert.equal(expired.counts.targets, 3)
    assert.equal(expired.roots.length, 1)
    assert.equal(expired.roots[0].sessionId, 'session-old')
    assert.equal(expired.roots[0].title, 'Old conversation')
    assert.equal(expired.roots[0].subagentCount, 2)
    assert.equal(expired.roots[0].targetCount, 3)
    assert.match(expired.fingerprint, /^[a-f0-9]{64}$/)

    const all = await fixture.service.preview('all')
    assert.equal(all.counts.roots, 2)
    assert.equal(all.counts.targets, 4)
    assert.equal(all.roots.find(row => row.sessionId === 'session-old').targetCount, 3)

    const state = await fixture.service.getState({ fresh: true })
    assert.equal(state.archived.total, 2)
    assert.equal(state.archived.roots, 2)
    assert.equal(state.archived.targets, 4)
    assert.equal(state.expired.roots, 1)
    assert.equal(state.capability.status, 'ready')
    assert.equal(state.pending.cleanup, 0)
  } finally {
    await cleanup()
  }
})

test('purging all archived conversations removes roots, nested subagents, workspace slots, and projection rows', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    const all = await fixture.service.preview('all')
    const started = await fixture.service.startManual('all', all.fingerprint)
    assert.equal(started.started, true)
    await fixture.service.waitForIdle()

    for (const id of ['session-old', 'session-child', 'session-grand', 'session-recent']) {
      assert.equal(existsSync(fixture.directoryById.get(id)), false, `${id} directory should be gone`)
    }
    assert.equal(existsSync(fixture.directoryById.get('session-fork')), true, 'an ordinary fork stays independent')
    assert.deepEqual(fixture.workspaceRegistry.list()[0].sessionIds, ['session-fork'])
    assert.equal(fixture.archiveSet.size, 0)
    assert.deepEqual([...fixture.projectionDeletes].sort(), [
      'session-child', 'session-grand', 'session-old', 'session-recent',
    ])
    const removed = fixture.emitted.filter(event => event[0] === 'api-session/removed').map(event => event[1])
    assert.deepEqual([...new Set(removed)].sort(), [
      'session-child', 'session-grand', 'session-old', 'session-recent',
    ])
    const run = fixture.service.history[0]
    assert.equal(run.scope, 'all')
    assert.equal(run.deletedSessions, 4)
    assert.equal(run.deletedRoots, 2)
    assert.equal(run.failedTargets, 0)
    assert.equal(run.ok, true)
    assert.equal(run.errors.length, 0)
    assert.equal(fixture.service.pendingCleanup.size, 0)
    assert.equal(JSON.stringify(run).includes('Old conversation'), false)
    assert.equal(JSON.stringify(run).includes('session-old'), false)
  } finally {
    await cleanup()
  }
})

test('the automatic run deletes only expired conversations', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    fixture.service.settings = { enabled: true, retentionDays: 30 }
    const started = await fixture.service.autoTick('interval')
    assert.equal(started.started, true)
    await fixture.service.waitForIdle()

    for (const id of ['session-old', 'session-child', 'session-grand']) {
      assert.equal(existsSync(fixture.directoryById.get(id)), false, `${id} should be expired`)
    }
    for (const id of ['session-recent', 'session-fork']) {
      assert.equal(existsSync(fixture.directoryById.get(id)), true, `${id} should remain`)
    }
    assert.equal(fixture.archiveSet.has('session-old'), false)
    assert.equal(fixture.archiveSet.has('session-recent'), true)
    assert.equal(fixture.service.history[0].scope, 'expired')
    assert.equal(fixture.service.history[0].deletedSessions, 3)
    assert.equal(fixture.service.history[0].deletedRoots, 1)
  } finally {
    await cleanup()
  }
})

test('confirmation of a changed scope is refused before any deletion', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    const all = await fixture.service.preview('all')
    await fixture.workspaceRegistry.archiveSession('session-fork')
    await assert.rejects(
      fixture.service.startManual('all', all.fingerprint),
      error => error.code === 'plan-changed' && error.status === 409,
    )
    assert.equal(fixture.service.busy, false)
    for (const id of ['session-old', 'session-child', 'session-grand', 'session-fork', 'session-recent']) {
      assert.equal(existsSync(fixture.directoryById.get(id)), true, `${id} must stay`)
    }
  } finally {
    await cleanup()
  }
})

test('settings are persisted and disabling automation leaves a run selection untouched', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    const state = await fixture.service.updateSettings({ enabled: false, retentionDays: 45 })
    assert.equal(state.settings.retentionDays, 45)
    assert.equal(state.settings.enabled, false)
    assert.equal(state.nextCheckAt, null)
    const loaded = await fixture.store.loadSettings()
    assert.deepEqual(loaded.settings, { enabled: false, retentionDays: 45 })
    assert.equal(loaded.issue, null)
    await assert.rejects(
      fixture.service.updateSettings({ retentionDays: 0 }),
      error => error.code === 'settings-invalid' && error.status === 400,
    )
  } finally {
    await cleanup()
  }
})

test('a live archived session is detached before its directory is removed', async () => {
  const { fixture, cleanup } = await createFixture({
    now: NOW,
    sessions: [{
      id: 'session-live', createdAt: NOW - 60 * DAY, title: 'Live conversation',
      messages: [{ type: 'user/message', time: NOW - 40 * DAY }],
    }],
    archived: ['session-live'],
  })
  try {
    let cancelled = false
    const session = { id: 'session-live', header: fixture.snapshotById.get('session-live').header }
    const agent = {
      status: 'idle',
      cancel() { cancelled = true },
      async whenIdle() {},
      scope: { async dispose() {} },
    }
    fixture.liveSessions.set('session-live', session)
    fixture.liveAgents.set('session-live', agent)
    fixture.sessionsService.store.set('session-live', {
      detach() { fixture.liveSessions.delete('session-live') },
    })
    fixture.agentsService.store.set('session-live', { agent })

    const all = await fixture.service.preview('all')
    await fixture.service.startManual('all', all.fingerprint)
    await fixture.service.waitForIdle()

    assert.equal(cancelled, true)
    assert.equal(fixture.liveSessions.has('session-live'), false)
    assert.equal(fixture.liveAgents.has('session-live'), false)
    assert.equal(existsSync(fixture.directoryById.get('session-live')), false)
    assert.equal(fixture.service.history[0].deletedSessions, 1)
  } finally {
    await cleanup()
  }
})

test('attachment cleanup deletes only content unreferenced by remaining sessions', async () => {
  const { fixture, cleanup } = await createFixture({
    now: NOW,
    sessions: [
      {
        id: 'session-old', createdAt: NOW - 60 * DAY, title: 'Old conversation',
        messages: [{ type: 'user/message', time: NOW - 40 * DAY }],
        attachments: [ATTACHMENT_A, ATTACHMENT_B],
      },
      {
        id: 'session-remaining', createdAt: NOW - 20 * DAY,
        messages: [{ type: 'user/message', time: NOW - 10 * DAY }],
        attachments: [ATTACHMENT_B],
      },
    ],
    archived: ['session-old'],
  })
  try {
    const objectA = join(fixture.attachmentRoot, 'objects', 'aa', ATTACHMENT_A.slice('sha256:'.length))
    const objectB = join(fixture.attachmentRoot, 'objects', 'bb', ATTACHMENT_B.slice('sha256:'.length))
    const fileObjectA = join(fixture.attachmentRoot, 'file-objects', 'aa', ATTACHMENT_A.slice('sha256:'.length))
    const aliasesA = join(fixture.attachmentRoot, 'files', 'aa', ATTACHMENT_A.slice('sha256:'.length))
    for (const path of [objectA, objectB, fileObjectA]) {
      await mkdir(join(path, '..'), { recursive: true })
      await writeFile(path, 'bytes')
    }
    await mkdir(aliasesA, { recursive: true })
    await writeFile(join(aliasesA, 'payload.txt'), 'aliased bytes')

    const all = await fixture.service.preview('all')
    await fixture.service.startManual('all', all.fingerprint)
    await fixture.service.waitForIdle()

    assert.equal(existsSync(objectA), false, 'the unreferenced image object is gone')
    assert.equal(existsSync(fileObjectA), false, 'the unreferenced file object is gone')
    assert.equal(existsSync(aliasesA), false, 'the unreferenced alias directory is gone')
    assert.equal(existsSync(objectB), true, 'an attachment still referenced by another session stays')
    assert.equal(fixture.service.history[0].attachmentsDeleted, 1)
    assert.equal(fixture.service.pendingAttachments.size, 0)
  } finally {
    await cleanup()
  }
})

test('a failed metadata cleanup stays pending and is completed by a later run', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    fixture.projectionDeleteFailures.remaining = 100
    const all = await fixture.service.preview('all')
    await fixture.service.startManual('all', all.fingerprint)
    await fixture.service.waitForIdle()

    assert.equal(fixture.service.history[0].failedTargets, 0)
    assert.equal(fixture.service.history[0].pendingCleanup, 4)
    assert.equal(fixture.service.history[0].ok, false)
    assert.equal(fixture.service.pendingCleanup.size, 4)
    for (const id of ['session-old', 'session-child', 'session-grand', 'session-recent']) {
      assert.equal(existsSync(fixture.directoryById.get(id)), false, `${id} data is already deleted`)
    }

    fixture.projectionDeleteFailures.remaining = 0
    const afterwards = await fixture.service.preview('all')
    assert.equal(afterwards.counts.targets, 0)
    await fixture.service.startManual('all', afterwards.fingerprint)
    await fixture.service.waitForIdle()
    assert.equal(fixture.service.pendingCleanup.size, 0)
    assert.equal(fixture.service.history[0].pendingCleanup, 0)
    assert.deepEqual([...fixture.projectionDeletes].sort(), [
      'session-child', 'session-grand', 'session-old', 'session-recent',
    ])
  } finally {
    await cleanup()
  }
})

test('a no-op automatic check does not add a history row', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  try {
    fixture.service.settings.enabled = true
    fixture.service.settings.retentionDays = 3650
    const before = fixture.service.history.length
    await fixture.service.autoTick('interval')
    await fixture.service.waitForIdle()
    assert.equal(fixture.service.history.length, before)
    assert.equal(fixture.service.lastAutoError, null)
  } finally {
    await cleanup()
  }
})

test('an automatic planning failure is surfaced without a history row', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  const originalReadInspection = fixture.service.readInspection
  try {
    fixture.service.settings.enabled = true
    fixture.service.readInspection = async () => {
      const error = new Error('simulated inventory failure')
      error.code = 'inventory-failed'
      throw error
    }
    const result = await fixture.service.autoTick('startup')
    assert.equal(result.started, false)
    assert.equal(fixture.service.lastAutoError.code, 'inventory-failed')
    assert.equal(fixture.service.history.length, 0)
  } finally {
    fixture.service.readInspection = originalReadInspection
    await cleanup()
  }
})

test('an automatic check that arrives during a run is deferred until that run ends', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  let releaseDelete
  const deleteGate = new Promise(resolve => { releaseDelete = resolve })
  const originalDeleteTargetData = fixture.service.deleteTargetData.bind(fixture.service)
  const originalAutoTick = fixture.service.autoTick.bind(fixture.service)
  let deferredCalled = false
  try {
    fixture.service.settings.enabled = true
    fixture.service.settings.retentionDays = 3650
    const all = await fixture.service.preview('all')
    fixture.service.deleteTargetData = async (...args) => {
      await deleteGate
      return originalDeleteTargetData(...args)
    }
    fixture.service.autoTick = async (trigger) => {
      if (trigger === 'deferred') deferredCalled = true
      return originalAutoTick(trigger)
    }
    await fixture.service.startManual('all', all.fingerprint)
    const busyCheck = await fixture.service.autoTick('interval')
    assert.equal(busyCheck.reason, 'busy')
    assert.equal(fixture.service.autoCheckDeferred, true)
    releaseDelete()
    await fixture.service.waitForIdle()
    const deadline = Date.now() + 1000
    while (!deferredCalled && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    assert.equal(deferredCalled, true, 'the deferred check starts when the manual run ends')
    // Let the deferred no-op run settle before the temporary fixture is removed.
    const settleDeadline = Date.now() + 1000
    while (Date.now() < settleDeadline && (fixture.service.busy || fixture.service.autoCheckDeferred)) {
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    await fixture.service.waitForIdle()
    assert.equal(fixture.service.history.length, 1, 'the manual run is recorded and the deferred no-op is not')
  } finally {
    fixture.service.deleteTargetData = originalDeleteTargetData
    fixture.service.autoTick = originalAutoTick
    await cleanup()
  }
})

test('a projection summary avoids replaying an archived log and marks attachments unknown', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  const opened = []
  const originalOpen = fixture.persistence.open.bind(fixture.persistence)
  try {
    fixture.services.sessionProjectionCache = {
      cachedSnapshot(header) {
        if (header.id !== 'session-old') return undefined
        return {
          values: {
            title: 'Cached old conversation',
            timeContext: { lastMessageTime: NOW - 40 * DAY },
          },
        }
      },
    }
    fixture.persistence.open = async (id, ...args) => {
      opened.push(id)
      return originalOpen(id, ...args)
    }
    const preview = await fixture.service.preview('expired')
    assert.equal(preview.counts.roots, 1)
    assert.equal(preview.roots[0].title, 'Cached old conversation')
    assert.equal(opened.includes('session-old'), false, 'the projected root log is not replayed')
    const record = fixture.service.sessionCache.get('session-old')
    assert.equal(record.attachmentsKnown, false)
    assert.deepEqual(record.attachmentIds, [])
  } finally {
    fixture.persistence.open = originalOpen
    await cleanup()
  }
})

test('mtime fallback keeps the first preview fast when no projection exists', async () => {
  const { fixture, cleanup } = await createFixture({ now: NOW, sessions: standardSessions(), archived: STANDARD_ARCHIVED })
  const opened = []
  const originalOpen = fixture.persistence.open.bind(fixture.persistence)
  try {
    fixture.services.sessionProjectionCache = {
      cachedSnapshot() { return undefined },
      cachedPredecessorTitle() { return undefined },
    }
    for (const [id, snapshot] of fixture.snapshotById) {
      const at = id === 'session-old'
        ? new Date(NOW - 40 * DAY)
        : new Date(NOW - 5 * DAY)
      await utimes(snapshot.location.path, at, at)
    }
    fixture.persistence.open = async (id, ...args) => {
      opened.push(id)
      return originalOpen(id, ...args)
    }
    const preview = await fixture.service.preview('expired')
    assert.equal(preview.counts.roots, 1)
    assert.equal(preview.roots[0].sessionId, 'session-old')
    assert.equal(opened.length, 0, 'the fast preview does not replay any archived log')
    const record = fixture.service.sessionCache.get('session-old')
    assert.equal(record.attachmentsKnown, false)
  } finally {
    fixture.persistence.open = originalOpen
    await cleanup()
  }
})
