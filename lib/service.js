import { createHash, randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { CleanerError } from './errors.js'
import { buildSessionGraph, normalizeSessionId, subagentDescendants } from './graph.js'
import { readSessionEvents, summarizeEvents } from './session-data.js'
import {
  indexSessionLocations,
  removeSessionDirectory,
  resolveExclusiveSessionDirectory,
} from './deletion-safety.js'
import { attachmentStorageRoot, removeAttachment } from './attachments.js'

const DAY_MS = 24 * 60 * 60 * 1000
const PREVIEW_ROWS = 100
const SUMMARY_TTL_MS = 10_000
const CACHE_READ_CONCURRENCY = 4

function mapLimit(items, limit, callback) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      results[index] = await callback(items[index], index)
    }
  })
  return Promise.all(workers).then(() => results)
}

function workspaceSessionIds(workspace) {
  const ids = workspace?.sessionIds
  if (Array.isArray(ids)) return ids.map(String)
  if (ids instanceof Set) return [...ids].map(String)
  if (ids !== null && typeof ids === 'object' && typeof ids[Symbol.iterator] === 'function') {
    try {
      return [...ids].map(String)
    } catch {
      return []
    }
  }
  return []
}

function workspaceHasSession(workspace, sessionId) {
  return workspaceSessionIds(workspace).includes(sessionId)
}

function clearWorkspaceHeaderIndex(registry, sessionId) {
  for (const key of ['headers', 'sessionPaths', 'invalidSessionPaths']) {
    const map = registry?.[key]
    if (map instanceof Map) map.delete(sessionId)
  }
  const missing = registry?.missingSessionPaths
  if (missing instanceof Set) missing.delete(sessionId)
}

function workspaceView(workspace) {
  if (workspace === undefined) return null
  return {
    id: String(workspace.id ?? ''),
    title: typeof workspace.title === 'string' ? workspace.title : null,
  }
}

function effectiveLastActivity(record, header) {
  return record.lastActivity > 0 ? record.lastActivity : Number(header.createdAt) || 0
}

function errorCode(error, fallback) {
  return error instanceof CleanerError ? error.code : typeof error?.code === 'string' ? error.code : fallback
}

/**
 * Owns retention policy, session inspection, and permanent deletion. Every
 * destructive run uses the same live/task queue and leaves a compact history
 * without deleted conversation ids or titles.
 */
export class CleanerService {
  /**
   * @param {{ ctx: any, store: any, logger?: any, now?: () => number, intervalMs?: number, attachmentGraceMs?: number }} options
   */
  constructor({ ctx, store, logger, now = () => Date.now(), intervalMs = 60 * 60 * 1000, attachmentGraceMs = 60 * 60 * 1000 }) {
    this.ctx = ctx
    this.store = store
    this.logger = logger ?? console
    this.now = now
    this.intervalMs = intervalMs
    this.attachmentGraceMs = attachmentGraceMs
    this.settings = { enabled: false, retentionDays: 30 }
    this.settingsIssue = null
    this.history = []
    this.sessionCache = new Map()
    this.pendingCleanup = new Map()
    this.pendingAttachments = new Map()
    this.cacheDirty = false
    this.lastSummary = null
    this.summaryError = null
    this.capability = { status: 'unknown' }
    this.running = null
    this.busy = false
    this.execution = null
    this.nextCheckAt = null
    this.autoCheckDeferred = false
    this.lastAutoError = null
    this.disposed = false
    this.startPromise = null
  }

  /** Begin loading persisted state. Safe to call more than once. */
  start() {
    if (this.startPromise !== null) return this.startPromise
    this.startPromise = (async () => {
      await this.store.init()
      const loadedSettings = await this.store.loadSettings()
      this.settings = loadedSettings.settings
      this.settingsIssue = loadedSettings.issue
      this.history = await this.store.loadHistory()
      this.sessionCache = await this.store.loadSessionCache()
      const pending = await this.store.loadPending()
      this.pendingCleanup = new Map(pending.cleanup.map(entry => [entry.sessionId, entry]))
      this.pendingAttachments = new Map(pending.attachments.map(entry => [entry.id, entry]))
      this.nextCheckAt = this.settings.enabled ? this.now() + this.intervalMs : null
    })()
    return this.startPromise
  }

  async ready() {
    await this.start()
  }

  dispose() {
    this.disposed = true
    this.autoCheckDeferred = false
  }

  /** Wait for the current run (planning or execution) to settle. */
  async waitForIdle() {
    await this.ready()
    for (;;) {
      if (!this.busy) return
      const execution = this.execution
      if (execution !== null) {
        await execution
        continue
      }
      await new Promise(resolve => setTimeout(resolve, 0))
    }
  }

  services() {
    return {
      persistence: this.ctx.get('sessionPersistence'),
      sessions: this.ctx.get('sessions'),
      agents: this.ctx.get('agents'),
      workspaces: this.ctx.get('workspaceRegistry'),
      storageDomain: this.ctx.get('storageDomain'),
      sessionProjectionCache: this.ctx.get('sessionProjectionCache'),
      attachments: this.ctx.get('attachments'),
    }
  }

  async persistCache() {
    if (!this.cacheDirty) return
    this.cacheDirty = false
    try {
      await this.store.saveSessionCache(this.sessionCache)
    } catch (error) {
      this.cacheDirty = true
      this.logger.warn(`dsh-cleaner: activity cache was not saved: ${String(error)}`)
    }
  }

  async persistPending() {
    await this.store.savePending({
      cleanup: [...this.pendingCleanup.values()],
      attachments: [...this.pendingAttachments.values()],
    })
  }

  /**
   * Refresh the derived per-session summary for the supplied snapshots.
   * Unchanged revisions are reused; failed reads are returned per id so a
   * caller can choose between skipping a conversation and deferring cleanup.
   * @param {readonly any[]} snapshots
   * @returns {Promise<Map<string, Error>>}
   */
  /**
   * Read the durable DSH projection summary when it exists. The projection
   * cache is the session-list source of truth and is far cheaper than
   * replaying an archived JSONL log. Its last-message time cannot lead the
   * log, so execution still re-reads the root before deleting anything.
   */
  projectionSummary(header) {
    const cache = this.ctx.get('sessionProjectionCache')
    if (cache === undefined || typeof cache.cachedSnapshot !== 'function') return null
    try {
      const snapshot = cache.cachedSnapshot(header, ['timeContext', 'title'])
      const values = snapshot?.values
      const timeContext = values?.timeContext
      if (timeContext === undefined || timeContext === null) return null
      const lastMessageTime = Number(timeContext.lastMessageTime)
      if (!Number.isFinite(lastMessageTime) || lastMessageTime < 0) return null
      return {
        lastActivity: lastMessageTime,
        title: typeof values.title === 'string' ? values.title : null,
      }
    } catch {
      return null
    }
  }

  /** Read a durable title projection without reading the session log. */
  cachedTitle(header) {
    const cache = this.ctx.get('sessionProjectionCache')
    if (cache === undefined || typeof cache.cachedSnapshot !== 'function') return null
    try {
      const snapshot = cache.cachedSnapshot(header, ['title'])
      return typeof snapshot?.values?.title === 'string' ? snapshot.values.title : null
    } catch {
      return null
    }
  }

  /** Read a predecessor title hint for an older cache generation. */
  predecessorTitle(header) {
    const cache = this.ctx.get('sessionProjectionCache')
    if (cache === undefined || typeof cache.cachedPredecessorTitle !== 'function') return null
    try {
      const snapshot = cache.cachedPredecessorTitle(header)
      return typeof snapshot?.values?.title === 'string' ? snapshot.values.title : null
    } catch {
      return null
    }
  }

  /** Last filesystem write to the current JSONL generation, used only as a
   * conservative preview hint when DSH has no projection summary. */
  async sessionMtime(snapshot) {
    const path = snapshot?.location?.kind === 'jsonl' ? snapshot.location.path : null
    if (typeof path !== 'string') return null
    try {
      const info = await stat(path)
      return Number.isFinite(info.mtimeMs) ? info.mtimeMs : null
    } catch {
      return null
    }
  }

  /**
   * Fill the derived activity cache. `requireAttachments` bypasses the
   * projection shortcut and replays every log, which is required before the
   * attachment collector can treat the cache as a complete reference set.
   */
  async refreshSessionCache(snapshots, options = {}) {
    const requireAttachments = options.requireAttachments === true
    const services = this.services()
    const fastCache = services.sessionProjectionCache !== undefined
      && typeof services.sessionProjectionCache.cachedSnapshot === 'function'
    const failures = new Map()
    const pendingReads = []
    for (const snapshot of snapshots) {
      const id = snapshot?.header?.id
      if (typeof id !== 'string') continue
      const cached = this.sessionCache.get(id)
      if (cached !== undefined
        && cached.revision === snapshot.revision
        && (!requireAttachments || cached.attachmentsKnown === true)) continue
      if (!requireAttachments && fastCache) {
        const projected = this.projectionSummary(snapshot.header)
        if (projected !== null) {
          this.sessionCache.set(id, {
            revision: snapshot.revision,
            lastActivity: projected.lastActivity,
            title: projected.title,
            attachmentIds: [],
            attachmentsKnown: false,
          })
          this.cacheDirty = true
          continue
        }
        // No projection summary: a file mtime is a conservative last-activity
        // hint (it can include internal writes but cannot predate the message).
        // Execution re-reads the root before any automatic deletion.
        const mtime = await this.sessionMtime(snapshot)
        if (mtime !== null) {
          this.sessionCache.set(id, {
            revision: snapshot.revision,
            lastActivity: mtime,
            title: this.cachedTitle(snapshot.header) ?? this.predecessorTitle(snapshot.header),
            attachmentIds: [],
            attachmentsKnown: false,
          })
          this.cacheDirty = true
          continue
        }
      }
      pendingReads.push(snapshot)
    }
    if (pendingReads.length === 0) {
      await this.persistCache()
      return failures
    }
    const results = await mapLimit(pendingReads, CACHE_READ_CONCURRENCY, async (snapshot) => {
      try {
        const events = await readSessionEvents(services.persistence, services.sessions, snapshot.header.id)
        return { snapshot, summary: summarizeEvents(events) }
      } catch (error) {
        return { snapshot, error }
      }
    })
    for (const result of results) {
      const id = result.snapshot.header.id
      if (result.error !== undefined) {
        failures.set(id, result.error)
        if (this.sessionCache.delete(id)) this.cacheDirty = true
        continue
      }
      this.sessionCache.set(id, {
        revision: result.snapshot.revision,
        lastActivity: result.summary.lastActivity,
        title: result.summary.title,
        attachmentIds: result.summary.attachmentIds,
        attachmentsKnown: true,
      })
      this.cacheDirty = true
    }
    await this.persistCache()
    return failures
  }

  /**
   * Build the anonymous graph and current workspace placement from one
   * persistence list. Location validation is reported as capability metadata
   * and never prevents a read-only preview.
   */
  async readInspection() {
    const services = this.services()
    if (services.persistence === undefined) {
      throw new CleanerError('session-persistence-unavailable', 'Session persistence is not available.', { status: 503 })
    }
    const snapshots = await services.persistence.list()
    if (!Array.isArray(snapshots)) {
      throw new CleanerError('session-inventory-invalid', 'Session persistence returned an invalid inventory.', { status: 503 })
    }
    const headers = snapshots.map(snapshot => snapshot.header)
    const snapshotById = new Map()
    for (const snapshot of snapshots) snapshotById.set(snapshot.header.id, snapshot)

    let locationIndex = null
    let capability = { status: 'ready' }
    try {
      locationIndex = indexSessionLocations(snapshots)
      if (!locationIndex.supported) {
        capability = {
          status: 'blocked',
          code: 'deletion-unsupported',
          message: 'This session store does not expose per-session JSONL locations, so deletion is disabled.',
        }
      }
    } catch (error) {
      capability = {
        status: 'blocked',
        code: errorCode(error, 'session-location-unsafe'),
        message: error instanceof Error ? error.message : String(error),
      }
    }
    this.capability = capability

    const graph = buildSessionGraph(headers)
    const workspaces = typeof services.workspaces?.list === 'function' ? services.workspaces.list() : []
    const workspaceBySession = new Map()
    for (const workspace of workspaces) {
      for (const sessionId of workspaceSessionIds(workspace)) {
        if (!workspaceBySession.has(sessionId)) workspaceBySession.set(sessionId, workspace)
      }
    }

    const archivedIds = []
    const seenArchived = new Set()
    for (const raw of services.workspaces?.archivedSessionIds ?? []) {
      const id = String(raw)
      if (seenArchived.has(id)) continue
      seenArchived.add(id)
      archivedIds.push(id)
    }

    const unavailable = []
    const archivedRoots = []
    for (const id of archivedIds) {
      const snapshot = snapshotById.get(id)
      if (snapshot === undefined) {
        unavailable.push({ sessionId: id, reason: 'session-unavailable' })
        continue
      }
      archivedRoots.push(snapshot)
    }

    const failures = await this.refreshSessionCache(archivedRoots)
    const retentionMs = this.settings.retentionDays * DAY_MS
    const now = this.now()
    const groupsAll = []
    const groupsExpired = []
    for (const snapshot of archivedRoots) {
      const id = snapshot.header.id
      const record = this.sessionCache.get(id)
      if (record === undefined || record.revision !== snapshot.revision) {
        const error = failures.get(id)
        unavailable.push({
          sessionId: id,
          reason: errorCode(error, 'session-unavailable'),
        })
        continue
      }
      const descendants = subagentDescendants(graph, [id])
      const targets = [{ sessionId: id, createdAt: Number(snapshot.header.createdAt) || 0 }]
      for (const child of [...descendants].sort()) {
        const node = graph.byId.get(normalizeSessionId(child) ?? '')
        if (node === undefined) continue
        targets.push({ sessionId: node.rawId, createdAt: Number(node.header.createdAt) || 0 })
      }
      const seenTargets = new Set()
      const uniqueTargets = targets.filter((target) => {
        if (seenTargets.has(target.sessionId)) return false
        seenTargets.add(target.sessionId)
        return true
      })
      let bytes = 0
      for (const target of uniqueTargets) {
        const targetSnapshot = snapshotById.get(target.sessionId)
        if (typeof targetSnapshot?.sizeBytes === 'number' && Number.isFinite(targetSnapshot.sizeBytes)) {
          bytes += targetSnapshot.sizeBytes
        }
      }
      const lastActivity = effectiveLastActivity(record, snapshot.header)
      const group = {
        rootId: id,
        rootCreatedAt: Number(snapshot.header.createdAt) || 0,
        rootTitle: record.title,
        messageLastAt: record.lastActivity,
        lastActivity,
        rootExpired: now - lastActivity >= retentionMs,
        workspace: workspaceView(workspaceBySession.get(id)),
        subagentCount: Math.max(0, uniqueTargets.length - 1),
        targets: uniqueTargets,
        bytes,
      }
      groupsAll.push(group)
      if (group.rootExpired) groupsExpired.push(group)
    }

    groupsAll.sort((a, b) => a.lastActivity - b.lastActivity || a.rootId.localeCompare(b.rootId))
    groupsExpired.sort((a, b) => a.lastActivity - b.lastActivity || a.rootId.localeCompare(b.rootId))

    return {
      now,
      snapshots,
      headers,
      snapshotById,
      locationIndex,
      capability,
      archivedIds,
      groupsAll,
      groupsExpired,
      unavailable,
    }
  }

  selectPlan(inspection, scope) {
    if (scope !== 'expired' && scope !== 'all') {
      throw new CleanerError('scope-invalid', 'Scope must be "expired" or "all".', { status: 400 })
    }
    const groups = scope === 'expired' ? inspection.groupsExpired : inspection.groupsAll
    const uniqueTargets = new Map()
    for (const group of groups) {
      for (const target of group.targets) {
        if (!uniqueTargets.has(target.sessionId)) uniqueTargets.set(target.sessionId, target)
      }
    }
    let bytes = 0
    for (const target of uniqueTargets.values()) {
      const snapshot = inspection.snapshotById.get(target.sessionId)
      if (typeof snapshot?.sizeBytes === 'number' && Number.isFinite(snapshot.sizeBytes)) bytes += snapshot.sizeBytes
    }
    const canonical = {
      scope,
      groups: groups
        .map(group => ({
          rootId: group.rootId,
          rootCreatedAt: group.rootCreatedAt,
          targets: group.targets
            .map(target => [target.sessionId, target.createdAt])
            .sort((a, b) => a[0].localeCompare(b[0])),
        }))
        .sort((a, b) => a.rootId.localeCompare(b.rootId)),
      unavailable: [...new Set(inspection.unavailable.map(entry => entry.sessionId))].sort(),
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
    return {
      scope,
      groups,
      fingerprint,
      counts: {
        roots: groups.length,
        targets: uniqueTargets.size,
        bytes,
        unavailable: inspection.unavailable.length,
        archivedRoots: inspection.archivedIds.length,
        knownArchivedRoots: inspection.groupsAll.length,
      },
    }
  }

  rootView(group) {
    return {
      sessionId: group.rootId,
      title: group.rootTitle,
      createdAt: group.rootCreatedAt,
      lastActivity: group.lastActivity,
      messageLastAt: group.messageLastAt,
      workspace: group.workspace,
      subagentCount: group.subagentCount,
      targetCount: group.targets.length,
      bytes: group.bytes,
      expired: group.rootExpired,
    }
  }

  async refreshSummary() {
    const inspection = await this.readInspection()
    const allPlan = this.selectPlan(inspection, 'all')
    const expiredPlan = this.selectPlan(inspection, 'expired')
    this.lastSummary = {
      generatedAt: this.now(),
      archived: {
        total: inspection.archivedIds.length,
        roots: allPlan.counts.roots,
        targets: allPlan.counts.targets,
        bytes: allPlan.counts.bytes,
        unavailable: inspection.unavailable.length,
      },
      expired: {
        roots: expiredPlan.counts.roots,
        targets: expiredPlan.counts.targets,
        bytes: expiredPlan.counts.bytes,
      },
    }
    this.summaryError = null
    return inspection
  }

  async getState(options = {}) {
    await this.ready()
    const fresh = options.fresh === true
    if (!this.busy) {
      if (fresh || this.lastSummary === null || this.now() - this.lastSummary.generatedAt > SUMMARY_TTL_MS) {
        try {
          await this.refreshSummary()
        } catch (error) {
          this.summaryError = error instanceof Error ? error.message : String(error)
        }
      }
    }
    return {
      settings: { ...this.settings },
      settingsIssue: this.settingsIssue,
      archived: this.lastSummary?.archived ?? null,
      expired: this.lastSummary?.expired ?? null,
      unavailable: this.lastSummary?.archived?.unavailable ?? null,
      nextCheckAt: this.settings.enabled ? this.nextCheckAt : null,
      running: this.running === null ? null : { ...this.running },
      lastRun: this.history[0] ?? null,
      history: this.history.slice(0, 20),
      pending: {
        cleanup: this.pendingCleanup.size,
        attachments: this.pendingAttachments.size,
      },
      capability: this.capability,
      summaryError: this.summaryError,
      lastAutoError: this.lastAutoError,
      now: this.now(),
    }
  }

  async preview(scope) {
    await this.ready()
    if (this.busy) {
      throw new CleanerError('busy', 'A cleanup run is already in progress.', { status: 409 })
    }
    const inspection = await this.readInspection()
    const plan = this.selectPlan(inspection, scope)
    const rows = plan.groups.slice(0, PREVIEW_ROWS).map(group => this.rootView(group))
    return {
      scope: plan.scope,
      generatedAt: this.now(),
      retentionDays: this.settings.retentionDays,
      fingerprint: plan.fingerprint,
      counts: {
        ...plan.counts,
        unavailable: inspection.unavailable.length,
      },
      roots: rows,
      rootsTruncated: plan.groups.length > rows.length,
      unavailable: inspection.unavailable.slice(0, 50),
      unavailableTruncated: inspection.unavailable.length > 50,
      capability: { ...inspection.capability },
    }
  }

  async updateSettings(patch) {
    await this.ready()
    const next = this.validatePatch(patch)
    const wasEnabled = this.settings.enabled
    await this.store.saveSettings(next)
    this.settings = next
    this.settingsIssue = null
    this.lastSummary = null
    if (!next.enabled) {
      this.nextCheckAt = null
      this.autoCheckDeferred = false
      this.lastAutoError = null
    } else {
      if (this.nextCheckAt === null) this.nextCheckAt = this.now() + this.intervalMs
      if (!wasEnabled) {
        this.lastAutoError = null
        void this.autoTick('enabled').catch((error) => {
          this.logger.error(`dsh-cleaner: enabling automatic cleanup failed: ${String(error)}`)
        })
      }
    }
    return this.getState({ fresh: true })
  }

  validatePatch(patch) {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new CleanerError('settings-invalid', 'Retention settings must be an object.', { status: 400 })
    }
    const candidate = {
      enabled: patch.enabled === undefined ? this.settings.enabled : patch.enabled,
      retentionDays: patch.retentionDays === undefined ? this.settings.retentionDays : patch.retentionDays,
    }
    // Reuse the store's complete-value validator through a tiny round trip of
    // the same rules without writing anything.
    if (typeof candidate.enabled !== 'boolean') {
      throw new CleanerError('settings-invalid', 'Automatic cleanup must be on or off.', { status: 400 })
    }
    if (!Number.isSafeInteger(candidate.retentionDays) || candidate.retentionDays < 1 || candidate.retentionDays > 3650) {
      throw new CleanerError('settings-invalid', 'Retention must be a whole number of days between 1 and 3650.', { status: 400 })
    }
    return candidate
  }

  /**
   * Start a purge for the inspected scope. Planning is awaited, execution runs
   * in the background so a long deletion cannot hold the HTTP request open.
   */
  async startRun({ trigger, scope, fingerprint = null }) {
    await this.ready()
    if (this.disposed) throw new CleanerError('disposed', 'The cleaner plugin is shutting down.', { status: 503 })
    if (this.busy) throw new CleanerError('busy', 'A cleanup run is already in progress.', { status: 409 })
    if (trigger !== 'manual' && !this.settings.enabled) {
      throw new CleanerError('disabled', 'Automatic cleanup is disabled.', { status: 409 })
    }
    this.busy = true
    const runId = randomUUID()
    this.running = {
      id: runId,
      trigger,
      scope,
      startedAt: this.now(),
      phase: 'planning',
      totalRoots: 0,
      totalTargets: 0,
      processedRoots: 0,
      processedTargets: 0,
      deletedTargets: 0,
      failedTargets: 0,
    }
    try {
      this.lastSummary = null
      const inspection = await this.readInspection()
      const plan = this.selectPlan(inspection, scope)
      if (fingerprint !== null && fingerprint !== plan.fingerprint) {
        throw new CleanerError('plan-changed', 'The archived selection changed. Review the preview and confirm again.', {
          status: 409,
        })
      }
      if (inspection.capability.status !== 'ready') {
        throw new CleanerError(
          inspection.capability.code ?? 'deletion-unsupported',
          inspection.capability.message ?? 'Deletion is not supported by this session store.',
          { status: 422 },
        )
      }
      Object.assign(this.running, {
        phase: 'executing',
        totalRoots: plan.groups.length,
        totalTargets: plan.counts.targets,
      })
      const execution = this.executeRun({ runId, trigger, scope, plan })
        .catch((error) => {
          this.logger.error(`dsh-cleaner run ${runId} failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
          if (trigger !== 'manual' && !this.disposed) {
            this.lastAutoError = { at: this.now(), trigger, code: errorCode(error, 'run-failed') }
          }
        })
        .finally(() => {
          this.busy = false
          this.running = null
          this.execution = null
          if (this.autoCheckDeferred && this.settings.enabled && !this.disposed) {
            this.autoCheckDeferred = false
            void this.autoTick('deferred').catch((error) => {
              this.logger.error(`dsh-cleaner: deferred automatic check failed: ${String(error)}`)
            })
          }
        })
      this.execution = execution
      return {
        started: true,
        runId,
        plan: {
          scope,
          fingerprint: plan.fingerprint,
          counts: plan.counts,
        },
      }
    } catch (error) {
      this.busy = false
      this.running = null
      throw error
    }
  }

  async autoTick(trigger = 'interval') {
    await this.ready()
    if (!this.settings.enabled) {
      this.nextCheckAt = null
      this.autoCheckDeferred = false
      this.lastAutoError = null
      return { started: false, reason: 'disabled' }
    }
    this.nextCheckAt = this.now() + this.intervalMs
    if (this.busy) {
      this.autoCheckDeferred = true
      return { started: false, reason: 'busy' }
    }
    try {
      const result = await this.startRun({ trigger, scope: 'expired' })
      if (result.started) this.lastAutoError = null
      return result
    } catch (error) {
      const code = errorCode(error, 'run-failed')
      if (code === 'busy') {
        this.autoCheckDeferred = true
        return { started: false, reason: 'busy' }
      }
      this.lastAutoError = { at: this.now(), trigger, code }
      this.logger.error(`dsh-cleaner automatic run (${trigger}) failed: ${error instanceof Error ? error.message : String(error)}`)
      return { started: false, reason: code, message: error instanceof Error ? error.message : String(error) }
    }
  }

  async startManual(scope, fingerprint) {
    if (typeof fingerprint !== 'string' || fingerprint === '') {
      throw new CleanerError('fingerprint-required', 'A preview fingerprint is required.', { status: 400 })
    }
    return this.startRun({ trigger: 'manual', scope, fingerprint })
  }

  async disposeLiveSession(sessionId, services) {
    const session = typeof services.sessions?.get === 'function' ? services.sessions.get(sessionId) : undefined
    const agent = typeof services.agents?.get === 'function' ? services.agents.get(sessionId) : undefined
    if (session === undefined && agent === undefined) return
    const sessionEntry = services.sessions?.store instanceof Map ? services.sessions.store.get(sessionId) : undefined
    const agentEntry = services.agents?.store instanceof Map ? services.agents.store.get(sessionId) : undefined
    if (session !== undefined && typeof sessionEntry?.detach !== 'function') {
      throw new CleanerError('session-live-unsupported', `The live session '${sessionId}' cannot be detached by this Host.`, {
        status: 503,
      })
    }
    if (agent !== undefined && (agentEntry === undefined || typeof services.agents.detachEntered !== 'function')) {
      throw new CleanerError('session-live-unsupported', `The live agent '${sessionId}' cannot be detached by this Host.`, {
        status: 503,
      })
    }
    if (agent !== undefined) {
      if (typeof agent.cancel === 'function') {
        agent.cancel({ kind: 'disposed' })
      }
      if (typeof agent.whenIdle === 'function') {
        let timer
        try {
          await Promise.race([
            agent.whenIdle(),
            new Promise((resolve) => { timer = setTimeout(resolve, 20000) }),
          ])
        } finally {
          if (timer !== undefined) clearTimeout(timer)
        }
      }
      if (agent.status !== undefined && agent.status !== 'idle') {
        throw new CleanerError('session-busy', `Session '${sessionId}' did not become idle.`, { status: 409 })
      }
    }
    if (session !== undefined && typeof services.sessions?.flush === 'function') {
      try {
        await services.sessions.flush(session)
      } catch (cause) {
        throw new CleanerError('session-flush-failed', `Session '${sessionId}' could not be flushed.`, { cause, status: 503 })
      }
    }
    try {
      if (typeof agent?.scope?.dispose === 'function') await agent.scope.dispose()
    } catch (cause) {
      throw new CleanerError('session-agent-dispose-failed', `The agent for '${sessionId}' could not be disposed.`, {
        cause,
        status: 503,
      })
    }
    try {
      if (agentEntry !== undefined) services.agents.detachEntered(agentEntry)
    } catch (cause) {
      throw new CleanerError('session-agent-detach-failed', `The agent for '${sessionId}' could not be detached.`, {
        cause,
        status: 503,
      })
    }
    try {
      if (sessionEntry !== undefined) sessionEntry.detach()
    } catch (cause) {
      throw new CleanerError('session-detach-failed', `The live session '${sessionId}' could not be detached.`, {
        cause,
        status: 503,
      })
    }
    await new Promise(resolve => setTimeout(resolve, 250))
    if (typeof services.sessions?.get === 'function' && services.sessions.get(sessionId) !== undefined) {
      throw new CleanerError('session-live-purge-pending', `The live session '${sessionId}' is still attached.`, {
        status: 409,
      })
    }
  }

  async deleteProjectionCache(sessionId) {
    // When the projection cache is not composed there is no row to remove.
    // If it is composed, an unopened domain is a real availability failure
    // that must stay pending instead of silently leaving a stale record.
    if (this.ctx.get('sessionProjectionCache') === undefined) return
    const domain = this.ctx.get('storageDomain')?.get?.('session_projcache')
    if (domain === undefined) {
      throw new CleanerError('projection-cache-unavailable', 'The projection cache is not ready for deletion.', {
        status: 503,
      })
    }
    const table = domain.table?.('sessions')
    if (table === undefined) {
      throw new CleanerError('projection-cache-unavailable', 'The projection cache has no session table.', {
        status: 503,
      })
    }
    await table.delete(sessionId)
  }

  async runMetadataCleanup(sessionId) {
    const services = this.services()
    let firstError = null
    const note = (error) => {
      if (firstError === null) firstError = error
      this.logger.warn(`dsh-cleaner: metadata cleanup for '${sessionId}' was incomplete: ${String(error)}`)
    }
    if (typeof this.ctx.emit === 'function') {
      try {
        this.ctx.emit('api-session/removed', sessionId, 'deleted')
      } catch (error) {
        note(error)
      }
    }
    for (const workspace of services.workspaces?.list?.() ?? []) {
      if (!workspaceHasSession(workspace, sessionId)) continue
      try {
        await workspace.detachSession(sessionId)
      } catch (error) {
        note(error)
      }
    }
    try {
      clearWorkspaceHeaderIndex(services.workspaces, sessionId)
    } catch (error) {
      note(error)
    }
    if ((services.workspaces?.archivedSessionIds ?? []).map(String).includes(sessionId)) {
      try {
        await services.workspaces.unarchiveSession(sessionId)
      } catch (error) {
        note(error)
      }
    }
    try {
      await this.deleteProjectionCache(sessionId)
    } catch (error) {
      note(error)
    }
    if (this.sessionCache.delete(sessionId)) this.cacheDirty = true
    return { ok: firstError === null, code: firstError === null ? null : errorCode(firstError, 'metadata-cleanup-failed') }
  }

  async retryPendingCleanup() {
    const services = this.services()
    let failures = 0
    let changed = false
    for (const [sessionId, record] of [...this.pendingCleanup]) {
      let current
      try {
        current = await services.persistence.stat(sessionId)
      } catch {
        failures += 1
        continue
      }
      if (current !== undefined && Number(current.header.createdAt) !== Number(record.createdAt)) {
        // The id was reused by a new lifecycle. It is not ours to clean.
        this.pendingCleanup.delete(sessionId)
        changed = true
        continue
      }
      const result = await this.runMetadataCleanup(sessionId)
      if (result.ok) {
        this.pendingCleanup.delete(sessionId)
        changed = true
      } else {
        failures += 1
      }
    }
    if (changed) await this.persistPending()
    return failures
  }

  async deleteTargetData(target, inspection) {
    const services = this.services()
    const snapshot = inspection.snapshotById.get(target.sessionId)
    if (snapshot !== undefined && Number(snapshot.header.createdAt) !== Number(target.createdAt)) {
      return { deleted: false, code: 'session-identity-changed', bytes: 0 }
    }
    let sessionId = target.sessionId
    try {
      await this.disposeLiveSession(sessionId, services)
    } catch (error) {
      return { deleted: false, code: errorCode(error, 'session-live-failed'), bytes: 0 }
    }

    if (inspection.locationIndex === null) {
      return { deleted: false, code: 'session-location-unsafe', bytes: 0 }
    }
    const entry = inspection.locationIndex.byId.get(sessionId)
    let directory
    try {
      directory = await resolveExclusiveSessionDirectory(entry, inspection.locationIndex.entries)
    } catch (error) {
      return { deleted: false, code: errorCode(error, 'session-location-unsafe'), bytes: 0 }
    }
    if (directory.status === 'present') {
      try {
        await removeSessionDirectory(directory.sessionDirectory)
      } catch (error) {
        return { deleted: false, code: errorCode(error, 'session-delete-failed'), bytes: 0 }
      }
    }
    const cleanup = await this.runMetadataCleanup(sessionId)
    if (!cleanup.ok) {
      this.pendingCleanup.set(sessionId, { sessionId, createdAt: target.createdAt })
      try {
        await this.persistPending()
      } catch (error) {
        this.logger.warn(`dsh-cleaner: pending cleanup for '${sessionId}' was not saved: ${String(error)}`)
      }
    }
    const bytes = typeof snapshot?.sizeBytes === 'number' && Number.isFinite(snapshot.sizeBytes) ? snapshot.sizeBytes : 0
    return { deleted: true, code: cleanup.ok ? null : cleanup.code, bytes, pendingCleanup: !cleanup.ok }
  }

  /**
   * Remove attachment objects that no current session references. Runs only
   * when no agent is active and all live sessions can be flushed and indexed;
   * otherwise candidates stay queued. A minimum candidate age reduces the race
   * with an upload that has not reached durable history yet.
   */
  async gcAttachments() {
    if (this.pendingAttachments.size === 0) return { deleted: 0, deferred: false, errors: [] }
    const services = this.services()
    const agents = services.agents?.list?.()
    if (Array.isArray(agents) && agents.some(agent => agent.status !== undefined && agent.status !== 'idle')) {
      return { deleted: 0, deferred: true, errors: [] }
    }
    const liveSessions = Array.isArray(services.sessions?.list?.()) ? services.sessions.list() : []
    for (const session of liveSessions) {
      try {
        if (typeof services.sessions.flush === 'function') await services.sessions.flush(session)
      } catch (error) {
        return { deleted: 0, deferred: true, errors: [{ code: errorCode(error, 'session-flush-failed') }] }
      }
    }
    const snapshots = await services.persistence.list()
    if (!Array.isArray(snapshots)) return { deleted: 0, deferred: true, errors: [{ code: 'session-inventory-invalid' }] }
    const snapshotIds = new Set(snapshots.map(snapshot => snapshot.header.id))
    for (const session of liveSessions) {
      if (!snapshotIds.has(session.id)) return { deleted: 0, deferred: true, errors: [{ code: 'session-not-persisted' }] }
    }
    const failures = await this.refreshSessionCache(snapshots, { requireAttachments: true })
    if (failures.size > 0) {
      return { deleted: 0, deferred: true, errors: [...failures.values()].map(error => ({ code: errorCode(error, 'session-read-failed') })) }
    }
    const referenced = new Set()
    for (const snapshot of snapshots) {
      const record = this.sessionCache.get(snapshot.header.id)
      if (record === undefined || record.revision !== snapshot.revision || record.attachmentsKnown !== true) {
        return { deleted: 0, deferred: true, errors: [{ code: 'session-cache-incomplete' }] }
      }
      for (const id of record.attachmentIds) referenced.add(id)
    }
    if (this.pendingAttachments.size === 0) return { deleted: 0, deferred: false, errors: [] }
    const attachments = services.attachments
    if (typeof attachments?.imageHostPath !== 'function') {
      return { deleted: 0, deferred: true, errors: [{ code: 'attachment-store-unavailable' }] }
    }
    let deleted = 0
    const errors = []
    let changed = false
    const now = this.now()
    for (const [id, candidate] of [...this.pendingAttachments]) {
      if (referenced.has(id)) {
        this.pendingAttachments.delete(id)
        changed = true
        continue
      }
      if (now - candidate.firstSeenAt < this.attachmentGraceMs) continue
      const root = attachmentStorageRoot(attachments, id)
      if (root === null) {
        errors.push({ code: 'attachment-root-unavailable' })
        continue
      }
      try {
        const result = await removeAttachment(root, id)
        if (result.removed > 0) deleted += 1
        this.pendingAttachments.delete(id)
        changed = true
      } catch (error) {
        errors.push({ code: errorCode(error, 'attachment-delete-failed') })
      }
    }
    if (changed) {
      try {
        await this.persistPending()
      } catch (error) {
        this.logger.warn(`dsh-cleaner: pending attachment cleanup was not saved: ${String(error)}`)
      }
    }
    return { deleted, deferred: false, errors }
  }

  async executeRun({ runId, trigger, scope, plan }) {
    const startedAt = this.now()
    const hadPendingAtStart = this.pendingCleanup.size + this.pendingAttachments.size > 0
    const errors = []
    const processed = new Set()
    const deletedTargets = new Set()
    let failedTargets = 0
    let skippedRoots = 0
    let deletedBytes = 0
    let attachmentsDeleted = 0
    let attachmentDeferred = false
    let attachmentReadFailures = 0
    let pendingCleanupFailures = 0
    let fatal = null
    try {
      // Finish metadata-only work left by an earlier interrupted deletion first.
      pendingCleanupFailures += await this.retryPendingCleanup()
      const services = this.services()
      const inventory = await this.readInspection()
      if (inventory.locationIndex === null || !inventory.locationIndex.supported) {
        throw new CleanerError(
          inventory.capability.code ?? 'deletion-unsupported',
          inventory.capability.message ?? 'Deletion is not supported by this session store.',
          { status: 422 },
        )
      }
      const retentionMs = this.settings.retentionDays * DAY_MS
      for (const group of plan.groups) {
        if (this.disposed) break
        const archivedNow = new Set((services.workspaces?.archivedSessionIds ?? []).map(String))
        if (!archivedNow.has(group.rootId)) {
          skippedRoots += 1
          continue
        }
        const rootSnapshot = inventory.snapshotById.get(group.rootId)
        if (rootSnapshot === undefined || Number(rootSnapshot.header.createdAt) !== Number(group.rootCreatedAt)) {
          skippedRoots += 1
          errors.push({ sessionId: group.rootId, code: 'session-identity-changed' })
          continue
        }
        if (scope === 'expired') {
          let record
          try {
            await this.refreshSessionCache([rootSnapshot], { requireAttachments: true })
            record = this.sessionCache.get(group.rootId)
          } catch (error) {
            record = undefined
          }
          if (record === undefined || record.revision !== rootSnapshot.revision) {
            skippedRoots += 1
            errors.push({ sessionId: group.rootId, code: 'session-unavailable' })
            continue
          }
          if (this.now() - effectiveLastActivity(record, rootSnapshot.header) < retentionMs) {
            skippedRoots += 1
            continue
          }
        }

        const targets = []
        for (const target of group.targets) {
          if (processed.has(target.sessionId)) continue
          const snapshot = inventory.snapshotById.get(target.sessionId)
          if (snapshot === undefined || Number(snapshot.header.createdAt) !== Number(target.createdAt)) {
            errors.push({ sessionId: target.sessionId, code: 'session-identity-changed' })
            failedTargets += 1
            processed.add(target.sessionId)
            continue
          }
          targets.push({ target, snapshot })
        }
        if (targets.length === 0) continue

        // Collect attachment candidates from every target before removing any
        // log that could name them. Persist first so a crash cannot lose them.
        let addedAttachments = false
        for (const { target, snapshot } of targets) {
          try {
            const cached = this.sessionCache.get(target.sessionId)
            if (cached === undefined || cached.revision !== snapshot.revision || cached.attachmentsKnown !== true) {
              const events = await readSessionEvents(services.persistence, services.sessions, target.sessionId)
              const summary = summarizeEvents(events)
              this.sessionCache.set(target.sessionId, {
                revision: snapshot.revision,
                lastActivity: summary.lastActivity,
                title: summary.title,
                attachmentIds: summary.attachmentIds,
                attachmentsKnown: true,
              })
              this.cacheDirty = true
            }
            const record = this.sessionCache.get(target.sessionId)
            for (const id of record?.attachmentIds ?? []) {
              if (!this.pendingAttachments.has(id)) {
                this.pendingAttachments.set(id, { id, firstSeenAt: this.now() })
                addedAttachments = true
              }
            }
          } catch (error) {
            attachmentReadFailures += 1
            this.logger.warn(`dsh-cleaner: attachments for '${target.sessionId}' could not be read: ${String(error)}`)
          }
        }
        if (addedAttachments) {
          try {
            await this.persistPending()
          } catch (error) {
            throw new CleanerError('pending-write-failed', 'Attachment cleanup could not be queued; no session was deleted.', {
              cause: error,
              status: 503,
            })
          }
        }

        for (const { target, snapshot } of targets) {
          if (this.disposed) break
          const result = await this.deleteTargetData(
            { sessionId: target.sessionId, createdAt: target.createdAt },
            inventory,
          )
          processed.add(target.sessionId)
          if (result.deleted) {
            deletedTargets.add(target.sessionId)
            deletedBytes += result.bytes
          } else {
            failedTargets += 1
            errors.push({ sessionId: target.sessionId, code: result.code ?? 'session-delete-failed' })
          }
          this.running.processedTargets = processed.size
          this.running.deletedTargets = deletedTargets.size
          this.running.failedTargets = failedTargets
        }
        this.running.processedRoots += 1
      }

      pendingCleanupFailures += await this.retryPendingCleanup()
      try {
        const gc = await this.gcAttachments()
        attachmentsDeleted = gc.deleted
        attachmentDeferred = gc.deferred
        for (const error of gc.errors) {
          // Attachment errors are operational state, not failed sessions.
          if (error?.code !== undefined) errors.push({ scope: 'attachments', code: error.code })
        }
      } catch (error) {
        attachmentDeferred = true
        errors.push({ scope: 'attachments', code: errorCode(error, 'attachment-cleanup-failed') })
        this.logger.warn(`dsh-cleaner: attachment cleanup failed: ${String(error)}`)
      }
    } catch (error) {
      fatal = error
      errors.push({ scope: 'run', code: errorCode(error, 'run-failed') })
      this.logger.error(`dsh-cleaner run ${runId} failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
    } finally {
      try {
        await this.persistCache()
      } catch (error) {
        this.logger.warn(`dsh-cleaner: cache was not saved: ${String(error)}`)
      }
      try {
        await this.persistPending()
      } catch (error) {
        this.logger.warn(`dsh-cleaner: pending state was not saved: ${String(error)}`)
      }
    }

    const finishedAt = this.now()
    const rootsDeleted = plan.groups.filter(group => deletedTargets.has(group.rootId)).length
    const deletedCount = deletedTargets.size
    const failureList = errors.slice(0, 20)
    const run = {
      id: runId,
      trigger,
      scope,
      startedAt,
      finishedAt,
      durationMs: Math.max(0, finishedAt - startedAt),
      plannedRoots: plan.counts.roots,
      plannedTargets: plan.counts.targets,
      deletedRoots: rootsDeleted,
      deletedSessions: deletedCount,
      failedTargets,
      skippedRoots,
      deletedBytes,
      attachmentsDeleted,
      attachmentCleanupDeferred: attachmentDeferred,
      attachmentReadFailures,
      pendingCleanup: this.pendingCleanup.size,
      pendingAttachments: this.pendingAttachments.size,
      pendingCleanupFailures,
      errors: failureList,
      ok: fatal === null && failedTargets === 0 && pendingCleanupFailures === 0,
    }
    const worthRecording = trigger === 'manual'
      || plan.groups.length > 0
      || plan.counts.targets > 0
      || hadPendingAtStart
      || failedTargets > 0
      || skippedRoots > 0
      || errors.length > 0
      || fatal !== null
    if (worthRecording) {
      this.history.unshift(run)
      this.history = this.history.slice(0, 50)
      try {
        await this.store.saveHistory(this.history)
      } catch (error) {
        this.logger.warn(`dsh-cleaner: history was not saved: ${String(error)}`)
      }
    }
    this.lastSummary = null
  }
}
