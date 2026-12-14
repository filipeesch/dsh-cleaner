import { CleanerError } from './errors.js'

/** Only durable exchange messages renew the inactivity clock. */
export const MESSAGE_TYPES = new Set(['user/message', 'assistant/message'])

const ATTACHMENT_ID = /^sha256:[a-f0-9]{64}$/

/**
 * Latest user or assistant message time in a persisted log, or zero when the
 * session has no durable exchange yet.
 * @param {readonly any[]} events
 * @returns {number}
 */
export function lastMessageTime(events) {
  let latest = 0
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || !MESSAGE_TYPES.has(event.type)) continue
    if (typeof event.time === 'number' && Number.isFinite(event.time) && event.time > latest) latest = event.time
  }
  return latest
}

/**
 * Last title written to the session, when one exists.
 * @param {readonly any[]} events
 * @returns {string | null}
 */
export function extractTitle(events) {
  let title = null
  for (const event of Array.isArray(events) ? events : []) {
    if (event?.type !== 'session/title') continue
    const candidate = event.data?.title
    if (typeof candidate === 'string' && candidate.trim() !== '') title = candidate
  }
  return title
}

/**
 * Collect every attachment id referenced by a durable event payload. The
 * walker follows only explicit `attachmentId` fields (the shape the Host
 * emits); text that merely mentions a digest is not a live reference.
 * @param {readonly any[]} events
 * @returns {string[]}
 */
export function attachmentIdsFromEvents(events) {
  const ids = new Set()
  const stack = []
  for (const event of Array.isArray(events) ? events : []) {
    if (event && typeof event === 'object' && 'data' in event) stack.push(event.data)
  }
  while (stack.length > 0) {
    const value = stack.pop()
    if (value === null || value === undefined) continue
    if (typeof value !== 'object') continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== null && typeof item === 'object') stack.push(item)
      }
      continue
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === 'attachmentId' && typeof child === 'string' && ATTACHMENT_ID.test(child)) ids.add(child)
      else if (child !== null && typeof child === 'object') stack.push(child)
    }
  }
  return [...ids]
}

/**
 * Summarize the durable data needed by the retention policy. The event list
 * itself is never retained by this plugin.
 * @param {readonly any[]} events
 */
export function summarizeEvents(events) {
  return {
    lastActivity: lastMessageTime(events),
    title: extractTitle(events),
    attachmentIds: attachmentIdsFromEvents(events),
  }
}

/**
 * Read a session's committed events through the public persistence handle.
 * A live session is flushed first so its latest accepted messages are visible.
 * Synchronous Session history readers are deliberately not used.
 * @param {any} persistence
 * @param {any} sessions
 * @param {string} sessionId
 * @returns {Promise<readonly any[]>}
 */
export async function readSessionEvents(persistence, sessions, sessionId) {
  const live = typeof sessions?.get === 'function' ? sessions.get(sessionId) : undefined
  if (live !== undefined && typeof sessions.flush === 'function') {
    try {
      await sessions.flush(live)
    } catch (cause) {
      throw new CleanerError('session-flush-failed', `Cannot flush session '${sessionId}'.`, { cause, status: 503 })
    }
  }
  let handle
  try {
    handle = await persistence.open(sessionId, 'read')
  } catch (cause) {
    throw new CleanerError('session-unavailable', `Cannot open session '${sessionId}'.`, { cause, status: 503 })
  }
  try {
    const read = await handle.read()
    return Array.isArray(read?.events) ? read.events : []
  } catch (cause) {
    throw new CleanerError('session-read-failed', `Cannot read session '${sessionId}'.`, { cause, status: 503 })
  } finally {
    try {
      await handle.close()
    } catch {
      // A completed read is still usable; the backend owns the failed close.
    }
  }
}
