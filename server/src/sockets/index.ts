import type { Server } from 'socket.io'
import type { ClientToServerEvents, ServerToClientEvents, Violation } from '@assessment/shared'
import db from '../services/db'

export function registerSockets(io: Server) {
  io.on('connection', (socket) => {

    // Candidate joins their session room
    socket.on('join_session', (token: string) => {
      socket.join(`session:${token}`)
    })

    // Admin joins monitoring room
    socket.on('join_monitor', (adminId: string) => {
      socket.join(`monitor:${adminId}`)
    })

    // Candidate reports a violation → save to DB + broadcast to admin monitors
    socket.on('log_violation', async (data: Violation) => {
      await db('assessment_violations').insert({
        token:        data.token,
        type:         data.type,
        snapshot_url: data.snapshotUrl ?? null,
        occurred_at:  new Date(data.timestamp),
      }).catch(() => {})

      // Broadcast to all admin monitors
      io.to('monitor:all').emit('violation_logged', data)
    })

    socket.on('disconnect', () => {})
  })
}
