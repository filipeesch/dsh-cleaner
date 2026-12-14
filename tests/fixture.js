import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { CleanerStore } from '../lib/store.js'
import { CleanerService } from '../lib/service.js'

/**
 * Build a small isolated Host fixture: real session directories for deletion
 * safety, an in-memory JSONL-like persistence, a fake workspace registry, and
 * a fake storage domain that records projection-cache deletions.
 */
export async function createFixture({ sessions = [], archived = [], now = Date.UTC(2026, 0, 1), attachmentGraceMs = 0 } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cleaner-test-'))
  const logs = []
  const logger = {
    info() {},
    warn(message) { logs.push(String(message)) },
    error(message) { logs.push(String(message)) },
  }
  const eventsById = new Map()
  const snapshotById = new Map()
  const directoryById = new Map()
  const archiveSet = new Set(archived)

  for (const spec of sessions) {
    const dir = join(root, 'sessions', 'workspace', spec.id)
    await mkdir(dir, { recursive: true })
    const logPath = join(dir, 'session.v4.jsonl')
    await writeFile(logPath, '{}\n')
    const events = []
    if (spec.title !== undefined) {
      events.push({ type: 'session/title', time: spec.createdAt, seq: 0, data: { title: spec.title } })
    }
    for (const message of spec.messages ?? []) {
      events.push({
        type: message.type ?? 'user/message',
        time: message.time,
        seq: events.length,
        data: message.data ?? { source: { kind: 'user' } },
      })
    }
    if (Array.isArray(spec.attachments) && spec.attachments.length > 0) {
      events.push({
        type: 'user/message',
        time: spec.attachmentTime ?? spec.createdAt,
        seq: events.length,
        data: { content: spec.attachments.map(attachmentId => ({ attachmentId })) },
      })
    }
    eventsById.set(spec.id, events)
    const snapshot = {
      header: {
        version: 4,
        id: spec.id,
        createdAt: spec.createdAt,
        parentSession: spec.parentSession,
        origin: spec.origin,
        isSeeded: false,
        cwd: '/tmp/workspace',
      },
      revision: spec.revision ?? 'rev-1',
      sizeBytes: spec.sizeBytes ?? 100,
      location: { kind: 'jsonl', path: logPath },
    }
    snapshotById.set(spec.id, snapshot)
    directoryById.set(spec.id, dir)
  }

  const persistence = {
    async list() {
      return [...snapshotById.values()].filter(snapshot => existsSync(dirname(snapshot.location.path)))
    },
    async stat(id) {
      const snapshot = snapshotById.get(id)
      return snapshot !== undefined && existsSync(dirname(snapshot.location.path)) ? snapshot : undefined
    },
    async open(id) {
      if (!eventsById.has(id) || !existsSync(dirname(snapshotById.get(id).location.path))) {
        throw Object.assign(new Error(`missing session ${id}`), { code: 'ENOENT' })
      }
      const snapshot = snapshotById.get(id)
      return {
        header: snapshot.header,
        inheritedEventCount: 0,
        async read() { return { eventState: 'owned', events: eventsById.get(id) } },
        async close() {},
      }
    },
    async flush() {},
  }

  const workspaces = sessions.length === 0
    ? []
    : [{
        id: 'workspace-1',
        title: 'Workspace',
        path: '/tmp/workspace',
        sessionIds: sessions.map(session => session.id),
        async detachSession(id) {
          const index = this.sessionIds.indexOf(id)
          if (index >= 0) this.sessionIds.splice(index, 1)
        },
      }]

  const workspaceRegistry = {
    get archivedSessionIds() { return [...archiveSet] },
    list() { return workspaces },
    async unarchiveSession(id) { archiveSet.delete(id) },
    async archiveSession(id) { archiveSet.add(id) },
  }

  const projectionDeletes = []
  const projectionDeleteFailures = { remaining: 0 }
  const storageDomain = {
    get(name) {
      if (name !== 'session_projcache') return undefined
      return {
        table(tableName) {
          if (tableName !== 'sessions') throw new Error('unexpected table')
          return {
            async delete(id) {
              if (projectionDeleteFailures.remaining > 0) {
                projectionDeleteFailures.remaining -= 1
                throw new Error('simulated projection-cache failure')
              }
              projectionDeletes.push(id)
              return true
            },
          }
        },
      }
    },
  }

  const attachmentRoot = join(root, 'attachments', 'v1')
  const attachments = {
    imageHostPath(ref) {
      const hash = String(ref.attachmentId).replace(/^sha256:/, '')
      return join(attachmentRoot, 'objects', hash.slice(0, 2), hash)
    },
  }

  const liveSessions = new Map()
  const liveAgents = new Map()
  const sessionsService = {
    store: new Map(),
    get(id) { return liveSessions.get(id) },
    list() { return [...liveSessions.values()] },
    async flush() { return true },
  }
  const agentsService = {
    store: new Map(),
    get(id) { return liveAgents.get(id) },
    list() { return [...liveAgents.values()] },
    detachEntered(entry) {
      for (const [id, candidate] of agentsService.store) {
        if (candidate === entry) {
          agentsService.store.delete(id)
          liveAgents.delete(id)
        }
      }
    },
  }

  const emitted = []
  const services = {
    sessionPersistence: persistence,
    sessions: sessionsService,
    agents: agentsService,
    workspaceRegistry,
    storageDomain,
    sessionProjectionCache: {},
    attachments,
  }
  const ctx = {
    get(name) { return services[name] },
    emit(...args) { emitted.push(args) },
  }

  const store = new CleanerStore(join(root, 'plugin-data', 'dsh-cleaner'))
  const state = { now }
  const service = new CleanerService({
    ctx,
    store,
    logger,
    now: () => state.now,
    attachmentGraceMs,
  })
  await service.start()
  service.settings.retentionDays = 30

  const harness = {
    root,
    service,
    store,
    services,
    persistence,
    workspaceRegistry,
    archiveSet,
    emitted,
    logs,
    projectionDeletes,
    projectionDeleteFailures,
    sessionsService,
    agentsService,
    liveSessions,
    liveAgents,
    attachmentRoot,
    state,
    snapshotById,
    directoryById,
    eventsById,
    dirs: directoryById,
    cleanup: () => rm(root, { recursive: true, force: true }),
  }
  harness.fixture = harness
  return harness
}
