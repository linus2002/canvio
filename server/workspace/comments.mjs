import { atLeast } from './access.mjs'
import { denied, isId, missing, text } from './http.mjs'
import { uid } from './secrets.mjs'

export function comments({ db, routes, access, events, live, limit, people }) {
  const said = (r) => ({
    id: r.id, text: r.deleted ? '' : r.text, deleted: !!r.deleted, createdAt: r.created_at, editedAt: r.edited_at, author: r.author_id ? people.publicUser(r.author_id) ?? { id: r.author_id, name: 'Someone who left', username: '', picture: null } : { id: null, name: r.author_name ?? 'Someone', username: '', picture: null },
  })
  const thread = (r) => ({ ...said(r), pageId: r.page_id, objectId: r.object_id, x: r.x, y: r.y, resolved: !!r.resolved_at, resolvedAt: r.resolved_at, resolvedBy: r.resolved_by ? people.publicUser(r.resolved_by) : null, replies: db.all('SELECT * FROM comments WHERE parent_id = ? ORDER BY created_at, rowid', r.id).map(said) })
  const find = (p, cid) => { const r = db.get('SELECT * FROM comments WHERE id = ? AND project_id = ?', cid, p.id); if (!r || r.deleted) throw missing('This comment'); return r }
  const say = (pid) => live.toProject(pid, { type: 'comments' })

  /** People named with @ who can open the project. Naming anyone else does nothing, and shares nothing. */
  function mentioned(p, body) {
    const names = new Set([...body.matchAll(/(?:^|[^\w@])@([a-z0-9_]{3,30})/gi)].map((m) => m[1].toLowerCase()))
    if (!names.size) return []
    return access.peopleOf(p).map((x) => people.publicUser(x.id)).filter((u) => u && names.has(u.username.toLowerCase())).map((u) => u.id)
  }
  const short = (s) => (s.length > 140 ? `${s.slice(0, 139)}…` : s)

  routes.add('GET', '/projects/:id/comments', { guest: true }, (c) => { const p = access.project(c.params.id, c.user?.id, 'view', c.link); return db.all('SELECT * FROM comments WHERE project_id = ? AND parent_id IS NULL ORDER BY created_at DESC, rowid DESC', p.id).map(thread) })
  /** Names that can be mentioned. */
  routes.add('GET', '/projects/:id/people', (c) => { const p = access.project(c.params.id, c.user.id, 'comment'); return access.peopleOf(p).map((x) => people.publicUser(x.id)).filter(Boolean) })

  routes.add('POST', '/projects/:id/comments', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'comment')
    limit.take(`comment:${c.user.id}`, 40, 60)
    const b = await c.json(), body = text(b.text, 'Comment', { min: 1, max: 4000, multiline: true })
    const top = b.parentId ? find(p, String(b.parentId)) : null
    if (top?.parent_id) throw missing('This comment')
    const at = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const r = { id: uid(), project_id: p.id, parent_id: top?.id ?? null, author_id: c.user.id, text: body, page_id: !top && isId(b.pageId) ? b.pageId : '', object_id: !top && isId(b.objectId) ? b.objectId : null, x: top ? null : at(b.x), y: top ? null : at(b.y), created_at: Date.now() }
    db.insert('comments', r)
    // A reply to something settled opens it again.
    if (top?.resolved_at) db.update('comments', top.id, { resolved_at: null, resolved_by: null })
    say(p.id)
    const named = mentioned(p, body), data = { title: p.title, text: short(body), commentId: top?.id ?? r.id }
    const can = new Set(access.peopleOf(p).map((x) => x.id)), to = (ids, type) => events.notify(ids.filter((x) => x && can.has(x) && !named.includes(x)), type, { actor: c.user.id, team: p.team_id, project: p.id, data })
    events.notify(named, 'mention', { actor: c.user.id, team: p.team_id, project: p.id, data })
    if (top) to([top.author_id, ...db.all('SELECT DISTINCT author_id AS id FROM comments WHERE parent_id = ?', top.id).map((x) => x.id)], 'reply')
    else to([p.owner_id], 'comment')
    events.record(top ? 'replied' : 'commented', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, text: short(body) } })
    return thread(db.get('SELECT * FROM comments WHERE id = ?', top?.id ?? r.id))
  })
  routes.add('PATCH', '/projects/:id/comments/:comment', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'comment'), r = find(p, c.params.comment), b = await c.json(), next = {}
    if ('text' in b) {
      if (r.author_id !== c.user.id) throw denied('You can only change your own comments.')
      next.text = text(b.text, 'Comment', { min: 1, max: 4000, multiline: true }); next.edited_at = Date.now()
    }
    if ('resolved' in b && !r.parent_id) Object.assign(next, b.resolved ? { resolved_at: Date.now(), resolved_by: c.user.id } : { resolved_at: null, resolved_by: null })
    db.update('comments', r.id, next)
    say(p.id)
    if ('text' in b) { const before = mentioned(p, r.text); events.notify(mentioned(p, next.text).filter((x) => !before.includes(x)), 'mention', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, text: short(next.text), commentId: r.parent_id ?? r.id } }) }
    if ('resolved' in b && !!r.resolved_at !== !!b.resolved) events.record(b.resolved ? 'resolved' : 'reopened', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, text: short(r.text) } })
    return thread(db.get('SELECT * FROM comments WHERE id = ?', r.parent_id ?? r.id))
  })
  routes.add('DELETE', '/projects/:id/comments/:comment', (c) => {
    const p = access.project(c.params.id, c.user.id, 'comment'), r = find(p, c.params.comment), own = r.author_id === c.user.id
    if (!own && !atLeast(p.level, 'manage')) throw denied('You can only delete your own comments.')
    const others = !r.parent_id && db.get('SELECT 1 FROM comments WHERE parent_id = ? AND deleted = 0 AND author_id IS NOT ?', r.id, c.user.id)
    // What other people answered stays, under a note that the first comment is gone.
    if (own && others && !(atLeast(p.level, 'manage') && c.query.get('thread'))) db.update('comments', r.id, { deleted: 1, text: '' })
    else db.run('DELETE FROM comments WHERE id = ?', r.id)
    if (!own) events.audit('comment removed', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip })
    say(p.id)
    return {}
  })
}
