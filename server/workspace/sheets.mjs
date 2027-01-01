import * as Y from 'yjs'
import { meets, rangeIds, spans } from '../../shared/sheets.mjs'
import { atLeast } from './access.mjs'

/* Spreadsheets on the server: protected cells, and who changed what. */

const KEPT = 5000
/** More cells than this at once are noted as one change, such as a paste or a sort. */
const SEPARATE = 12

const maps = (doc) => [...doc.getMap('sheets').entries()].filter(([, m]) => m instanceof Y.Map)
const at = (key) => { const i = key.indexOf('_'); return { r: key.slice(0, i), c: key.slice(i + 1) } }

/** Protected ranges that hold for this person: sheet id -> ranges. The owner is never kept out. */
export function locksFor(doc, userId, level) {
  const out = new Map()
  if (atLeast(level, 'manage')) return out
  for (const [id, m] of maps(doc)) {
    const locks = m.get('locks')
    if (!(locks instanceof Y.Map)) continue
    const mine = [...locks.values()].filter((l) => l && typeof l === 'object' && l.by !== userId && !(Array.isArray(l.people) && l.people.includes(userId))).map((l) => rangeIds(l.range)).filter(Boolean)
    if (mine.length) out.set(id, mine)
  }
  return out
}

/** Whether these changes to a document reach into cells that are protected. */
function breaks(events, locks, was) {
  for (const e of events) {
    const [sheet, part] = e.path, keys = [...e.changes.keys]
    if (sheet === undefined) { if (keys.some(([id]) => locks.has(id))) return true; continue }
    const kept = locks.get(sheet)
    // Somebody else's protection cannot be taken off or changed, on any sheet.
    if (part === 'locks') { if (keys.some(([k]) => was.get(sheet)?.has(k))) return true; continue }
    if (!kept) continue
    if (part === undefined) { if (keys.some(([k, c]) => c.oldValue instanceof Y.Map || (c.action !== 'add' && (k === 'rows' || k === 'cols') && !(e.target.get(k) >= c.oldValue)))) return true; continue }
    for (const [k, c] of keys) {
      if (part === 'cells' || part === 'styles') { const { r, c: col } = at(k); if (kept.some((l) => meets(l, r, col))) return true }
      else if (part === 'merges') { for (const v of [c.oldValue, e.target.get(k)]) if (typeof v === 'string' && kept.some((l) => spans(l, rangeIds(`${k}:${v}`)))) return true }
      else if ((part === 'rowInfo' || part === 'colInfo') && (k[0] === '-' ? c.action !== 'delete' : k[0] === '+' && c.action === 'delete')) { const id = k.slice(1); if (kept.some((l) => (part === 'rowInfo' ? meets(l, id, '') : meets(l, '', id)))) return true }
    }
  }
  return false
}

/**
 * Tries a change on a copy before it is accepted. The copy is made when the first protected range asks
 * for it, and follows the document from then on. Answers `null` when the change is fine.
 */
export function guard(room, body, userId, level) {
  if (atLeast(level, 'manage')) return null
  const locks = locksFor(room.doc, userId, level)
  if (!maps(room.doc).some(([, m]) => [...(m.get('locks')?.values() ?? [])].some((l) => l?.by !== userId))) return null
  if (!room.copy) { const copy = (room.copy = new Y.Doc()); Y.applyUpdate(copy, Y.encodeStateAsUpdate(room.doc)); const follow = (u) => Y.applyUpdate(copy, u, 'same'); room.doc.on('update', follow); room.uncopy = () => { room.doc.off('update', follow); copy.destroy(); room.copy = null } }
  const { copy } = room, sheets = copy.getMap('sheets')
  const foreign = new Map(maps(copy).map(([id, m]) => [id, new Set([...(m.get('locks')?.entries() ?? [])].filter(([, l]) => l?.by !== userId).map(([k]) => k))]))
  let bad = false
  const watch = (events) => { bad ||= breaks(events, locks, foreign) }
  sheets.observeDeep(watch)
  try { Y.applyUpdate(copy, body, 'try') } finally { sheets.unobserveDeep(watch) }
  // A change that waits for an earlier one could turn out to be anything.
  if (copy.store.pendingStructs || copy.store.pendingDs) bad = true
  if (bad) room.uncopy()
  return bad ? 'locked' : null
}

export function changeLog({ db, log = () => undefined }) {
  const short = (v) => { if (v === undefined) return null; const t = JSON.stringify(typeof v === 'string' ? v.slice(0, 300) : v && typeof v === 'object' ? { f: String(v.f).slice(0, 600) } : v); return t }
  let count = 0
  function put(row) {
    db.insert('sheet_changes', { sheet_id: '', sheet_name: '', spot: '', before: null, after: null, count: 1, at: Date.now(), ...row })
    if (++count % 200 === 0) db.run('DELETE FROM sheet_changes WHERE project_id = ?1 AND id <= (SELECT id FROM sheet_changes WHERE project_id = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)', row.project_id, KEPT)
  }
  return {
    /** Writes down what each person changes, while the document is open. */
    follow(room) {
      const sheets = room.doc.getMap('sheets')
      sheets.observeDeep((events, tr) => {
        const user = tr.origin?.user?.id ?? (typeof tr.origin === 'string' ? tr.origin : null)
        if (!user) return
        try {
          for (const e of events) {
            const [sheet, part] = e.path, keys = [...e.changes.keys], base = { project_id: room.id, user_id: user }
            if (sheet === undefined) { for (const [id, c] of keys) { const m = sheets.get(id); if (c.action !== 'update') put({ ...base, kind: c.action === 'add' ? 'sheet-added' : 'sheet-deleted', sheet_id: id, sheet_name: String(m?.get?.('name') ?? c.oldValue?._map?.get('name')?.content?.arr?.at(-1) ?? '') }) } continue }
            const m = sheets.get(sheet), on = { ...base, sheet_id: sheet, sheet_name: String(m?.get?.('name') ?? '') }
            if (part === undefined) { const n = e.changes.keys.get('name'); if (n && n.action === 'update') put({ ...on, kind: 'sheet-renamed', before: short(n.oldValue), after: short(e.target.get('name')) }); continue }
            if (part === 'cells') {
              const real = keys.filter(([k, c]) => short(c.action === 'add' ? undefined : c.oldValue) !== short(e.target.get(k)))
              if (real.length > SEPARATE) put({ ...on, kind: 'cells', spot: real[0][0], count: real.length })
              else for (const [k, c] of real) put({ ...on, kind: 'cell', spot: k, before: short(c.action === 'add' ? undefined : c.oldValue), after: short(e.target.get(k)) })
            } else if (part === 'rowInfo' || part === 'colInfo') {
              const what = part === 'rowInfo' ? 'rows' : 'cols', more = keys.filter(([k, c]) => (k[0] === '+' && c.action === 'add') || (k[0] === '-' && c.action === 'delete')), less = keys.filter(([k, c]) => (k[0] === '-' && c.action === 'add') || (k[0] === '+' && c.action === 'delete'))
              if (more.length) put({ ...on, kind: `${what}-added`, count: more.length })
              if (less.length) put({ ...on, kind: `${what}-deleted`, count: less.length })
            } else if (part === 'locks') { for (const [k, c] of keys) put({ ...on, kind: c.action === 'delete' ? 'lock-off' : 'lock', after: short(String(e.target.get(k)?.name ?? c.oldValue?.name ?? '')) }) }
          }
        } catch (e) { log(e) }
      })
    },
  }
}

export function sheetRoutes({ db, routes, access, people }) {
  /** Newest first, a hundred at a time. Only for those who may also see earlier versions. */
  routes.add('GET', '/projects/:id/changes', (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit'), before = Number(c.query?.get('before')) || Number.MAX_SAFE_INTEGER, cell = String(c.query?.get('cell') ?? ''), sheet = String(c.query?.get('sheet') ?? '')
    const rows = cell
      ? db.all('SELECT * FROM sheet_changes WHERE project_id = ? AND id < ? AND sheet_id = ? AND spot = ? ORDER BY id DESC LIMIT 100', p.id, before, sheet, cell)
      : db.all('SELECT * FROM sheet_changes WHERE project_id = ? AND id < ? ORDER BY id DESC LIMIT 100', p.id, before)
    return { more: rows.length === 100, items: rows.map((r) => ({ id: r.id, at: r.at, kind: r.kind, sheetId: r.sheet_id, sheetName: r.sheet_name, spot: r.spot, count: r.count, before: r.before === null ? null : JSON.parse(r.before), after: r.after === null ? null : JSON.parse(r.after), user: people.publicUser(r.user_id) })) }
  })
}
