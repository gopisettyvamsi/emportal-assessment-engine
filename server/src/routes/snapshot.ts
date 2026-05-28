import type { FastifyInstance } from 'fastify'
import multipart from '@fastify/multipart'
import { uploadSnapshot } from '../services/minio'
import db from '../services/db'

export async function snapshotRoutes(app: FastifyInstance) {
  await app.register(multipart)

  // Upload webcam snapshot from candidate
  app.post<{ Params: { token: string } }>('/:token', async (req, reply) => {
    const { token } = req.params
    const data = await req.file()
    if (!data) return reply.status(400).send({ error: 'No file' })

    const buffer = await data.toBuffer()
    const filename = `snapshots/${token}/${Date.now()}.jpg`
    const url = await uploadSnapshot(buffer, filename)

    await db('assessment_snapshots').insert({
      token,
      url,
      captured_at: new Date(),
    })

    return { success: true, url }
  })
}
