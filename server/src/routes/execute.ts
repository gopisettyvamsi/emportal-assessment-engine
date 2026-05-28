import type { FastifyInstance } from 'fastify'
import axios from 'axios'

const JUDGE0_URL = process.env.JUDGE0_URL ?? 'http://localhost:2358'

export async function executeRoutes(app: FastifyInstance) {
  app.post<{ Body: { source_code: string; language_id: number; stdin?: string } }>(
    '/',
    async (req, reply) => {
      const { source_code, language_id, stdin } = req.body

      // Submit to Judge0
      const submission = await axios.post(`${JUDGE0_URL}/submissions?wait=true`, {
        source_code,
        language_id,
        stdin: stdin ?? '',
      })

      const { stdout, stderr, compile_output, status, time, memory } = submission.data

      return {
        success: true,
        data: {
          stdout:         stdout ?? '',
          stderr:         stderr ?? compile_output ?? '',
          status:         status?.description ?? 'Unknown',
          status_id:      status?.id,
          time,
          memory,
        },
      }
    }
  )

  // Supported languages list
  app.get('/languages', async () => {
    const res = await axios.get(`${JUDGE0_URL}/languages`)
    return { success: true, data: res.data }
  })
}
