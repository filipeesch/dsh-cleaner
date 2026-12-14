import { lstat, readdir, realpath, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, normalize, parse, relative, sep } from 'node:path'
import { CleanerError } from './errors.js'

/** A Host session id is also a single safe directory name. */
export function safeId(id) {
  return typeof id === 'string' && id !== '' && id !== '.' && id !== '..'
    && !id.includes('/') && !id.includes('\\') && !id.includes('\0')
    && !isAbsolute(id) && !/^[A-Za-z]:/u.test(id) && !/^\\\\/u.test(id)
}

function unsafe(message) {
  return new CleanerError('session-location-unsafe', message, { status: 409 })
}

function unavailable(message) {
  return new CleanerError('session-location-unavailable', message, { status: 503 })
}

function inside(parent, candidate) {
  const offset = relative(parent, candidate)
  return offset === '' || (offset !== '..' && !offset.startsWith(`..${sep}`) && !isAbsolute(offset))
}

async function checkedStat(path, kind, allowMissing = false) {
  try {
    const stat = await lstat(path)
    if (stat.isSymbolicLink()) throw unsafe(`${kind} uses a symbolic link or junction`)
    return stat
  } catch (cause) {
    if (cause instanceof CleanerError) throw cause
    if (allowMissing && cause?.code === 'ENOENT') return null
    throw unavailable(`${kind} cannot be inspected`)
  }
}

async function checkCanonicalAncestry(path, checked) {
  let current = path
  while (!checked.has(current)) {
    const stat = await checkedStat(current, 'canonical deletion ancestry')
    if (!stat.isDirectory()) throw unsafe('canonical deletion ancestry is not a directory')
    checked.add(current)
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }
}

// Match the Host's committed generation names, with either physical encoding.
function isCommittedLog(filename) {
  return /^session(?:\.v([1-9][0-9]*))?\.jsonl(?:\.zstd)?$/u.test(filename)
}

async function checkLogLocation(path, directory, allowMissing = false) {
  const stat = await checkedStat(path, 'session location', allowMissing)
  if (stat === null) return false
  if (!stat.isFile()) throw unsafe('session location is not a regular file')
  let canonical
  try {
    canonical = await realpath(path)
  } catch {
    throw unavailable('session location cannot be canonicalized')
  }
  if (!inside(directory, canonical)) throw unsafe('session location escapes its directory')
  return true
}

async function checkSessionLogs(entry) {
  if (await checkLogLocation(entry.location, entry.realDirectory, true)) return
  let filenames
  try {
    filenames = await readdir(entry.realDirectory)
  } catch {
    throw unavailable('session directory cannot be inspected')
  }
  for (const filename of filenames) {
    if (isCommittedLog(filename)) await checkLogLocation(join(entry.realDirectory, filename), entry.realDirectory)
  }
}

/**
 * Validate the cheap, in-memory location inventory. This rejects unsafe ids,
 * duplicate identities, non-JSONL locations, and paths that are not scoped to
 * the session id before any filesystem mutation.
 * @param {readonly any[]} snapshots
 * @returns {{ byId: Map<string, any>, entries: any[], withLocation: number, supported: boolean }}
 */
export function indexSessionLocations(snapshots) {
  if (!Array.isArray(snapshots)) throw unavailable('session location inventory is invalid')
  const byId = new Map()
  const entries = []
  let withLocation = 0
  for (const snapshot of snapshots) {
    const header = snapshot?.header
    const id = header?.id
    if (!safeId(id) || byId.has(id)) throw unsafe('session location inventory has an unsafe or duplicate id')
    const entry = { id, snapshot, header, location: null, directory: null }
    if (snapshot.location !== undefined) {
      const location = snapshot.location
      if (location === null || typeof location !== 'object' || location.kind !== 'jsonl'
        || typeof location.path !== 'string' || location.path === '' || location.path.includes('\0')
        || !isAbsolute(location.path)) {
        throw unsafe('session location must be an absolute JSONL file path')
      }
      const path = normalize(location.path)
      if (path !== location.path) throw unsafe('session location must be normalized')
      const directory = dirname(path)
      if (directory === parse(path).root || basename(directory) !== id) {
        throw unsafe('session location is not session-scoped')
      }
      entry.location = path
      entry.directory = directory
      withLocation += 1
    }
    entries.push(entry)
    byId.set(id, entry)
  }
  // A store with no per-session location at all is not the JSONL backend this
  // plugin knows how to delete from. A live, unmaterialized session may simply
  // have no location while the rest of the inventory proves backend support.
  const supported = snapshots.length === 0 || withLocation > 0
  return { byId, entries, withLocation, supported }
}

/**
 * Resolve the recursively removable directory for one session after checking
 * that it is an exclusive, non-linking directory scoped to that id and that
 * no other session directory overlaps it lexically.
 * @param {any} entry
 * @param {readonly any[]} entries
 * @returns {Promise<{ status: 'present' | 'missing', sessionDirectory: string | null }>}
 */
export async function resolveExclusiveSessionDirectory(entry, entries) {
  if (!entry?.directory) return { status: 'missing', sessionDirectory: null }
  const parent = dirname(entry.directory)
  const storageRoot = dirname(parent)
  if (storageRoot !== parse(storageRoot).root) {
    const rootStat = await checkedStat(storageRoot, 'storage-root ancestor', true)
    if (rootStat !== null && !rootStat.isDirectory()) throw unsafe('storage-root ancestor is not a directory')
  }
  const parentStat = await checkedStat(parent, 'session-root ancestor', true)
  if (parentStat !== null && !parentStat.isDirectory()) throw unsafe('session-root ancestor is not a directory')
  const directoryStat = await checkedStat(entry.directory, 'session directory', true)
  if (directoryStat === null) return { status: 'missing', sessionDirectory: null }
  if (!directoryStat.isDirectory()) throw unsafe('session directory is not a directory')

  let realDirectory
  try {
    realDirectory = await realpath(entry.directory)
  } catch {
    throw unavailable('session directory cannot be canonicalized')
  }
  await checkCanonicalAncestry(realDirectory, new Set())
  if (entry.location) await checkSessionLogs({ location: entry.location, realDirectory })

  for (const other of entries) {
    if (other === entry || !other.directory) continue
    if (inside(entry.directory, other.directory) || inside(other.directory, entry.directory)) {
      throw unsafe('session locations overlap')
    }
  }
  return { status: 'present', sessionDirectory: realDirectory }
}

/**
 * Permanently remove one already-validated session directory.
 * @param {string} sessionDirectory
 */
export async function removeSessionDirectory(sessionDirectory) {
  try {
    await rm(sessionDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    try {
      await lstat(sessionDirectory)
      throw new CleanerError('session-delete-unconfirmed', 'The session directory still exists after deletion.', {
        status: 503,
      })
    } catch (cause) {
      if (cause instanceof CleanerError) throw cause
      if (cause?.code !== 'ENOENT') throw cause
    }
  } catch (cause) {
    if (cause instanceof CleanerError) throw cause
    throw new CleanerError('session-delete-failed', 'The session directory could not be deleted.', {
      cause,
      status: 503,
    })
  }
}
