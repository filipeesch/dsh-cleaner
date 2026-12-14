import { CleanerError, isCleanerError } from './errors.js'

const BASE = '/plugins/dsh-cleaner'
const MAX_BODY_BYTES = 16 * 1024

function sendJson(res, status, payload) {
  if (res.headersSent) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) {
      throw new CleanerError('body-too-large', 'The request body is too large.', { status: 413 })
    }
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new CleanerError('invalid-json', 'The request body is not valid JSON.', { status: 400 })
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new CleanerError('invalid-body', 'The request body must be a JSON object.', { status: 400 })
  }
  return value
}

function ownerOnly(peer) {
  return peer?.principal?.kind === 'owner'
}

/**
 * Register the owner-authenticated Host routes used by the Cleaner settings
 * page. Returns one disposer; all routes belong to the same plugin context.
 * @param {any} webCtx
 * @param {any} service
 */
export function registerRoutes(webCtx, service) {
  const logger = webCtx.logger ?? service.logger
  const disposers = []
  const register = (path, handler) => {
    disposers.push(webCtx.webServer.register({
      kind: 'exact',
      auth: 'required',
      path,
      handler,
    }))
  }

  const route = (method, path, options, operation) => {
    register(path, async (req, res, peer) => {
      if (!ownerOnly(peer)) {
        sendJson(res, 403, { ok: false, code: 'forbidden', message: 'Owner access is required.' })
        return
      }
      if (req.method !== method) {
        res.setHeader('allow', method)
        sendJson(res, 405, { ok: false, code: 'method-not-allowed', message: `Use ${method}.` })
        return
      }
      if (options?.postHeader === true && req.headers?.['x-dsh-cleaner'] !== '1') {
        sendJson(res, 403, { ok: false, code: 'header-required', message: 'The Cleaner request header is required.' })
        return
      }
      try {
        const body = options?.body === true ? await readJsonBody(req) : undefined
        const result = await operation({ req, body })
        sendJson(res, 200, { ok: true, ...result })
      } catch (error) {
        const status = isCleanerError(error) && Number.isInteger(error.status) ? error.status : 500
        if (!isCleanerError(error) || status >= 500) {
          logger.error(`dsh-cleaner: route ${method} ${path} failed: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
        }
        sendJson(res, status, {
          ok: false,
          code: errorCode(error),
          message: isCleanerError(error) ? error.message : 'The cleanup request failed.',
        })
      }
    })
  }

  route('GET', `${BASE}/state`, {}, async ({ req }) => {
    let fresh = false
    try {
      fresh = new URL(String(req.url), 'http://localhost').searchParams.get('fresh') === '1'
    } catch {
      fresh = false
    }
    return { state: await service.getState({ fresh }) }
  })

  route('POST', `${BASE}/settings`, { postHeader: true, body: true }, async ({ body }) => {
    const state = await service.updateSettings(body)
    return { state }
  })

  route('POST', `${BASE}/preview`, { postHeader: true, body: true }, async ({ body }) => {
    return { preview: await service.preview(body.scope) }
  })

  route('POST', `${BASE}/purge`, { postHeader: true, body: true }, async ({ body }) => {
    if (body.confirmed !== true) {
      throw new CleanerError('confirmation-required', 'Confirm the permanent deletion before starting.', { status: 400 })
    }
    const result = await service.startManual(body.scope, body.fingerprint)
    return { run: result }
  })

  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch (error) {
        logger.warn(`dsh-cleaner: route disposal failed: ${String(error)}`)
      }
    }
  }
}

function errorCode(error) {
  return isCleanerError(error)
    ? error.code
    : typeof error?.code === 'string'
      ? error.code
      : 'internal'
}
