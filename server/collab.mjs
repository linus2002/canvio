// A small relay for realtime editing between devices. Development use only: it has no sign-in,
// so put it behind your own authentication before exposing it.
//   npm run collab
//   VITE_COLLAB_WS_URL=ws://localhost:4400 npm run dev
import { WebSocketServer } from 'ws'

const port = Number(process.env.PORT ?? 4400)
const host = process.env.HOST ?? '127.0.0.1'
const rooms = new Map()
const wss = new WebSocketServer({ port, host, maxPayload: 40 * 1024 * 1024 })

wss.on('connection', (socket, request) => {
  const room = new URL(request.url ?? '/', 'http://localhost').searchParams.get('room')
  if (!room) return socket.close(1008, 'room is required')
  const members = rooms.get(room) ?? new Set()
  rooms.set(room, members.add(socket))
  socket.on('message', (data, isBinary) => {
    for (const other of members) if (other !== socket && other.readyState === 1) other.send(data, { binary: isBinary })
  })
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    members.delete(socket)
    if (!members.size) rooms.delete(room)
  })
})
console.log(`CANVIO relay listening on ws://${host}:${port}`)
