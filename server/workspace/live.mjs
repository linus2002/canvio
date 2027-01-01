import { WebSocketServer } from 'ws'
import * as Y from 'yjs'
import { readMeta, readPages } from '../../shared/pages.mjs'
import { readSheets } from '../../shared/sheets.mjs'
import { atLeast } from './access.mjs'
import { isId } from './http.mjs'
import { uid } from './secrets.mjs'
import { changeLog, guard } from './sheets.mjs'

/**
 * Open connections. A tab has one for the person (notifications and lists) and one for the project
 * it has open. Text messages are JSON; binary ones carry document changes, with one byte for the kind.
 */
export const ASK = 0, CHANGE = 1
const COLORS = ['#D8343F', '#2F6F9F', '#0F8A6A', '#D96A22', '#B23A8E', '#5B6BD6', '#8A6D1F', '#C2477F', '#3D7F3A', '#A14B2A', '#1D8AA8', '#7B4FC9']
const COMPACT_AT = 200
const LARGEST_DOC = 60 * 1024 * 1024
/** What one connection may send in two seconds. A large paste fits easily; a flood does not. */
const MOST_CHANGES = 400, MOST_BYTES = 32 * 1024 * 1024
/** A connection that takes nothing in would otherwise pile up in memory. It is closed, and syncs again on return. */
const MOST_WAITING = 32 * 1024 * 1024
/** Kinds that are edited through a shared document. The others have one person editing at a time. */
export const isShared = (kind) => ['design', 'animation', 'whiteboard', 'sheet'].includes(kind)

export function live({ db, access, onEdited, onIdle, log = () => undefined }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 24 * 1024 * 1024 })
  const people = new Set(), rooms = new Map()
  let publicUser = () => null
  const changes = changeLog({ db, log })

  const give = (c, data) => { if (c.ws.readyState !== 1) return; if (c.ws.bufferedAmount > MOST_WAITING) { c.ws.terminate(); return } c.ws.send(data) }
  const say = (c, m) => give(c, JSON.stringify(m))
  const pack = (kind, data) => { const b = Buffer.allocUnsafe(data.length + 1); b[0] = kind; b.set(data, 1); return b }

  /* Shared documents */

  function openRoom(projectId) {
    const has = rooms.get(projectId)
    if (has) return has
    const project = db.get('SELECT * FROM projects WHERE id = ?', projectId)
    const room = { id: projectId, kind: project.kind, conns: new Set(), doc: null, pending: 0, authors: new Set(), editor: null, quiet: null, uses: 0, visited: false }
    if (isShared(project.kind)) {
      const doc = (room.doc = new Y.Doc())
      const saved = db.get('SELECT state FROM project_docs WHERE project_id = ?', projectId)
      if (saved) Y.applyUpdate(doc, saved.state)
      for (const u of db.all('SELECT data FROM project_updates WHERE project_id = ? ORDER BY seq', projectId)) { Y.applyUpdate(doc, u.data); room.pending++ }
      doc.on('update', (update, origin) => {
        // Written down before anyone hears of it, so what people see is what is kept.
        db.run('INSERT INTO project_updates (project_id, data) VALUES (?, ?)', projectId, update)
        room.pending++
        const packed = pack(CHANGE, update)
        for (const c of room.conns) if (c !== origin) give(c, packed)
        const by = origin?.user?.id ?? (typeof origin === 'string' ? origin : null)
        if (by) room.authors.add(by)
        touched(room, by)
        if (room.pending >= COMPACT_AT) compact(room)
      })
      if (project.kind === 'sheet') changes.follow(room)
    }
    rooms.set(projectId, room)
    return room
  }
  function compact(room) {
    if (!room.doc || !room.pending) return
    db.tx(() => {
      db.run('INSERT INTO project_docs (project_id, state) VALUES (?1, ?2) ON CONFLICT (project_id) DO UPDATE SET state = ?2', room.id, Y.encodeStateAsUpdate(room.doc))
      db.run('DELETE FROM project_updates WHERE project_id = ?', room.id)
    })
    room.pending = 0
  }
  /** The project's own record follows its content, a moment later and never for every keystroke. */
  function touched(room, by) {
    if (by) room.lastBy = by
    room.quiet ??= setTimeout(() => settle(room), 800)
  }
  function settle(room) {
    clearTimeout(room.quiet); room.quiet = null
    if (!room.doc) return
    const m = readMeta(room.doc)
    db.run('UPDATE projects SET title = ?, width = ?, height = ?, page_count = ?, updated_at = ?, rev = rev + 1 WHERE id = ?', m.title.slice(0, 200), m.width, m.height, Math.max(1, room.doc.getMap(room.kind === 'sheet' ? 'sheets' : 'pages').size), Date.now(), room.id)
    onEdited(room.id, room.lastBy, room.authors)
  }
  function leaveRoom(room) {
    // Still held by someone, or by work on the server that is under way.
    if (room.conns.size || room.uses) return
    room.uses++
    try {
      if (room.quiet) settle(room)
      compact(room)
      if (room.visited && room.authors.size) onIdle(room.id, room.authors)
    } finally { room.uncopy?.(); room.doc?.destroy(); rooms.delete(room.id) }
  }

  /* People in a project */

  const card = (c) => ({ id: c.id, userId: c.user?.id ?? null, name: c.user?.name ?? 'Guest', username: c.user?.username ?? '', picture: c.user?.picture ?? null, color: c.color, level: c.level, at: c.at })
  const others = (c, m) => { for (const o of c.room.conns) if (o !== c) say(o, m) }
  /** One colour per person, the same in all their tabs, and never one that somebody else in here has. */
  function colorFor(room, user) {
    for (const c of room.conns) if (user && c.user?.id === user.id) return c.color
    const used = new Set([...room.conns].map((c) => c.color))
    let at = 0
    for (const ch of user?.id ?? uid()) at = (at * 31 + ch.charCodeAt(0)) % COLORS.length
    for (let i = 0; i < COLORS.length; i++) if (!used.has(COLORS[(at + i) % COLORS.length])) return COLORS[(at + i) % COLORS.length]
    return COLORS[at]
  }
  /** Documents and videos: whoever comes first edits, the rest watch until that person is done. */
  function passTurn(room) {
    if (isShared(room.kind)) return
    if (room.editor && room.conns.has(room.editor) && atLeast(room.editor.level, 'edit')) return
    room.editor = [...room.conns].find((c) => c.wants && atLeast(c.level, 'edit')) ?? null
    for (const c of room.conns) sayTurn(c)
  }
  const sayTurn = (c) => { const e = c.room.editor; if (!isShared(c.room.kind)) say(c, { type: 'turn', holder: e ? card(e) : null, yours: c === e }) }

  /** Checked when joining, on every change of access, and at the moment a link runs out. */
  function recheck(c) {
    const p = db.get('SELECT * FROM projects WHERE id = ?', c.room.id)
    const { level, expires } = access.levelFor(p, c.user?.id, c.token)
    clearTimeout(c.ends)
    if (level === 'none') { say(c, { type: 'removed' }); c.ws.close(4403, 'no access'); return }
    if (expires) c.ends = setTimeout(() => recheck(c), Math.min(expires - Date.now() + 50, 2 ** 31 - 1))
    if (level !== c.level) {
      c.level = level
      say(c, { type: 'level', level })
      others(c, { type: 'join', person: card(c) })
    }
    passTurn(c.room)
  }

  function join(ws, who, projectId, token) {
    const p = db.get('SELECT * FROM projects WHERE id = ?', projectId), { level, expires } = access.levelFor(p, who?.user.id, token)
    if (level === 'none') { ws.close(4404, 'not found'); return }
    const room = openRoom(projectId)
    if (room.conns.size >= 100) { ws.close(4429, 'full'); return }
    const c = { ws, id: uid(), user: who ? pick(who.user) : null, sessionId: who?.sessionId, token, room, level, at: null, alive: true, budget: 200, changes: 0, bytes: 0, color: '', wants: false }
    c.color = colorFor(room, c.user)
    room.conns.add(c); room.visited = true
    if (expires) c.ends = setTimeout(() => recheck(c), Math.min(expires - Date.now() + 50, 2 ** 31 - 1))
    say(c, { type: 'welcome', you: card(c), people: [...room.conns].filter((o) => o !== c).map(card) })
    others(c, { type: 'join', person: card(c) })
    // Asks for whatever this browser has that is not here yet, such as edits made while offline.
    if (room.doc) ws.send(pack(ASK, Y.encodeStateVector(room.doc)))
    passTurn(room)
    sayTurn(c)
    ws.on('message', (data, binary) => { try { binary ? change(c, data) : hear(c, data) } catch (e) { log(e); ws.close(1011, 'error') } })
    const gone = () => {
      if (!room.conns.delete(c)) return
      clearTimeout(c.ends)
      others(c, { type: 'leave', id: c.id })
      passTurn(room)
      try { leaveRoom(room) } catch (e) { log(e) }
    }
    ws.on('close', gone)
    ws.on('error', () => ws.terminate())
    beat(c)
  }
  const pick = ({ id, name, username, picture }) => ({ id, name, username, picture })

  function change(c, data) {
    const { room } = c, kind = data[0], body = new Uint8Array(data.buffer, data.byteOffset + 1, data.length - 1)
    if (!room.doc) return
    c.bytes += data.length
    // Nothing is lost: the browser keeps its changes and sends them when it comes back.
    if (++c.changes > MOST_CHANGES || c.bytes > MOST_BYTES) { c.ws.close(4429, 'slow down'); return }
    if (kind === ASK) { let diff; try { diff = Y.encodeStateAsUpdate(room.doc, body) } catch { c.ws.close(1007, 'unreadable'); return } c.ws.send(pack(CHANGE, diff)); say(c, { type: 'synced' }); return }
    if (kind !== CHANGE) return
    // Looked up again for every change. What this connection was allowed a minute ago does not count.
    const { level } = access.levelFor(db.get('SELECT * FROM projects WHERE id = ?', room.id), c.user?.id, c.token)
    if (!atLeast(level, 'edit') || !c.user) {
      // An empty change, which every sync begins with, asks for nothing.
      if (body.length > 2) say(c, { type: 'refused' })
      if (level !== c.level) recheck(c)
      return
    }
    try { Y.decodeUpdate(body) } catch { c.ws.close(1007, 'unreadable'); return }
    if (db.get('SELECT LENGTH(state) AS n FROM project_docs WHERE project_id = ?', room.id)?.n > LARGEST_DOC) { say(c, { type: 'refused', why: 'full' }); return }
    const why = room.kind === 'sheet' && body.length > 2 ? guard(room, body, c.user.id, level) : null
    if (why) { say(c, { type: 'refused', why }); return }
    Y.applyUpdate(room.doc, body, c)
    say(c, { type: 'kept' })
  }

  function hear(c, data) {
    if (data.length > 20_000 || c.budget <= 0) return
    c.budget--
    let m
    try { m = JSON.parse(data.toString()) } catch { return }
    if (m?.type === 'at') {
      const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : 0)
      c.at = { pageId: isId(m.pageId) ? m.pageId : '', x: n(m.x), y: n(m.y), pointer: m.pointer === true, selected: Array.isArray(m.selected) ? m.selected.filter(isId).slice(0, 50) : [], editing: isId(m.editing) && atLeast(c.level, 'edit') ? m.editing : null }
      others(c, { type: 'at', id: c.id, at: c.at })
    } else if (m?.type === 'want-turn') { c.wants = m.on !== false; if (!c.wants && c.room.editor === c) c.room.editor = null; passTurn(c.room) }
  }

  /* Connections of a person */

  function beat(c) { c.ws.on('pong', () => { c.alive = true }) }
  const everyone = function* () { yield* people; for (const r of rooms.values()) yield* r.conns }
  const heart = setInterval(() => { for (const c of everyone()) { if (!c.alive) c.ws.terminate(); else { c.alive = false; c.ws.ping() } } }, 25_000)
  const refill = setInterval(() => { for (const r of rooms.values()) for (const c of r.conns) { c.budget = 200; c.changes = 0; c.bytes = 0 } }, 2000)
  heart.unref(); refill.unref()

  const api = {
    setPublicUser: (fn) => { publicUser = fn },
    accept(req, socket, head, { who, projectId, token }) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        if (projectId) return join(ws, who, projectId, token)
        if (!who) return ws.close(4401, 'sign in')
        const c = { ws, user: pick(who.user), sessionId: who.sessionId, alive: true }
        people.add(c)
        ws.on('close', () => people.delete(c)); ws.on('error', () => ws.terminate())
        beat(c)
        say(c, { type: 'ready' })
      })
    },
    toUser: (userId, m) => { for (const c of people) if (c.user.id === userId) say(c, m) },
    toTeam(teamId, m) { const ids = new Set(db.all('SELECT user_id FROM team_members WHERE team_id = ?', teamId).map((r) => r.user_id)); for (const c of people) if (ids.has(c.user.id)) say(c, m) },
    toProject: (projectId, m) => { for (const c of rooms.get(projectId)?.conns ?? []) say(c, m) },
    /** Runs after anything that can change who may do what. */
    accessChanged(projectId) { const r = rooms.get(projectId); if (r) for (const c of [...r.conns]) recheck(c) },
    accessChangedFor(userId) { for (const r of rooms.values()) for (const c of [...r.conns]) if (c.user?.id === userId) recheck(c) },
    closeProject(projectId) { for (const c of [...(rooms.get(projectId)?.conns ?? [])]) { say(c, { type: 'removed' }); c.ws.close(4403, 'removed') } },
    closeSession: (sessionId) => { for (const c of [...everyone()]) if (c.sessionId === sessionId) c.ws.close(4401, 'signed out') },
    closeUser: (userId) => { for (const c of [...everyone()]) if (c.user?.id === userId) c.ws.close(4401, 'signed out') },
    renamed(userId) {
      const u = publicUser(userId)
      for (const c of everyone()) if (c.user?.id === userId) { c.user = u; if (c.room) others(c, { type: 'join', person: card(c) }) }
    },
    hasTurn(projectId, userId) { const e = rooms.get(projectId)?.editor; return !e || e.user?.id === userId },
    /** Who is in which project now, for the project lists. */
    counts: () => ({ people: people.size, rooms: rooms.size, connections: [...rooms.values()].reduce((n, r) => n + r.conns.size, 0) }),
    presence(projectId) { const seen = new Map(); for (const c of rooms.get(projectId)?.conns ?? []) if (c.user) seen.set(c.user.id, card(c)); return [...seen.values()] },
    online: (userId) => [...everyone()].some((c) => c.user?.id === userId),
    /** Changes a shared document from the server, as an ordinary edit everyone receives. */
    withDoc(projectId, by, fn) {
      const room = openRoom(projectId)
      room.uses++
      try { return fn(room.doc, by) } finally { room.uses--; leaveRoom(room) }
    },
    contentOf(projectId) { return api.withDoc(projectId, null, (doc) => ({ ...readMeta(doc), pages: readPages(doc), ...(doc.getMap('sheets').size ? { sheet: { sheets: readSheets(doc) } } : {}) })) },
    /** Hands over whoever edited since the last version, and starts counting again. */
    takeAuthors(projectId) { const r = rooms.get(projectId); if (!r) return []; const a = [...r.authors]; r.authors.clear(); return a },
    close() {
      clearInterval(heart); clearInterval(refill)
      for (const c of everyone()) c.ws.terminate()
      for (const r of [...rooms.values()]) { r.conns.clear(); leaveRoom(r) }
      wss.close()
    },
  }
  return api
}
