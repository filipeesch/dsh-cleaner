/** Stable errors returned by the Cleaner host service and its routes. */
export class CleanerError extends Error {
  /**
   * @param {string} code - Stable machine-readable code.
   * @param {string} message - Human-readable message.
   * @param {{ status?: number, cause?: unknown }} [options]
   */
  constructor(code, message, options = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'CleanerError'
    this.code = code
    this.status = Number.isInteger(options.status) ? options.status : 500
  }
}

/** @param {unknown} error @returns {error is CleanerError} */
export function isCleanerError(error) {
  return error instanceof CleanerError
}
