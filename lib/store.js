import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CleanerError } from './errors.js'

export const DEFAULT_SETTINGS = Object.freeze({ enabled: false, retentionDays: 30 })
export const MIN_RETENTION_DAYS = 1
export const MAX_RETENTION_DAYS = 3650
export const MAX_HISTORY_RUNS = 50

/**
 * Validate a complete retention policy.
 * @param {unknown} value
 * @returns {{ enabled: boolean, retentionDays: number }}
 */
export function validateSettings(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new CleanerError('settings-invalid', 'Retention settings must be an object.', { status: 400 })
  }
  const { enabled, retentionDays } = value
  if (typeof enabled !== 'boolean') {
    throw new CleanerError('settings-invalid', 'Automatic cleanup must be on or off.', { status: 400 })
  }
  if (!Number.isSafeInteger(retentionDays) || retentionDays < MIN_RETENTION_DAYS || retentionDays > MAX_RETENTION_DAYS) {
    throw new CleanerError(
      'settings-invalid',
      `Retention must be a whole number of days between ${MIN_RETENTION_DAYS} and ${MAX_RETENTION_DAYS}.`,
      { status: 400 },
    )
  }
  return { enabled, retentionDays }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isSessionId(value) {
  return typeof value === 'string' && value.length > 0
}

/**
 * Small JSON state store below the profile's plugin-data directory. All writes
 * are atomic per file and serialized so a save can never truncate a concurrent
 * save of the same document.
 */
export class CleanerStore {
  /** @param {string} directory */
  constructor(directory) {
    this.directory = directory
    this.writes = new Map()
  }

  async init() {
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
  }

  /** @param {string} name */
  path(name) {
    return join(this.directory, name)
  }

  /**
   * @param {string} name
   * @param {any} fallback
   */
  async readJson(name, fallback) {
    let text
    try {
      text = await readFile(this.path(name), 'utf8')
    } catch (cause) {
      if (cause?.code === 'ENOENT') return fallback
      throw new CleanerError('state-read-failed', `Cannot read ${name}.`, { cause, status: 503 })
    }
    try {
      return JSON.parse(text)
    } catch (cause) {
      throw new CleanerError('state-corrupt', `${name} is not valid JSON.`, { cause, status: 503 })
    }
  }

  /**
   * @param {string} name
   * @param {any} value
   */
  async writeJson(name, value) {
    const previous = this.writes.get(name) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(() => this.writeNow(name, value))
    this.writes.set(name, next)
    try {
      await next
    } finally {
      if (this.writes.get(name) === next) this.writes.delete(name)
    }
  }

  /**
   * @param {string} name
   * @param {any} value
   */
  async writeNow(name, value) {
    const target = this.path(name)
    const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`
    try {
      await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
      await rename(temporary, target)
    } catch (cause) {
      try {
        await rm(temporary, { force: true })
      } catch {
        // The original failure is the useful one.
      }
      throw new CleanerError('state-write-failed', `Cannot write ${name}.`, { cause, status: 503 })
    }
  }

  /**
   * Missing settings use safe defaults. A damaged settings file never enables
   * cleanup; the issue is reported so the UI can ask the person to save again.
   * @returns {Promise<{ settings: { enabled: boolean, retentionDays: number }, issue: string | null }>}
   */
  async loadSettings() {
    let raw
    try {
      raw = await this.readJson('settings.json', null)
    } catch (error) {
      return { settings: { ...DEFAULT_SETTINGS }, issue: error instanceof Error ? error.message : String(error) }
    }
    if (raw === null) return { settings: { ...DEFAULT_SETTINGS }, issue: null }
    try {
      const settings = validateSettings(raw)
      return { settings, issue: null }
    } catch (error) {
      return { settings: { ...DEFAULT_SETTINGS }, issue: error instanceof Error ? error.message : String(error) }
    }
  }

  /** @param {{ enabled: boolean, retentionDays: number }} settings */
  async saveSettings(settings) {
    const valid = validateSettings(settings)
    await this.writeJson('settings.json', { version: 1, ...valid })
  }

  /** @returns {Promise<any[]>} */
  async loadHistory() {
    try {
      const raw = await this.readJson('history.json', null)
      if (!isObject(raw) || !Array.isArray(raw.runs)) return []
      return raw.runs.filter(isObject).slice(0, MAX_HISTORY_RUNS)
    } catch {
      return []
    }
  }

  /** @param {any[]} runs */
  async saveHistory(runs) {
    await this.writeJson('history.json', { version: 1, runs: runs.slice(0, MAX_HISTORY_RUNS) })
  }

  /** @returns {Promise<Map<string, { revision: string, lastActivity: number, title: string | null, attachmentIds: string[] }>>} */
  async loadSessionCache() {
    const result = new Map()
    let raw
    try {
      raw = await this.readJson('session-cache.json', null)
    } catch {
      return result
    }
    if (!isObject(raw) || !Array.isArray(raw.sessions)) return result
    for (const entry of raw.sessions) {
      if (!isObject(entry) || !isSessionId(entry.sessionId)) continue
      if (typeof entry.revision !== 'string' || typeof entry.lastActivity !== 'number') continue
      result.set(entry.sessionId, {
        revision: entry.revision,
        lastActivity: Number.isFinite(entry.lastActivity) ? entry.lastActivity : 0,
        title: typeof entry.title === 'string' ? entry.title : null,
        attachmentIds: Array.isArray(entry.attachmentIds)
          ? [...new Set(entry.attachmentIds.filter(id => typeof id === 'string'))]
          : [],
        attachmentsKnown: entry.attachmentsKnown === true,
      })
    }
    return result
  }

  /** @param {Map<string, { revision: string, lastActivity: number, title: string | null, attachmentIds: string[], attachmentsKnown?: boolean }>} sessions */
  async saveSessionCache(sessions) {
    const records = []
    for (const [sessionId, entry] of sessions) {
      records.push({
        sessionId,
        revision: entry.revision,
        lastActivity: entry.lastActivity,
        title: entry.title,
        attachmentIds: entry.attachmentIds,
        attachmentsKnown: entry.attachmentsKnown === true,
      })
    }
    await this.writeJson('session-cache.json', { version: 1, sessions: records })
  }

  /**
   * @returns {Promise<{ cleanup: { sessionId: string, createdAt: number }[], attachments: { id: string, firstSeenAt: number }[] }>}
   */
  async loadPending() {
    let raw
    try {
      raw = await this.readJson('pending.json', null)
    } catch {
      raw = null
    }
    const cleanup = []
    const attachments = []
    if (isObject(raw)) {
      for (const entry of Array.isArray(raw.cleanup) ? raw.cleanup : []) {
        if (!isObject(entry) || !isSessionId(entry.sessionId)) continue
        if (!Number.isSafeInteger(entry.createdAt)) continue
        cleanup.push({ sessionId: entry.sessionId, createdAt: entry.createdAt })
      }
      for (const entry of Array.isArray(raw.attachments) ? raw.attachments : []) {
        if (!isObject(entry) || typeof entry.id !== 'string') continue
        if (!Number.isFinite(entry.firstSeenAt)) continue
        attachments.push({ id: entry.id, firstSeenAt: entry.firstSeenAt })
      }
    }
    return { cleanup, attachments }
  }

  /** @param {{ cleanup: { sessionId: string, createdAt: number }[], attachments: { id: string, firstSeenAt: number }[] }} pending */
  async savePending(pending) {
    await this.writeJson('pending.json', {
      version: 1,
      cleanup: pending.cleanup,
      attachments: pending.attachments,
    })
  }
}
