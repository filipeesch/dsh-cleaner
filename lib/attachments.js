import { lstat, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { CleanerError } from './errors.js'

export const ATTACHMENT_ID = /^sha256:([a-f0-9]{64})$/

/**
 * The shipped attachment provider derives content-addressed paths from its
 * configured root. Ask that provider for one path, verify the known shape, and
 * recover the root from it instead of guessing a harness-home location.
 * @param {any} attachments
 * @param {string} attachmentId
 * @returns {string | null}
 */
export function attachmentStorageRoot(attachments, attachmentId) {
  if (typeof attachments?.imageHostPath !== 'function') return null
  const match = ATTACHMENT_ID.exec(attachmentId)
  if (match === null) return null
  const sha = match[1]
  let path
  try {
    path = attachments.imageHostPath({
      attachmentId,
      mediaType: 'image/png',
      bytes: 0,
      width: 0,
      height: 0,
    })
  } catch {
    return null
  }
  if (typeof path !== 'string' || !isAbsolute(path)) return null
  if (basename(path) !== sha || basename(dirname(path)) !== sha.slice(0, 2) || basename(dirname(dirname(path))) !== 'objects') {
    return null
  }
  return dirname(dirname(dirname(path)))
}

/**
 * @param {string} root
 * @param {string} attachmentId
 */
export function attachmentPaths(root, attachmentId) {
  const match = ATTACHMENT_ID.exec(attachmentId)
  if (match === null) throw new CleanerError('attachment-id-invalid', 'Attachment id is not a content digest.', { status: 400 })
  const sha = match[1]
  const prefix = sha.slice(0, 2)
  return {
    imageObject: join(root, 'objects', prefix, sha),
    fileObject: join(root, 'file-objects', prefix, sha),
    fileAliases: join(root, 'files', prefix, sha),
  }
}

async function removeRegularFile(path) {
  let stat
  try {
    stat = await lstat(path)
  } catch (cause) {
    if (cause?.code === 'ENOENT') return false
    throw new CleanerError('attachment-delete-failed', 'An attachment object could not be inspected.', { cause, status: 503 })
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new CleanerError('attachment-delete-unsafe', 'An attachment object is not a regular file.', { status: 409 })
  }
  try {
    await rm(path, { force: true })
  } catch (cause) {
    throw new CleanerError('attachment-delete-failed', 'An attachment object could not be deleted.', { cause, status: 503 })
  }
  return true
}

async function removeAliasDirectory(path) {
  let stat
  try {
    stat = await lstat(path)
  } catch (cause) {
    if (cause?.code === 'ENOENT') return false
    throw new CleanerError('attachment-delete-failed', 'Attachment aliases could not be inspected.', { cause, status: 503 })
  }
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new CleanerError('attachment-delete-unsafe', 'Attachment aliases are not a real directory.', { status: 409 })
  }
  try {
    await rm(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  } catch (cause) {
    throw new CleanerError('attachment-delete-failed', 'Attachment aliases could not be deleted.', { cause, status: 503 })
  }
  return true
}

/**
 * Remove the exclusive content-addressed objects and file aliases for one
 * attachment id. Missing paths are successful (the attachment was already
 * removed or was never an object). Request-image variants are a rebuildable
 * cache and stay in place.
 * @param {string} root
 * @param {string} attachmentId
 * @returns {Promise<{ removed: number }>}
 */
export async function removeAttachment(root, attachmentId) {
  if (!isAbsolute(root)) {
    throw new CleanerError('attachment-delete-failed', 'Attachment root is not absolute.', { status: 503 })
  }
  const paths = attachmentPaths(root, attachmentId)
  let removed = 0
  if (await removeRegularFile(paths.imageObject)) removed += 1
  if (await removeRegularFile(paths.fileObject)) removed += 1
  if (await removeAliasDirectory(paths.fileAliases)) removed += 1
  return { removed }
}
