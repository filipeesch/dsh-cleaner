import { CleanerError } from './errors.js'

const SESSION_PREFIX = /^session-/i

/**
 * Harness session ids appear with and without the `session-` prefix. Compare
 * only one normalized dialect; never use a normalized value as a Host id.
 * @param {unknown} value
 * @returns {string | null}
 */
export function normalizeSessionId(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed === '') return null
  return trimmed.replace(SESSION_PREFIX, '').toLowerCase() || null
}

/**
 * Index persisted headers by normalized id. Duplicate identities fail closed
 * so a candidate is never deleted or traversed under an ambiguous id.
 * @param {readonly any[]} headers
 * @returns {Map<string, { header: any, rawId: string, id: string, parentId: string | null, isSubagent: boolean }>}
 */
export function buildSessionGraph(headers) {
  const byId = new Map()
  for (const header of Array.isArray(headers) ? headers : []) {
    if (header === null || typeof header !== 'object' || Array.isArray(header)) continue
    const rawId = typeof header.id === 'string' ? header.id : null
    const id = normalizeSessionId(rawId)
    if (id === null) continue
    if (byId.has(id)) {
      throw new CleanerError('session-identity-ambiguous', `Session identity '${rawId}' is ambiguous.`, {
        status: 503,
      })
    }
    byId.set(id, {
      header,
      rawId,
      id,
      parentId: normalizeSessionId(header.parentSession),
      isSubagent: header.origin === 'subagent',
    })
  }

  const childrenOf = new Map()
  for (const node of byId.values()) {
    const parent = node.parentId
    if (parent === null || parent === node.id) continue
    if (!node.isSubagent || !byId.has(parent)) continue
    const children = childrenOf.get(parent)
    if (children === undefined) childrenOf.set(parent, [node.id])
    else children.push(node.id)
  }
  return { byId, childrenOf }
}

/**
 * Every subagent descendant of the given raw root ids, transitively. Ordinary
 * forks keep parentSession for provenance but have no `subagent` origin, so a
 * fork and a subagent under that fork are independent conversations.
 * @param {{ byId: Map<string, any>, childrenOf: Map<string, string[]> }} graph
 * @param {readonly string[]} rootIds
 * @param {{ maxNodes?: number }} [options]
 * @returns {Set<string>} Raw Host ids.
 */
export function subagentDescendants(graph, rootIds, options = {}) {
  const maxNodes = Number.isSafeInteger(options.maxNodes) ? options.maxNodes : 100000
  const roots = new Set()
  const seen = new Set()
  const queue = []
  for (const rawId of Array.isArray(rootIds) ? rootIds : []) {
    const id = normalizeSessionId(rawId)
    if (id === null) continue
    roots.add(id)
    queue.push(id)
  }

  const result = new Set()
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const id = queue[cursor]
    if (seen.has(id)) continue
    seen.add(id)
    for (const child of graph.childrenOf.get(id) ?? []) {
      if (!roots.has(child) && !result.has(child)) {
        const node = graph.byId.get(child)
        if (node !== undefined) {
          result.add(node.rawId)
          if (result.size > maxNodes) {
            throw new CleanerError('session-graph-limit-exceeded', 'Session graph exceeds the descendant limit.', {
              status: 413,
            })
          }
        }
      }
      queue.push(child)
    }
  }
  return result
}
