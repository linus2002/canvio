import { Refused, missing, num } from './http.mjs'
import { uid } from './secrets.mjs'

/**
 * Large files arrive in parts. When the connection drops, the browser asks how much is here and goes
 * on from there. A finished one is then handed in like any other file, with `x-upload` in place of bytes.
 */
export const PART = 8 * 1024 * 1024
export const UPLOAD_LIFE = 86_400_000

export function uploads({ db, routes, limit, files, options, room }) {
  const find = (c) => { const u = db.get('SELECT * FROM uploads WHERE id = ? AND user_id = ?', c.params.upload, c.user.id); if (!u) throw missing('This upload'); return u }
  const busy = new Set()
  routes.add('POST', '/uploads', async (c) => {
    limit.take(`upload:${c.user.id}`, 300, 3600)
    const size = Math.floor(num((await c.json()).size, 'Size', 1, Number.MAX_SAFE_INTEGER))
    if (size > options.largestFile) throw new Refused(413, `Files can be at most ${Math.round(options.largestFile / 1024 / 1024)} MB.`, 'too-large')
    if (size > room(c.user.id, null) && !db.get('SELECT 1 FROM team_members WHERE user_id = ?', c.user.id)) throw new Refused(413, 'The online storage is full.', 'full')
    if (db.get('SELECT COUNT(*) AS n FROM uploads WHERE user_id = ?', c.user.id).n >= 10) throw new Refused(429, 'Too many uploads are under way. Wait for one to finish.', 'slow-down')
    const u = { id: uid(), user_id: c.user.id, size, received: 0, created_at: Date.now() }
    db.insert('uploads', u)
    return { id: u.id, received: 0, part: PART }
  })
  routes.add('GET', '/uploads/:upload', (c) => { const u = find(c); return { id: u.id, received: u.received, part: PART } })
  routes.add('PUT', '/uploads/:upload', async (c) => {
    const u = find(c), at = Number(c.query.get('at'))
    if (busy.has(u.id)) throw new Refused(409, 'A part of this file is already on its way.', 'busy')
    // A part that is sent twice, or out of order, is answered with where to go on.
    if (at !== u.received) return { id: u.id, received: u.received, part: PART }
    busy.add(u.id)
    try {
      const n = await files.append(u.id, c.req, u.received, Math.min(PART, u.size - u.received))
      db.run('UPDATE uploads SET received = ? WHERE id = ?', u.received + n, u.id)
      return { id: u.id, received: u.received + n, part: PART }
    } finally { busy.delete(u.id) }
  })
  routes.add('DELETE', '/uploads/:upload', async (c) => { const u = find(c); db.run('DELETE FROM uploads WHERE id = ?', u.id); await files.drop(u.id); return {} })

  /** Turns a complete upload into a stored file. */
  return async function finish(id, userId, max) {
    const u = db.get('SELECT * FROM uploads WHERE id = ? AND user_id = ?', String(id), userId)
    if (!u) throw missing('This upload')
    if (u.received !== u.size) throw new Refused(409, 'This file has not arrived completely yet.', 'unfinished')
    db.run('DELETE FROM uploads WHERE id = ?', u.id)
    if (u.size > max) { await files.drop(u.id); throw new Refused(413, 'The online storage is full.', 'full') }
    return files.adopt(u.id)
  }
}
