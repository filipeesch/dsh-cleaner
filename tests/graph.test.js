import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSessionGraph, normalizeSessionId, subagentDescendants } from '../lib/graph.js'

test('session ids normalize across the two stored dialects', () => {
  assert.equal(normalizeSessionId('session-ABC-123'), 'abc-123')
  assert.equal(normalizeSessionId('abc-123'), 'abc-123')
  assert.equal(normalizeSessionId('  '), null)
})

test('only subagent edges are traversed and ordinary forks stay independent', () => {
  const graph = buildSessionGraph([
    { id: 'session-root', createdAt: 1 },
    { id: 'child', parentSession: 'session-root', origin: 'subagent', createdAt: 2 },
    { id: 'session-grandchild', parentSession: 'child', origin: 'subagent', createdAt: 3 },
    { id: 'session-fork', parentSession: 'session-root', createdAt: 4 },
    { id: 'session-fork-child', parentSession: 'session-fork', origin: 'subagent', createdAt: 5 },
    { id: 'session-orphan', parentSession: 'session-missing', origin: 'subagent', createdAt: 6 },
  ])
  assert.deepEqual([...subagentDescendants(graph, ['session-root'])].sort(), ['child', 'session-grandchild'])
  assert.deepEqual([...subagentDescendants(graph, ['root'])].sort(), ['child', 'session-grandchild'])
  assert.deepEqual([...subagentDescendants(graph, ['session-fork'])], ['session-fork-child'])
  assert.deepEqual([...subagentDescendants(graph, ['session-orphan'])], [])
})

test('duplicate normalized session identities fail closed', () => {
  assert.throws(
    () => buildSessionGraph([
      { id: 'session-abc', createdAt: 1 },
      { id: 'abc', createdAt: 2 },
    ]),
    error => error.code === 'session-identity-ambiguous',
  )
})
