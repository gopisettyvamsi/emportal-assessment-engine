import type { FastifyInstance } from 'fastify'
import db from '../services/db'

export async function sessionRoutes(app: FastifyInstance) {
  // Validate token + return session data
  app.get<{ Params: { token: string } }>('/:token', async (req, reply) => {
    const { token } = req.params
    const session = await db('assessment_sessions')
      .where({ token })
      .whereNull('deleted_at')
      .first()

    if (!session) return reply.status(404).send({ error: 'Invalid or expired link' })
    if (session.status === 'expired') return reply.status(410).send({ error: 'This link has expired' })
    if (session.status === 'submitted') return reply.status(409).send({ error: 'Already submitted' })

    return { success: true, data: session }
  })

  // Start session (candidate clicks Begin)
  app.post<{ Params: { token: string } }>('/:token/start', async (req, reply) => {
    const { token } = req.params
    const updated = await db('assessment_sessions')
      .where({ token, status: 'pending' })
      .update({ status: 'active', started_at: new Date() })

    if (!updated) return reply.status(400).send({ error: 'Cannot start session' })
    return { success: true }
  })

  // Submit session
  app.post<{ Params: { token: string }; Body: { answers: any[] } }>('/:token/submit', async (req, reply) => {
    const { token } = req.params
    const { answers } = req.body

    await db('assessment_sessions')
      .where({ token })
      .update({ status: 'submitted', submitted_at: new Date(), answers: JSON.stringify(answers) })

    return { success: true }
  })
}
