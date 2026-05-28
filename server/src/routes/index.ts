import type { FastifyInstance } from 'fastify'
import { sessionRoutes } from './session'
import { executeRoutes } from './execute'
import { snapshotRoutes } from './snapshot'

export async function registerRoutes(app: FastifyInstance) {
  app.register(sessionRoutes,  { prefix: '/api/session'  })
  app.register(executeRoutes,  { prefix: '/api/execute'  })
  app.register(snapshotRoutes, { prefix: '/api/snapshot' })

  app.get('/health', async () => ({ status: 'ok' }))
}
