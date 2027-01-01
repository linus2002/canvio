import { gunzipSync, gzipSync } from 'node:zlib'
import * as Y from 'yjs'
import { cleanPlay } from '../../shared/play.mjs'
import { cleanPrint } from '../../shared/print.mjs'
import { readPages, seed, writeMeta, writePages } from '../../shared/pages.mjs'
import { cleanSheets, seedSheets, writeSheets } from '../../shared/sheets.mjs'
import { locksFor } from './sheets.mjs'
import { LEVELS, atLeast } from './access.mjs'
import { REVIEWED } from './review.mjs'
import { Refused, denied, email, id, isId, missing, num, oneOf, readJson, text } from './http.mjs'
import { knownType, matches } from './filetypes.mjs'
import { isShared } from './live.mjs'
import { sha, uid } from './secrets.mjs'

const KINDS = ['design', 'animation', 'whiteboard', 'video', 'document', 'sheet', 'email']
const DAY = 86_400_000
const AUTO_EVERY = 10 * 60_000, AUTO_KEPT = 60
const BIG = 40 * 1024 * 1024

export function projects({ db, routes, access, events, live, files, sign, mail, limit, people, sweepFiles, options, room, finishUpload }) {
  const zip = (v) => gzipSync(JSON.stringify(v)), unzip = (b) => JSON.parse(gunzipSync(b))
  const row = (pid) => db.get('SELECT * FROM projects WHERE id = ?', pid)

  /* What the browser gets to see of a project */

  const card = (p) => ({
    id: p.id, title: p.title, kind: p.kind, categoryId: p.category_id, width: p.width, height: p.height, pageCount: p.page_count, createdAt: p.created_at, updatedAt: p.updated_at, trashedAt: p.trashed_at,
    teamId: p.team_id, teamAccess: p.team_access, folderId: p.folder_id, isTemplate: !!p.is_template, thumbnail: p.thumbnail, rev: p.rev, level: p.level, expires: p.expires ?? null,
    ...(REVIEWED.includes(p.kind) ? { review: db.get('SELECT state FROM project_reviews WHERE project_id = ?', p.id)?.state ?? 'none' } : {}),
    owner: people.publicUser(p.owner_id), media: db.all('SELECT asset_id AS id FROM project_assets WHERE project_id = ?', p.id).map((a) => a.id),
    here: live.presence(p.id).map(({ userId, name, picture, color }) => ({ userId, name, picture, color })),
  })
  /** Tells everyone who can see a project that its card changed. Those who no longer can are told to drop it. */
  function spread(pid, also = []) {
    const p = row(pid)
    const now = p ? access.peopleOf(p) : []
    for (const { id: who, level } of now) live.toUser(who, { type: 'project', project: card({ ...p, ...access.levelFor(p, who), level }) })
    const have = new Set(now.map((x) => x.id))
    for (const who of new Set(also)) if (!have.has(who)) live.toUser(who, { type: 'project-gone', id: pid })
  }
  const everyoneIn = (p) => access.peopleOf(p).map((x) => x.id)
  /** Runs a change to who can open a project, then makes open windows and lists agree with it. */
  function changeAccess(pid, fn) {
    const before = everyoneIn(row(pid)), out = fn()
    live.accessChanged(pid)
    spread(pid, before)
    return out
  }

  /* Versions */

  const contentNow = (p) => {
    if (isShared(p.kind)) return live.contentOf(p.id)
    const saved = db.get('SELECT state FROM project_docs WHERE project_id = ?', p.id)
    return { title: p.title, width: p.width, height: p.height, pages: [], ...(saved ? unzip(saved.state) : {}) }
  }
  function keepVersion(p, kind, { by = null, authors = [], name = '', description = '' } = {}) {
    const c = contentNow(p), hash = sha(JSON.stringify(c))
    const last = db.get('SELECT hash FROM versions WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', p.id)
    // Nothing changed since the last one, so there is nothing to keep.
    if (last?.hash === hash && kind === 'auto') return null
    const v = { id: uid(), project_id: p.id, kind, name, description, author_id: by, authors: JSON.stringify([...new Set(authors.filter(Boolean))]), hash, content: zip(c), page_count: Math.max(1, c.sheet?.sheets.length ?? c.pages.length), created_at: Date.now() }
    db.insert('versions', v)
    db.run("DELETE FROM versions WHERE project_id = ?1 AND kind = 'auto' AND id NOT IN (SELECT id FROM versions WHERE project_id = ?1 AND kind = 'auto' ORDER BY created_at DESC LIMIT ?2)", p.id, options.autoVersions ?? AUTO_KEPT)
    live.toProject(p.id, { type: 'versions' })
    return v
  }
  const versionCard = (v) => ({ id: v.id, kind: v.kind, name: v.name, description: v.description, pageCount: v.page_count, createdAt: v.created_at, author: v.author_id ? people.publicUser(v.author_id) : null, authors: JSON.parse(v.authors).map(people.publicUser).filter(Boolean) })

  /** The live server calls these: after edits settle, and when the last person leaves. */
  const hooks = {
    edited(pid, by, authors) {
      const p = row(pid)
      if (!p) return
      if (by) events.record('edited', { actor: by, team: p.team_id, project: pid })
      const last = db.get('SELECT MAX(created_at) AS at FROM versions WHERE project_id = ?', pid).at ?? 0
      if (Date.now() - last > (options.autoEvery ?? AUTO_EVERY)) { keepVersion(p, 'auto', { authors: [...authors] }); authors.clear() }
      // Designs are edited live, so every change that is kept counts as one.
      if (p.kind === 'design' && lapse(pid)) live.toProject(pid, { type: 'review' })
      spread(pid)
    },
    idle(pid, authors) { const p = row(pid); if (p) keepVersion(p, 'auto', { authors: [...authors] }) },
  }

  const lapse = (pid) => db.run("UPDATE project_reviews SET state = 'outdated' WHERE project_id = ? AND state = 'approved'", pid).changes > 0
  /** An approval is for the email as it was. Once its content is different, the approval no longer counts. */
  function outdate(p, before, after) {
    if (p.kind !== 'email' || JSON.stringify(before) === JSON.stringify(after)) return false
    return lapse(p.id)
  }

  /* Projects */

  const size = (b) => ({ width: num(b.width, 'Width', 1, 50_000), height: num(b.height, 'Height', 1, 50_000) })
  const pagesFrom = (list) => {
    if (!Array.isArray(list) || list.length > 1000) throw new Refused(400, 'The pages could not be read.')
    const seen = new Set()
    const fresh = (v) => { let k = isId(v) && !seen.has(v) ? v : uid(); seen.add(k); return k }
    return list.map((p) => {
      if (!p || typeof p !== 'object' || !Array.isArray(p.objects)) throw new Refused(400, 'The pages could not be read.')
      return { ...p, id: fresh(p.id), objects: p.objects.filter((o) => o && typeof o === 'object' && typeof o.type === 'string').map((o) => ({ ...o, id: fresh(o.id) })) }
    })
  }

  routes.add('GET', '/projects', (c) => access.projectsOf(c.user.id).map(card))
  routes.add('GET', '/projects/:id', { guest: true }, (c) => card(access.project(c.params.id, c.user?.id, 'view', c.link)))

  routes.add('POST', '/projects', async (c) => {
    limit.take(`create:${c.user.id}`, 120, 3600)
    const b = await readJson(c.req, BIG), pid = id(b.id, 'Project'), kind = oneOf(b.kind, KINDS, 'Kind')
    const teamId = b.teamId ? access.team(id(b.teamId), c.user.id, 'create').id : null
    if (row(pid)) throw new Refused(409, 'This project is already online.', 'exists')
    const now = Date.now(), { width, height } = size(b), title = text(b.title, 'Name', { min: 1, max: 200 })
    const p = { id: pid, owner_id: c.user.id, team_id: teamId, title, kind, category_id: text(b.categoryId, 'Category', { min: 1, max: 40 }), width, height, folder_id: folderIn(b.folderId, teamId), is_template: b.isTemplate ? 1 : 0, page_count: 1, created_at: Number.isFinite(b.createdAt) && b.createdAt > 0 && b.createdAt < now ? b.createdAt : now, updated_at: now }
    let state
    if (kind === 'sheet') {
      let sheets
      try { sheets = cleanSheets(b.content?.sheet?.sheets) } catch (e) { throw new Refused(400, e.message) }
      const doc = seedSheets({ title, width, height, sheets })
      state = Y.encodeStateAsUpdate(doc); p.page_count = sheets.length
      doc.destroy()
    } else if (isShared(kind)) {
      const pages = pagesFrom(b.content?.pages)
      if (!pages.length) throw new Refused(400, 'A project needs at least one page.')
      const doc = seed({ title, width, height, pages, print: cleanPrint(b.content?.print), play: cleanPlay(b.content?.play) })
      state = Y.encodeStateAsUpdate(doc); p.page_count = pages.length
      doc.destroy()
    } else {
      const part = b.content?.[kind]
      if (!part || typeof part !== 'object') throw new Refused(400, 'The project could not be read.')
      state = zip({ [kind]: part }); p.page_count = Math.max(1, Math.min(5000, Math.floor(b.pageCount) || 1))
    }
    db.tx(() => {
      db.insert('projects', p)
      db.insert('project_docs', { project_id: pid, state })
      // Comments written before the project went online keep the names they were signed with.
      for (const t of Array.isArray(b.comments) ? b.comments.slice(0, 2000) : []) bringComment(pid, c.user.id, t)
    })
    keepVersion(row(pid), 'auto', { by: c.user.id, authors: [c.user.id] })
    events.record('created', { actor: c.user.id, team: teamId, project: pid, data: { title } })
    spread(pid)
    return card({ ...row(pid), level: 'manage' })
  })
  function bringComment(pid, userId, t) {
    if (!t || typeof t.text !== 'string') return
    const when = (v) => (Number.isFinite(v) && v > 0 && v <= Date.now() ? v : Date.now()), root = uid()
    const add = (x, parent, extra = {}) => { const s = String(x.text).slice(0, 4000).trim(); if (s) db.insert('comments', { id: parent ? uid() : root, project_id: pid, parent_id: parent, author_id: x.author === 'You' ? userId : null, author_name: x.author === 'You' ? null : String(x.author ?? 'Someone').slice(0, 80), text: s, created_at: when(x.createdAt), ...extra }); return !!s }
    if (add(t, null, { page_id: isId(t.pageId) ? t.pageId : '', object_id: isId(t.objectId) ? t.objectId : null, resolved_at: t.resolved ? Date.now() : null })) for (const r of Array.isArray(t.replies) ? t.replies.slice(0, 500) : []) if (r && typeof r.text === 'string') add(r, root)
  }
  function folderIn(v, teamId) {
    if (!v || !teamId) return null
    if (!db.get("SELECT 1 FROM team_items WHERE id = ? AND team_id = ? AND type = 'folder'", String(v), teamId)) throw missing('This folder')
    return v
  }

  routes.add('PATCH', '/projects/:id', async (c) => {
    const b = await c.json(), pid = c.params.id
    const p = access.project(pid, c.user.id, 'edit')
    const next = {}
    if ('title' in b) next.title = text(b.title, 'Name', { min: 1, max: 200 })
    if ('folderId' in b) next.folder_id = folderIn(b.folderId, p.team_id)
    const lead = ['teamId', 'teamAccess', 'isTemplate', 'trashed'].filter((k) => k in b)
    if (lead.length && !atLeast(p.level, 'manage')) throw denied('Only people who manage this project can do this.')
    if ('isTemplate' in b) next.is_template = b.isTemplate ? 1 : 0
    if ('teamAccess' in b) next.team_access = oneOf(b.teamAccess, ['role', 'none'], 'Access')
    if ('trashed' in b) next.trashed_at = b.trashed ? Date.now() : null
    if ('teamId' in b && (b.teamId ?? null) !== p.team_id) {
      if (b.teamId) access.team(id(b.teamId), c.user.id, 'create')
      // Taking a project out of a team is for the person who made it or runs the team.
      Object.assign(next, { team_id: b.teamId ?? null, folder_id: null, ...(b.teamId ? {} : { owner_id: c.user.id }) })
    }
    changeAccess(pid, () => {
      db.update('projects', pid, next)
      if (next.title && isShared(p.kind)) live.withDoc(pid, c.user.id, (doc, by) => writeMeta(doc, { title: next.title }, by))
    })
    const note = (type, data = {}) => events.record(type, { actor: c.user.id, team: next.team_id ?? p.team_id, project: pid, data: { title: next.title ?? p.title, ...data } })
    if ('trashed' in b && !!p.trashed_at !== !!b.trashed) note(b.trashed ? 'trashed' : 'restored')
    if (next.title && next.title !== p.title) note('renamed', { from: p.title })
    if ('teamId' in b && (b.teamId ?? null) !== p.team_id) { note('moved'); events.audit('project moved', { user: c.user.id, team: b.teamId ?? p.team_id, project: pid, ip: c.ip, detail: { from: p.team_id, to: b.teamId ?? null } }) }
    if ('teamAccess' in b && b.teamAccess !== p.team_access) { note('access', { teamAccess: b.teamAccess }); events.audit('team access changed', { user: c.user.id, team: p.team_id, project: pid, ip: c.ip, detail: { to: b.teamAccess } }) }
    const now = row(pid), l = access.levelFor(now, c.user.id)
    return card({ ...now, ...l })
  })

  routes.add('DELETE', '/projects/:id', (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage'), who = everyoneIn(p)
    live.closeProject(p.id)
    db.run('DELETE FROM projects WHERE id = ?', p.id)
    db.run('DELETE FROM assets WHERE team_id IS NULL AND id NOT IN (SELECT asset_id FROM kept_assets)')
    sweepFiles()
    for (const u of who) live.toUser(u, { type: 'project-gone', id: p.id })
    events.record('deleted', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title } })
    events.audit('project deleted', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { title: p.title } })
    return {}
  })
  /** Takes a project off your own list, when somebody else shared it. */
  routes.add('POST', '/projects/:id/leave', (c) => {
    const p = access.project(c.params.id, c.user.id, 'view')
    if (p.owner_id === c.user.id) throw new Refused(409, 'You own this project. Delete it instead.')
    changeAccess(p.id, () => {
      db.run('DELETE FROM project_members WHERE project_id = ? AND user_id = ?', p.id, c.user.id)
      db.run('DELETE FROM link_grants WHERE user_id = ? AND link_id IN (SELECT id FROM share_links WHERE project_id = ?)', c.user.id, p.id)
    })
    return {}
  })

  /* Content */

  routes.add('GET', '/projects/:id/content', { guest: true }, (c) => {
    const p = access.project(c.params.id, c.user?.id, 'view', c.link)
    return { rev: p.rev, content: contentNow(p) }
  })
  /** Documents and videos are saved whole. `rev` is the version the change was made to. */
  routes.add('PUT', '/projects/:id/content', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit')
    if (isShared(p.kind)) throw new Refused(409, 'This project is edited live.')
    const b = await readJson(c.req, BIG), part = b.content?.[p.kind]
    if (!part || typeof part !== 'object') throw new Refused(400, 'The project could not be read.')
    if (!live.hasTurn(p.id, c.user.id)) throw new Refused(423, 'Someone else is editing this now.', 'busy')
    const now = row(p.id)
    if (b.rev !== now.rev) throw new Refused(409, 'This project was changed somewhere else.', 'changed')
    const { width, height } = size(b)
    let lapsed = false
    db.tx(() => {
      if (p.kind === 'email') lapsed = outdate(p, contentNow(p).email, part)
      db.run('UPDATE project_docs SET state = ? WHERE project_id = ?', zip({ [p.kind]: part }), p.id)
      db.update('projects', p.id, { title: text(b.title, 'Name', { min: 1, max: 200 }), width, height, page_count: Math.max(1, Math.min(5000, Math.floor(b.pageCount) || 1)), rev: now.rev + 1, updated_at: Date.now() })
    })
    const by = new Set([c.user.id])
    hooks.edited(p.id, c.user.id, by)
    live.toProject(p.id, { type: 'content', rev: now.rev + 1, by: c.user.id })
    // Everyone who has it in a list learns that the approval no longer counts.
    if (lapsed) { spread(p.id); live.toProject(p.id, { type: 'review' }) }
    return { rev: now.rev + 1 }
  })
  routes.add('PUT', '/projects/:id/thumbnail', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit')
    if (c.req.headers['content-type'] !== 'image/webp') throw new Refused(415, 'Only WebP pictures are accepted here.')
    const { hash } = await files.put(c.req, 2 * 1024 * 1024)
    if (!matches('image/webp', await files.head(hash))) { sweepFiles(); throw new Refused(415, 'This is not a WebP picture.', 'type') }
    if (hash !== p.thumbnail) { db.update('projects', p.id, { thumbnail: hash }); sweepFiles(); spread(p.id) }
    return { thumbnail: hash }
  })
  routes.add('GET', '/projects/:id/thumbnail', { guest: true }, (c) => {
    const p = access.project(c.params.id, c.user?.id, 'view', c.link)
    if (!p.thumbnail || !files.has(p.thumbnail)) throw missing('This picture')
    return c.file(p.thumbnail, 'image/webp', 'private, max-age=60')
  })

  /* Who can open it */

  const linkCard = (l) => ({ id: l.id, level: l.level, token: sign.make('share', l.id), createdAt: l.created_at, expiresAt: l.expires_at, by: l.created_by ? people.publicUser(l.created_by) : null, uses: db.get('SELECT COUNT(*) AS n FROM link_grants WHERE link_id = ?', l.id).n })
  routes.add('GET', '/projects/:id/sharing', (c) => {
    const p = access.project(c.params.id, c.user.id, 'view'), manage = atLeast(p.level, 'manage')
    const direct = new Map(db.all('SELECT user_id, level FROM project_members WHERE project_id = ?', p.id).map((m) => [m.user_id, m.level]))
    const list = access.peopleOf(p)
    // People whose access was switched off for this project are still listed, so it can be given back.
    for (const [userId, level] of direct) if (level === 'none' && access.roleIn(p.team_id, userId)) list.push({ id: userId, level: 'none' })
    return {
      level: p.level, teamId: p.team_id, teamAccess: p.team_access, team: p.team_id ? db.get('SELECT id, name FROM teams WHERE id = ?', p.team_id) : null,
      people: list.map((x) => ({ ...people.publicUser(x.id), level: x.level, owner: x.id === p.owner_id, role: access.roleIn(p.team_id, x.id), direct: direct.get(x.id) ?? null, online: live.online(x.id) })),
      // Working links and open invitations are keys, so only people who manage the project see them.
      links: manage ? db.all('SELECT * FROM share_links WHERE project_id = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at', p.id, Date.now()).map(linkCard) : [],
      invitations: manage ? db.all("SELECT * FROM invitations WHERE project_id = ? AND status = 'open' AND expires_at > ?", p.id, Date.now()).map((i) => ({ id: i.id, email: i.email, level: i.role, expiresAt: i.expires_at, token: sign.make('invite', i.id) })) : [],
    }
  })
  /** Someone with an account is added at once. For an address nobody has confirmed, an invitation link is made. */
  routes.add('POST', '/projects/:id/people', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage')
    limit.take(`invite:${c.user.id}`, 60, 3600)
    const b = await c.json(), level = oneOf(b.level, LEVELS, 'Access'), to = text(b.to, 'Person', { min: 3, max: 254 }).toLowerCase()
    const u = to.includes('@') && !to.startsWith('@') ? db.get('SELECT * FROM users WHERE email = ? AND email_ok = 1', email(to)) : db.get('SELECT * FROM users WHERE username = ?', to.replace(/^@/, ''))
    if (!u && !(to.includes('@') && !to.startsWith('@'))) throw new Refused(404, 'Nobody has this username. Check the spelling, or use an email address.')
    if (u) { setPerson(c, p, u.id, level); return { added: people.publicUser(u.id) } }
    db.run("UPDATE invitations SET status = 'revoked' WHERE project_id = ? AND email = ? AND status = 'open'", p.id, to)
    const inv = { id: uid(), project_id: p.id, email: to, role: level, invited_by: c.user.id, created_at: Date.now(), expires_at: Date.now() + 14 * DAY }
    db.insert('invitations', inv)
    const token = sign.make('invite', inv.id)
    const sent = mail.on && (await mail.send({ to, subject: `${c.user.name} shared "${p.title}" with you`, text: `Open the project in CANVIO:\n${mail.origin}/invite/${token}` }))
    events.record('invited', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, level } })
    events.audit('project invitation', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { email: to, level } })
    return { invitation: { id: inv.id, email: to, level, expiresAt: inv.expires_at, token }, sent }
  })
  function setPerson(c, p, userId, level) {
    if (userId === p.owner_id) throw new Refused(409, 'This person owns the project.')
    const role = access.roleIn(p.team_id, userId)
    if (role === 'owner' || role === 'admin') throw new Refused(409, 'Owners and admins of the team can always manage its projects.')
    const was = access.levelFor(p, userId).level
    changeAccess(p.id, () => db.run('INSERT INTO project_members (project_id, user_id, level, added_by, added_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (project_id, user_id) DO UPDATE SET level = ?3', p.id, userId, level, c.user.id, Date.now()))
    const who = people.publicUser(userId)
    events.audit('access changed', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { person: userId, from: was, to: level } })
    if (level === 'none') { events.record('access', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, person: who.name, level } }); events.notify([userId], 'access-removed', { actor: c.user.id, data: { title: p.title } }); return }
    events.record(was === 'none' ? 'shared' : 'access', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, person: who.name, level } })
    if (was !== level) events.notify([userId], was === 'none' ? 'project-shared' : 'access', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, level } })
  }
  routes.add('PUT', '/projects/:id/people/:user', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage'), b = await c.json()
    if (!people.publicUser(c.params.user)) throw missing('This person')
    // `none` only means something for people who would otherwise get in through the team.
    const inTeam = access.roleIn(p.team_id, c.params.user)
    setPerson(c, p, c.params.user, oneOf(b.level, inTeam ? [...LEVELS, 'none'] : LEVELS, 'Access'))
    return {}
  })
  routes.add('DELETE', '/projects/:id/people/:user', (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage'), who = c.params.user
    if (who === p.owner_id) throw new Refused(409, 'This person owns the project.')
    changeAccess(p.id, () => {
      db.run('DELETE FROM project_members WHERE project_id = ? AND user_id = ?', p.id, who)
      // Otherwise a link they opened earlier would let them straight back in.
      db.run('DELETE FROM link_grants WHERE user_id = ? AND link_id IN (SELECT id FROM share_links WHERE project_id = ?)', who, p.id)
    })
    const left = access.levelFor(row(p.id), who).level
    events.record('access', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, person: people.publicUser(who)?.name, level: left } })
    events.audit('access removed', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { person: who } })
    if (left === 'none') events.notify([who], 'access-removed', { actor: c.user.id, data: { title: p.title } })
    return {}
  })

  const until = (v) => { if (v === undefined || v === null) return null; const n = num(v, 'Date', 0, 1e14); if (n <= Date.now()) throw new Refused(400, 'Choose a time that is still to come.'); return Math.floor(n) }
  routes.add('POST', '/projects/:id/links', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage'), b = await c.json()
    if (db.get('SELECT COUNT(*) AS n FROM share_links WHERE project_id = ? AND revoked_at IS NULL', p.id).n >= 50) throw new Refused(409, 'This project already has 50 links. Turn some off first.')
    const l = { id: uid(), project_id: p.id, level: oneOf(b.level, LEVELS, 'Access'), created_by: c.user.id, created_at: Date.now(), expires_at: until(b.expiresAt) }
    db.insert('share_links', l)
    events.record('link', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, level: l.level } })
    events.audit('link created', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { link: l.id, level: l.level, expires: l.expires_at } })
    return linkCard(l)
  })
  const linkOf = (p, lid) => { const l = db.get('SELECT * FROM share_links WHERE id = ? AND project_id = ? AND revoked_at IS NULL', lid, p.id); if (!l) throw missing('This link'); return l }
  routes.add('PATCH', '/projects/:id/links/:link', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage'), l = linkOf(p, c.params.link), b = await c.json()
    changeAccess(p.id, () => db.update('share_links', l.id, { ...('level' in b ? { level: oneOf(b.level, LEVELS, 'Access') } : {}), ...('expiresAt' in b ? { expires_at: until(b.expiresAt) } : {}) }))
    events.audit('link changed', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { link: l.id, ...b } })
    return linkCard(db.get('SELECT * FROM share_links WHERE id = ?', l.id))
  })
  routes.add('DELETE', '/projects/:id/links/:link', (c) => {
    const p = access.project(c.params.id, c.user.id, 'manage'), l = linkOf(p, c.params.link)
    changeAccess(p.id, () => db.update('share_links', l.id, { revoked_at: Date.now() }))
    events.audit('link turned off', { user: c.user.id, team: p.team_id, project: p.id, ip: c.ip, detail: { link: l.id } })
    return {}
  })
  /** What a link leads to. Opening it while signed in also puts the project on that person's list. */
  routes.add('GET', '/links/:token', { guest: true }, (c) => {
    limit.take(`link:${c.ip}`, 240, 60)
    const l = access.openLink(c.params.token)
    if (!l) throw new Refused(404, 'This link does not work. It may have been turned off, or its time is up.', 'missing')
    if (c.user) {
      const p = row(l.project_id), blocked = db.get("SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ? AND level = 'none'", p.id, c.user.id)
      if (!blocked && access.levelFor(p, c.user.id).level !== 'manage' && !db.get('SELECT 1 FROM link_grants WHERE link_id = ? AND user_id = ?', l.id, c.user.id)) {
        db.insert('link_grants', { link_id: l.id, user_id: c.user.id, at: Date.now() })
        events.record('opened-link', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title } })
        spread(p.id)
      }
    }
    return { project: card(access.project(l.project_id, c.user?.id, 'view', c.params.token)), level: l.level }
  })

  /* Files used in projects */

  const assetCard = (a) => ({ ...JSON.parse(a.info), id: a.id, name: a.name, mime: a.mime, size: a.size, hash: a.hash, hasThumb: !!a.thumb, ownerId: a.owner_id, teamId: a.team_id, editableBy: a.editable_by, createdAt: a.created_at, updatedAt: a.updated_at })
  routes.add('GET', '/projects/:id/assets', { guest: true }, (c) => {
    const p = access.project(c.params.id, c.user?.id, 'view', c.link)
    return db.all('SELECT a.* FROM assets a JOIN project_assets x ON x.asset_id = a.id WHERE x.project_id = ?', p.id).map(assetCard)
  })
  /** Links files that are already online and answers which ones still have to be sent. */
  routes.add('POST', '/projects/:id/assets', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit'), b = await c.json()
    if (!Array.isArray(b.ids) || b.ids.length > 2000) throw new Refused(400, 'The files could not be read.')
    const need = []
    let linked = 0
    for (const a of b.ids.map((x) => id(x, 'File'))) {
      if (!access.asset(a, c.user.id)) need.push(a)
      else linked += db.run('INSERT OR IGNORE INTO project_assets (project_id, asset_id) VALUES (?, ?)', p.id, a).changes
    }
    if (linked) live.toProject(p.id, { type: 'assets' })
    return { need }
  })
  routes.add('PUT', '/projects/:id/assets/:asset', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit')
    const a = await receive(c, id(c.params.asset, 'File'), null)
    db.run('INSERT OR IGNORE INTO project_assets (project_id, asset_id) VALUES (?, ?)', p.id, a.id)
    live.toProject(p.id, { type: 'assets' })
    return assetCard(a)
  })
  /** Takes in the bytes of a file, with its description in a header. */
  async function receive(c, aid, teamId) {
    let info
    try { info = JSON.parse(decodeURIComponent(String(c.req.headers['x-asset'] ?? ''))) } catch { throw new Refused(400, 'The description of the file could not be read.') }
    if (!info || typeof info !== 'object') throw new Refused(400, 'The description of the file could not be read.')
    const mime = text(info.mime, 'File type', { min: 3, max: 100 }).toLowerCase()
    if (!knownType(mime)) throw new Refused(415, 'This kind of file cannot be shared online.', 'type')
    const full = () => new Refused(413, `The online storage is full. It holds ${Math.round(options.quota / 1024 ** 3)} GB.`, 'full')
    const left = room(c.user.id, teamId), most = Math.min(options.largestFile, left)
    if (left <= 0 || Number(c.req.headers['content-length'] ?? 0) > left) throw full()
    const { hash, size: bytes } = c.req.headers['x-upload'] ? await finishUpload(c.req.headers['x-upload'], c.user.id, most) : await files.put(c.req, most).catch((e) => { throw e.code === 'too-large' && left < options.largestFile ? full() : e })
    // Counted by what arrived, not by what was announced, and looked at rather than believed.
    const refuse = (e) => { sweepFiles(); throw e }
    if (bytes > room(c.user.id, teamId)) refuse(full())
    if (!matches(mime, await files.head(hash))) refuse(new Refused(415, 'The contents of this file do not match its type.', 'type'))
    const sum = c.req.headers['x-sha256']
    if (sum && sum !== hash) refuse(new Refused(422, 'This file was damaged on the way. Send it again.', 'damaged'))
    const has = db.get('SELECT * FROM assets WHERE id = ?', aid)
    if (has) {
      // Whoever sends the very same bytes clearly has the file already.
      if (has.hash === hash) return has
      sweepFiles()
      throw new Refused(409, 'A different file is already stored under this name.', 'exists')
    }
    const keep = ['type', 'width', 'height', 'duration', 'pages', 'alpha', 'role', 'family', 'font', 'tags', 'description', 'folderId', 'origin'], now = Date.now()
    const a = { id: aid, owner_id: c.user.id, team_id: teamId, name: text(info.name, 'File name', { min: 1, max: 200 }), mime, size: bytes, hash, thumb: null, info: JSON.stringify(Object.fromEntries(keep.filter((k) => info[k] !== undefined && info[k] !== null).map((k) => [k, info[k]]))), created_at: now, updated_at: now }
    if (a.info.length > 20_000) throw new Refused(400, 'The description of the file is too long.')
    db.insert('assets', a)
    return db.get('SELECT * FROM assets WHERE id = ?', aid)
  }
  routes.add('PUT', '/assets/:asset/thumbnail', async (c) => {
    const a = access.asset(c.params.asset, c.user.id)
    if (!a) throw missing('This file')
    if (a.owner_id !== c.user.id) throw denied()
    if (!/^image\/(webp|png|jpeg)$/.test(c.req.headers['content-type'] ?? '')) throw new Refused(415, 'Only pictures are accepted here.')
    const { hash } = await files.put(c.req, 2 * 1024 * 1024)
    if (!matches(c.req.headers['content-type'], await files.head(hash))) { sweepFiles(); throw new Refused(415, 'This is not a picture.', 'type') }
    db.update('assets', a.id, { thumb: hash })
    return {}
  })
  routes.add('GET', '/assets/:asset', { guest: true }, (c) => {
    const a = access.asset(c.params.asset, c.user?.id, c.link, c.query.get('project') ?? undefined)
    const hash = a && (c.query.get('part') === 'thumb' ? a.thumb : a.hash)
    if (!hash || !files.has(hash)) throw missing('This file')
    return c.file(hash, a.mime, 'private, max-age=3600')
  })

  /* Versions */

  routes.add('GET', '/projects/:id/versions', (c) => { const p = access.project(c.params.id, c.user.id, 'edit'); return db.all('SELECT id, kind, name, description, author_id, authors, page_count, created_at FROM versions WHERE project_id = ? ORDER BY created_at DESC, rowid DESC', p.id).map(versionCard) })
  const versionOf = (p, v) => { const x = db.get('SELECT * FROM versions WHERE id = ? AND project_id = ?', v, p.id); if (!x) throw missing('This version'); return x }
  routes.add('GET', '/projects/:id/versions/:version', (c) => { const p = access.project(c.params.id, c.user.id, 'edit'), v = versionOf(p, c.params.version); return { ...versionCard(v), content: unzip(v.content) } })
  routes.add('POST', '/projects/:id/versions', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit'), b = await c.json()
    limit.take(`version:${c.user.id}`, 60, 3600)
    if (db.get("SELECT COUNT(*) AS n FROM versions WHERE project_id = ? AND kind != 'auto'", p.id).n >= 200) throw new Refused(409, 'This project already keeps 200 versions. Work from a copy to keep more.')
    const v = keepVersion(p, 'manual', { by: c.user.id, authors: [c.user.id, ...live.takeAuthors(p.id)], name: text(b.name, 'Name', { min: 1, max: 100 }), description: text(b.description ?? '', 'Description', { max: 500, multiline: true }) })
    events.record('version', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, name: v.name } })
    return versionCard(v)
  })
  routes.add('PATCH', '/projects/:id/versions/:version', async (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit'), v = versionOf(p, c.params.version), b = await c.json()
    // A version that gets a name is kept for good, like one made by hand.
    db.update('versions', v.id, { name: text(b.name, 'Name', { min: 1, max: 100 }), description: text(b.description ?? v.description, 'Description', { max: 500, multiline: true }), ...(v.kind === 'auto' ? { kind: 'manual', author_id: c.user.id } : {}) })
    live.toProject(p.id, { type: 'versions' })
    return versionCard(versionOf(p, v.id))
  })
  /** The present state is kept as a version first, so going back can itself be undone. */
  routes.add('POST', '/projects/:id/versions/:version/restore', (c) => {
    const p = access.project(c.params.id, c.user.id, 'edit'), v = versionOf(p, c.params.version), old = unzip(v.content)
    if (!isShared(p.kind) && !live.hasTurn(p.id, c.user.id)) throw new Refused(423, 'Someone else is editing this now.', 'busy')
    // Going back would change protected cells too.
    if (p.kind === 'sheet' && live.withDoc(p.id, c.user.id, (doc) => locksFor(doc, c.user.id, p.level).size)) throw denied('This spreadsheet has cells you cannot change. Ask its owner to go back to this version.')
    const from = v.name || new Date(v.created_at).toISOString()
    keepVersion(p, 'restore', { by: c.user.id, authors: [c.user.id, ...live.takeAuthors(p.id)], name: 'Before going back' })
    if (isShared(p.kind)) {
      live.withDoc(p.id, c.user.id, (doc, by) => {
        writeMeta(doc, { title: old.title, width: old.width, height: old.height, print: old.print ?? null, play: old.play ?? null }, by)
        if (p.kind === 'sheet') { writeSheets(doc, cleanSheets(old.sheet?.sheets), by); return }
        const now = readPages(doc)
        // Matching pages and elements are changed in place, so open editors keep their place.
        writePages(doc, now, old.pages, by)
      })
    } else {
      const { [p.kind]: part } = old
      db.tx(() => { if (p.kind === 'email') outdate(p, contentNow(p).email, part); db.run('UPDATE project_docs SET state = ? WHERE project_id = ?', zip({ [p.kind]: part }), p.id); db.run('UPDATE projects SET title = ?, width = ?, height = ?, page_count = ?, rev = rev + 1, updated_at = ? WHERE id = ?', old.title, old.width, old.height, v.page_count, Date.now(), p.id) })
      live.toProject(p.id, { type: 'content', rev: row(p.id).rev, by: null })
      spread(p.id)
    }
    events.record('went-back', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, version: v.name, at: v.created_at } })
    events.notify(live.presence(p.id).map((x) => x.userId), 'went-back', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title, from } })
    return {}
  })
  return { card, spread, everyoneIn, changeAccess, setPerson, receive, assetCard, hooks, row }
}
