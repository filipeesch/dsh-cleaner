/** Host half of dsh-cleaner: retention settings, scheduling, and permanent deletion. */
import { cleanerDataDir } from './lib/home.js'
import { CleanerStore } from './lib/store.js'
import { CleanerService } from './lib/service.js'
import { registerRoutes } from './lib/routes.js'

export const inject = ['sessionPersistence', 'sessions', 'agents', 'workspaceRegistry']

const STARTUP_CHECK_DELAY_MS = 2000

export function apply(ctx) {
  const logger = ctx.logger ?? console
  const store = new CleanerStore(cleanerDataDir())
  const service = new CleanerService({ ctx, store, logger })

  ctx.effect(() => () => {
    service.dispose()
  }, 'dsh-cleaner: service')

  service.start().catch((error) => {
    logger.error(`dsh-cleaner: state could not be loaded: ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  })

  ctx.effect(() => {
    const timer = setInterval(() => {
      void service.autoTick('interval').catch((error) => {
        logger.error(`dsh-cleaner: hourly check failed: ${String(error)}`)
      })
    }, service.intervalMs)
    return () => clearInterval(timer)
  }, 'dsh-cleaner: hourly check')

  ctx.effect(() => {
    const timer = setTimeout(() => {
      void service.autoTick('startup').catch((error) => {
        logger.error(`dsh-cleaner: startup check failed: ${String(error)}`)
      })
    }, STARTUP_CHECK_DELAY_MS)
    return () => clearTimeout(timer)
  }, 'dsh-cleaner: startup check')

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => registerRoutes(webCtx, service), 'dsh-cleaner: settings routes')
  })
}
