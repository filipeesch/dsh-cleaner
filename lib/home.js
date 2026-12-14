import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/** Expand a leading tilde without touching the rest of the path. */
function expandHome(value) {
  if (value === '~') return homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
  return value
}

/**
 * Resolve the harness home the same way the shipped plugins do: an explicit
 * DSH_HOME wins, otherwise ~/.dsh. Empty or whitespace DSH_HOME is ignored.
 * @param {NodeJS.ProcessEnv} env
 * @returns {string}
 */
export function resolveDshHome(env = process.env) {
  const configured = typeof env.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  return resolve(configured === '' ? join(homedir(), '.dsh') : expandHome(configured))
}

/** @param {NodeJS.ProcessEnv} [env] */
export function cleanerDataDir(env = process.env) {
  return join(resolveDshHome(env), 'plugin-data', 'dsh-cleaner')
}
