import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CleanerStore, validateSettings } from '../lib/store.js'

test('settings validation rejects unsafe or malformed policies', () => {
  assert.deepEqual(validateSettings({ enabled: true, retentionDays: 7 }), { enabled: true, retentionDays: 7 })
  for (const candidate of [
    null,
    [],
    { enabled: 'yes', retentionDays: 30 },
    { enabled: false, retentionDays: 0 },
    { enabled: false, retentionDays: 1.5 },
    { enabled: false, retentionDays: 3651 },
  ]) {
    assert.throws(() => validateSettings(candidate), error => error.code === 'settings-invalid')
  }
})

test('a missing or damaged settings file falls back to safe defaults', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cleaner-store-'))
  try {
    const store = new CleanerStore(root)
    await store.init()
    const missing = await store.loadSettings()
    assert.deepEqual(missing, { settings: { enabled: false, retentionDays: 30 }, issue: null })

    await writeFile(join(root, 'settings.json'), '{ not json')
    const damaged = await store.loadSettings()
    assert.equal(damaged.settings.enabled, false)
    assert.equal(damaged.settings.retentionDays, 30)
    assert.equal(typeof damaged.issue, 'string')

    await store.saveSettings({ enabled: true, retentionDays: 90 })
    const saved = await store.loadSettings()
    assert.deepEqual(saved, { settings: { enabled: true, retentionDays: 90 }, issue: null })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('session cache and pending cleanup records round-trip', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cleaner-store-'))
  try {
    const store = new CleanerStore(root)
    await store.init()
    await store.saveSessionCache(new Map([
      ['session-a', { revision: 'r1', lastActivity: 123, title: 'A', attachmentIds: ['sha256:aa'], attachmentsKnown: true }],
    ]))
    const cache = await store.loadSessionCache()
    assert.deepEqual(cache.get('session-a'), {
      revision: 'r1', lastActivity: 123, title: 'A', attachmentIds: ['sha256:aa'], attachmentsKnown: true,
    })

    await store.savePending({
      cleanup: [{ sessionId: 'session-a', createdAt: 456 }],
      attachments: [{ id: 'sha256:aa', firstSeenAt: 789 }],
    })
    const pending = await store.loadPending()
    assert.deepEqual(pending, {
      cleanup: [{ sessionId: 'session-a', createdAt: 456 }],
      attachments: [{ id: 'sha256:aa', firstSeenAt: 789 }],
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
