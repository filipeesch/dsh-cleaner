import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { indexSessionLocations, resolveExclusiveSessionDirectory } from '../lib/deletion-safety.js'

async function makeLocation(root, id) {
  const directory = join(root, id)
  await mkdir(directory, { recursive: true })
  const path = join(directory, 'session.v4.jsonl')
  await writeFile(path, '{}\n')
  return { id, directory, path }
}

test('the location inventory refuses paths that are not session-scoped', () => {
  assert.throws(
    () => indexSessionLocations([{
      header: { id: 'session-a', createdAt: 1 },
      location: { kind: 'jsonl', path: '/tmp/workspace/session.v4.jsonl' },
    }]),
    error => error.code === 'session-location-unsafe',
  )
  assert.throws(
    () => indexSessionLocations([{
      header: { id: 'session-a', createdAt: 1 },
      location: { kind: 'sqlite', path: '/tmp/db.sqlite' },
    }]),
    error => error.code === 'session-location-unsafe',
  )
})

test('overlapping session directories are refused before recursive removal', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cleaner-safety-'))
  try {
    const outer = await makeLocation(root, 'session-outer')
    const nested = await makeLocation(outer.directory, 'session-inner')
    const snapshots = [
      { header: { id: 'session-outer', createdAt: 1 }, location: { kind: 'jsonl', path: outer.path } },
      { header: { id: 'session-inner', createdAt: 2 }, location: { kind: 'jsonl', path: nested.path } },
    ]
    const index = indexSessionLocations(snapshots)
    const outerEntry = index.byId.get('session-outer')
    const innerEntry = index.byId.get('session-inner')
    await assert.rejects(
      resolveExclusiveSessionDirectory(outerEntry, index.entries),
      error => error.code === 'session-location-unsafe',
    )
    await assert.rejects(
      resolveExclusiveSessionDirectory(innerEntry, index.entries),
      error => error.code === 'session-location-unsafe',
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a session whose directory was already removed resolves as missing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-cleaner-safety-'))
  try {
    const location = await makeLocation(root, 'session-a')
    const snapshots = [{
      header: { id: 'session-a', createdAt: 1 },
      location: { kind: 'jsonl', path: location.path },
    }]
    const index = indexSessionLocations(snapshots)
    await rm(location.directory, { recursive: true, force: true })
    const result = await resolveExclusiveSessionDirectory(index.byId.get('session-a'), index.entries)
    assert.deepEqual(result, { status: 'missing', sessionDirectory: null })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
