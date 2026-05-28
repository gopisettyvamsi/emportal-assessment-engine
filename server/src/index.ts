import 'dotenv/config'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import { Server } from 'socket.io'
import { registerRoutes } from './routes'
import { registerSockets } from './sockets'

const PORT = Number(process.env.SERVER_PORT ?? 4000)

async function bootstrap() {
  const app = Fastify({ logger: true })

  await app.register(cors, {
    origin: process.env.WEB_URL ?? 'http://localhost:3000',
    credentials: true,
  })

  // ── REST routes ─────────────────────────────────────────────────────────────
  await registerRoutes(app)

  // ── Socket.io ───────────────────────────────────────────────────────────────
  await app.listen({ port: PORT, host: '0.0.0.0' })

  const io = new Server(app.server, {
    cors: {
      origin: process.env.WEB_URL ?? 'http://localhost:3000',
      credentials: true,
    },
  })

  registerSockets(io)

  console.log(`Assessment server running on http://localhost:${PORT}`)
}

bootstrap().catch((err) => {
  console.error(err)
  process.exit(1)
})
