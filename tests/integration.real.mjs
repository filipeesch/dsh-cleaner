// Real-persistence integration check for a DSH source checkout.
//
// Run from a DSH package directory that resolves the harness packages, for
// example:
//   cd <dsh>/packages/session/session-persistence-jsonl
//   DSH_CLEANER_ROOT=<this repo> node --input-type=module < <this repo>/tests/integration.real.mjs
//
// It uses only a temporary storage root and never touches a real DSH home or
// the owner's profile.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { SESSION_FORMAT_VERSION, SessionSeq } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'
import { freezeMessage } from '@deepseek-ai/dsh-llm'

const cleanerRoot = process.env.DSH_CLEANER_ROOT
if (cleanerRoot === undefined || cleanerRoot === '') throw new Error('DSH_CLEANER_ROOT is required')
const { CleanerService } = await import(pathToFileURL(join(cleanerRoot, 'lib', 'service.js')).href)
const { CleanerStore } = await import(pathToFileURL(join(cleanerRoot, 'lib', 'store.js')).href)

const DAY = 24 * 60 * 60 * 1000
const now = Date.now()
const root = await mkdtemp(join(tmpdir(), 'dsh-cleaner-real-'))
const ctx = new Context()
const fiber = await ctx.plugin(JsonlSessionPersistence, { root, compression: 'zstd' })
const persistence = ctx.sessionPersistence

function events(userTime, assistantTime, suffix) {
  const assistantId = brandString(`assistant-${suffix}`)
  return [
    { type: 'turn/start', seq: SessionSeq(0), time: userTime - 1, data: { turn: 1 } },
    {
      type: 'user/message',
      seq: SessionSeq(1),
      time: userTime,
      data: freezeMessage({
        id: brandString(`user-${suffix}`),
        role: 'user',
        content: [{ type: 'text', text: 'hi' }],
        source: { kind: 'user' },
      }),
      surfaceOp: 'append',
    },
    { type: 'step/start', seq: SessionSeq(2), time: userTime + 1, data: { turn: 1, step: 1 } },
    {
      type: 'assistant/message',
      seq: SessionSeq(3),
      time: assistantTime,
      data: {
        turn: 1,
        step: 1,
        message: freezeMessage({
          id: assistantId,
          role: 'assistant',
          content: [{ type: 'text', text: 'hello' }],
          source: { kind: 'model', provider: 'mock', model: 'mock' },
        }),
        stream: [
          { type: 'chunk', time: assistantTime - 1, chunk: { type: 'block-start', index: 0, blockType: 'text' } },
          { type: 'text-chunks', time0: assistantTime - 1, index: 0, dt: [], texts: ['hello'] },
          { type: 'chunk', time: assistantTime, chunk: { type: 'block-end', index: 0, block: { type: 'text', text: 'hello' } } },
          { type: 'chunk', time: assistantTime, chunk: { type: 'finish', reason: { kind: 'stop' } } },
        ],
      },
      surfaceOp: 'append',
    },
    { type: 'step/end', seq: SessionSeq(4), time: assistantTime + 1, data: { turn: 1, step: 1 } },
    { type: 'turn/end', seq: SessionSeq(5), time: assistantTime + 2, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
}

async function create(id, createdAt, parentSession, origin, userTime, assistantTime) {
  const header = {
    version: SESSION_FORMAT_VERSION,
    id: brandString(id),
    createdAt,
    isSeeded: false,
    cwd: '/tmp/workspace',
    ...(parentSession === undefined ? {} : { parentSession: brandString(parentSession) }),
    ...(origin === undefined ? {} : { origin }),
  }
  const handle = await persistence.create(header)
  await handle.append(events(userTime, assistantTime, id))
  await handle.flush()
  await handle.close()
}

await create('session-old', now - 60 * DAY, undefined, undefined, now - 41 * DAY, now - 40 * DAY)
await create('session-child', now - 59 * DAY, 'session-old', 'subagent', now - 36 * DAY, now - 35 * DAY)
await create('session-grand', now - 58 * DAY, 'session-child', 'subagent', now - 35 * DAY, now - 34 * DAY)
await create('session-fork', now - 57 * DAY, 'session-old', undefined, now - 51 * DAY, now - 50 * DAY)
await create('session-recent', now - 10 * DAY, undefined, undefined, now - 6 * DAY, now - 5 * DAY)

const snapshots = await persistence.list()
const byId = new Map(snapshots.map(snapshot => [snapshot.header.id, snapshot]))
for (const id of ['session-old', 'session-child', 'session-grand', 'session-fork', 'session-recent']) {
  assert.ok(byId.has(id), `real persistence lists ${id}`)
  assert.equal(byId.get(id).location?.kind, 'jsonl')
}
const directories = new Map(snapshots.map(snapshot => {
  const path = snapshot.location.path
  return [snapshot.header.id, path.slice(0, path.lastIndexOf('/'))]
}))

const archiveSet = new Set(['session-old', 'session-recent'])
const workspace = {
  id: 'workspace-1',
  title: 'Workspace',
  sessionIds: ['session-old', 'session-child', 'session-grand', 'session-fork', 'session-recent'],
  async detachSession(id) {
    const index = this.sessionIds.indexOf(id)
    if (index >= 0) this.sessionIds.splice(index, 1)
  },
}
const services = {
  sessionPersistence: persistence,
  sessions: { get() {}, list() { return [] }, flush: async () => true, store: new Map() },
  agents: { get() {}, list() { return [] }, store: new Map() },
  workspaceRegistry: {
    get archivedSessionIds() { return [...archiveSet] },
    list() { return [workspace] },
    async unarchiveSession(id) { archiveSet.delete(id) },
  },
  storageDomain: {
    get(name) {
      return name === 'session_projcache'
        ? { table: () => ({ async delete() { return true } }) }
        : undefined
    },
  },
  sessionProjectionCache: {},
  attachments: undefined,
}
const emitted = []
const fakeCtx = {
  get(name) { return services[name] },
  emit(...args) { emitted.push(args) },
}
const store = new CleanerStore(join(root, 'plugin-data', 'dsh-cleaner'))
const service = new CleanerService({ ctx: fakeCtx, store, logger: console, now: () => now })
await service.start()

const expired = await service.preview('expired')
assert.equal(expired.counts.roots, 1)
assert.equal(expired.roots[0].sessionId, 'session-old')
assert.equal(expired.roots[0].subagentCount, 2, 'child and grandchild are discovered from real headers')

const all = await service.preview('all')
assert.equal(all.counts.targets, 4, 'the ordinary fork stays independent')
await service.startManual('all', all.fingerprint)
await service.waitForIdle()
assert.equal(service.history[0].failedTargets, 0)
assert.equal(service.history[0].deletedSessions, 4)

for (const id of ['session-old', 'session-child', 'session-grand', 'session-recent']) {
  assert.equal(existsSync(directories.get(id)), false, `${id} real directory is gone`)
}
assert.equal(existsSync(directories.get('session-fork')), true, 'the real fork directory stays')
assert.deepEqual(workspace.sessionIds, ['session-fork'])
assert.equal(archiveSet.size, 0)
assert.ok(emitted.some(event => event[0] === 'api-session/removed' && event[1] === 'session-old'))
assert.equal((await persistence.list()).map(snapshot => snapshot.header.id).sort().join(','), 'session-fork')

await fiber.dispose()
await rm(root, { recursive: true, force: true })
console.log('dsh-cleaner real-persistence integration: OK')
