import { ROLES, atLeast, mayManageRole, teamCan } from './access.mjs'
import { Refused, denied, email, id, missing, oneOf, text } from './http.mjs'
import { uid } from './secrets.mjs'

const DAY = 86_400_000
/** Records a team shares: folders for projects and for files, brand kits and collections. */
const ITEMS = { folder: 'create', assetFolder: 'upload', kit: 'kits', collection: 'upload' }

export function teams({ db, routes, access, events, live, limit, mail, sign, people, projects, sweepFiles }) {
  const card = (t, role) => ({
    id: t.id, name: t.name, description: t.description, logo: t.logo, createdAt: t.created_at, role, can: teamCan(role), members: db.get('SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?', t.id).n,
    ...(role === 'owner' ? { billing: { name: '', email: '', address: '', taxId: '', ...JSON.parse(t.billing) } } : {}),
  })
  const mine = (userId) => db.all('SELECT t.*, m.role FROM teams t JOIN team_members m ON m.team_id = t.id WHERE m.user_id = ? ORDER BY t.name COLLATE NOCASE', userId).map((t) => card(t, t.role))
  const changed = (teamId, also = []) => { live.toTeam(teamId, { type: 'team', teamId }); for (const u of also) live.toUser(u, { type: 'team', teamId }) }
  const ownerOf = (teamId) => db.get("SELECT user_id AS id FROM team_members WHERE team_id = ? AND role = 'owner'", teamId).id
  /** After someone's place in a team changes, everything they had open is checked again. */
  function moved(teamId, userId) {
    live.accessChangedFor(userId)
    for (const p of db.all('SELECT id FROM projects WHERE team_id = ?', teamId)) projects.spread(p.id, [userId])
    changed(teamId, [userId])
  }

  routes.add('GET', '/teams', (c) => mine(c.user.id))
  routes.add('POST', '/teams', async (c) => {
    limit.take(`team:${c.user.id}`, 20, 86400)
    const b = await c.json(), t = { id: uid(), name: text(b.name, 'Team name', { min: 1, max: 80 }), description: text(b.description ?? '', 'Description', { max: 400, multiline: true }), created_at: Date.now() }
    db.tx(() => { db.insert('teams', t); db.insert('team_members', { team_id: t.id, user_id: c.user.id, role: 'owner', joined_at: t.created_at }) })
    events.record('team-created', { actor: c.user.id, team: t.id, data: { name: t.name } })
    changed(t.id)
    return mine(c.user.id).find((x) => x.id === t.id)
  })
  routes.add('PATCH', '/teams/:id', async (c) => {
    const b = await c.json(), t = access.team(c.params.id, c.user.id, 'billing' in b ? 'billing' : 'settings'), next = {}
    if ('name' in b) next.name = text(b.name, 'Team name', { min: 1, max: 80 })
    if ('description' in b) next.description = text(b.description, 'Description', { max: 400, multiline: true })
    if ('billing' in b) next.billing = JSON.stringify({ name: text(b.billing?.name ?? '', 'Name', { max: 120 }), email: b.billing?.email ? email(b.billing.email) : '', address: text(b.billing?.address ?? '', 'Address', { max: 400, multiline: true }), taxId: text(b.billing?.taxId ?? '', 'Tax number', { max: 60 }) })
    db.update('teams', t.id, next)
    if (next.name || 'description' in next) events.record('team-edited', { actor: c.user.id, team: t.id, data: { name: next.name ?? t.name } })
    events.audit('team settings changed', { user: c.user.id, team: t.id, ip: c.ip, detail: { fields: Object.keys(next) } })
    changed(t.id)
    return mine(c.user.id).find((x) => x.id === t.id)
  })
  routes.add('PUT', '/teams/:id/logo', async (c) => { const t = access.team(c.params.id, c.user.id, 'settings'); await people.picture(c, 'teams', t.id, 'logo'); changed(t.id); return mine(c.user.id).find((x) => x.id === t.id) })
  routes.add('DELETE', '/teams/:id/logo', (c) => { const t = access.team(c.params.id, c.user.id, 'settings'); db.update('teams', t.id, { logo: null }); sweepFiles(); changed(t.id); return mine(c.user.id).find((x) => x.id === t.id) })
  routes.add('POST', '/teams/:id/delete', async (c) => {
    const t = access.team(c.params.id, c.user.id, 'delete'), b = await c.json()
    if (b.name !== t.name) throw new Refused(400, 'Type the name of the team to confirm.')
    const who = db.all('SELECT user_id AS id FROM team_members WHERE team_id = ?', t.id).map((r) => r.id), list = db.all('SELECT id FROM projects WHERE team_id = ?', t.id)
    for (const p of list) live.closeProject(p.id)
    db.tx(() => { for (const p of list) db.run('DELETE FROM projects WHERE id = ?', p.id); db.run('DELETE FROM teams WHERE id = ?', t.id); db.run('DELETE FROM assets WHERE team_id IS NULL AND id NOT IN (SELECT asset_id FROM kept_assets)') })
    sweepFiles()
    for (const u of who) { live.toUser(u, { type: 'team-gone', teamId: t.id }); for (const p of list) live.toUser(u, { type: 'project-gone', id: p.id }) }
    events.notify(who, 'team-deleted', { actor: c.user.id, data: { name: t.name } })
    events.audit('team deleted', { user: c.user.id, team: t.id, ip: c.ip, detail: { name: t.name, projects: list.length } })
    return {}
  })

  /* Members */

  routes.add('GET', '/teams/:id/members', (c) => {
    const t = access.team(c.params.id, c.user.id, 'view'), lead = teamCan(t.role).includes('members')
    return db.all('SELECT u.id, u.name, u.username, u.picture, u.bio, u.email, m.role, m.joined_at FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = ? ORDER BY u.name COLLATE NOCASE', t.id)
      .map((m) => ({ id: m.id, name: m.name, username: m.username, picture: m.picture, bio: m.bio, role: m.role, joinedAt: m.joined_at, online: live.online(m.id), projects: db.get('SELECT COUNT(*) AS n FROM projects WHERE team_id = ? AND owner_id = ? AND trashed_at IS NULL', t.id, m.id).n, ...(lead || m.id === c.user.id ? { email: m.email } : {}), manageable: m.id !== c.user.id && mayManageRole(t.role, m.role) }))
  })
  const inviteCard = (i) => ({ id: i.id, email: i.email, person: i.user_id ? people.publicUser(i.user_id) : null, role: i.role, createdAt: i.created_at, expiresAt: i.expires_at, by: people.publicUser(i.invited_by), ...(i.user_id ? {} : { token: sign.make('invite', i.id) }) })
  routes.add('GET', '/teams/:id/invitations', (c) => { const t = access.team(c.params.id, c.user.id, 'members'); return db.all("SELECT * FROM invitations WHERE team_id = ? AND status = 'open' AND expires_at > ? ORDER BY created_at DESC", t.id, Date.now()).map(inviteCard) })
  const roleFor = (mine, v) => { const r = oneOf(v, ROLES.filter((x) => x !== 'owner'), 'Role'); if (r === 'admin' && mine !== 'owner') throw denied('Only the owner can make someone an admin.'); return r }
  routes.add('POST', '/teams/:id/invitations', async (c) => {
    const t = access.team(c.params.id, c.user.id, 'members'), b = await c.json(), role = roleFor(t.role, b.role)
    limit.take(`invite:${c.user.id}`, 60, 3600)
    const to = text(b.to, 'Person', { min: 3, max: 254 }).toLowerCase(), byMail = to.includes('@') && !to.startsWith('@')
    const u = byMail ? db.get('SELECT id FROM users WHERE email = ? AND email_ok = 1', email(to)) : db.get('SELECT id FROM users WHERE username = ?', to.replace(/^@/, ''))
    if (!u && !byMail) throw new Refused(404, 'Nobody has this username. Check the spelling, or use an email address.')
    if (u && access.roleIn(t.id, u.id)) throw new Refused(409, 'This person is already in the team.')
    // One open invitation per person: a second one replaces the first.
    db.run("UPDATE invitations SET status = 'revoked' WHERE team_id = ? AND status = 'open' AND (user_id = ? OR email = ?)", t.id, u?.id ?? '', byMail ? to : '')
    const i = { id: uid(), team_id: t.id, email: byMail && !u ? to : null, user_id: u?.id ?? null, role, invited_by: c.user.id, created_at: Date.now(), expires_at: Date.now() + 14 * DAY }
    db.insert('invitations', i)
    let sent = false
    if (u) events.notify([u.id], 'team-invite', { actor: c.user.id, team: t.id, data: { role, invitationId: i.id } })
    else if (mail.on) sent = await mail.send({ to, subject: `${c.user.name} invited you to ${t.name}`, text: `Join the team in CANVIO:\n${mail.origin}/invite/${sign.make('invite', i.id)}` })
    events.record('invited', { actor: c.user.id, team: t.id, data: { person: u ? people.publicUser(u.id).name : undefined, role } })
    events.audit('team invitation', { user: c.user.id, team: t.id, ip: c.ip, detail: { to, role } })
    changed(t.id)
    return { invitation: inviteCard({ email: null, user_id: null, ...i }), sent }
  })
  routes.add('DELETE', '/invitations/:id', (c) => {
    const i = db.get("SELECT * FROM invitations WHERE id = ? AND status = 'open'", c.params.id)
    if (!i) throw missing('This invitation')
    if (i.team_id) access.team(i.team_id, c.user.id, 'members'); else access.project(i.project_id, c.user.id, 'manage')
    db.run("UPDATE invitations SET status = 'revoked' WHERE id = ?", i.id)
    if (i.user_id) { db.run("DELETE FROM notifications WHERE user_id = ? AND type = 'team-invite' AND team_id = ?", i.user_id, i.team_id); live.toUser(i.user_id, { type: 'notifications' }) }
    events.audit('invitation withdrawn', { user: c.user.id, team: i.team_id, project: i.project_id, ip: c.ip })
    if (i.team_id) changed(i.team_id)
    return {}
  })

  /** An invitation opens with its secret link, or for the very account it was addressed to. */
  function invitation(key, userId) {
    const byLink = sign.read('invite', key), i = db.get('SELECT * FROM invitations WHERE id = ?', byLink ?? key)
    if (!i || (!byLink && (!i.user_id || i.user_id !== userId))) throw missing('This invitation')
    if (i.status !== 'open' || i.expires_at < Date.now()) throw new Refused(410, i.status === 'accepted' ? 'This invitation has already been used.' : 'This invitation no longer works. Ask for a new one.', 'used')
    return i
  }
  routes.add('GET', '/invitations/:key', { guest: true }, (c) => {
    limit.take(`link:${c.ip}`, 240, 60)
    const i = invitation(c.params.key, c.user?.id), t = i.team_id && db.get('SELECT id, name, logo, description FROM teams WHERE id = ?', i.team_id), p = i.project_id && db.get('SELECT title, kind FROM projects WHERE id = ?', i.project_id)
    return { role: i.role, by: people.publicUser(i.invited_by), team: t || null, project: p || null, expiresAt: i.expires_at, member: !!(t && c.user && access.roleIn(t.id, c.user.id)) }
  })
  routes.add('POST', '/invitations/:key/accept', (c) => {
    const i = invitation(c.params.key, c.user.id)
    if (i.team_id && access.roleIn(i.team_id, c.user.id)) throw new Refused(409, 'You are already in this team.')
    if (i.project_id && !projects.row(i.project_id)) throw missing('This project')
    db.run("UPDATE invitations SET status = 'accepted', user_id = ? WHERE id = ?", c.user.id, i.id)
    db.run("DELETE FROM notifications WHERE user_id = ? AND type = 'team-invite' AND team_id IS ?", c.user.id, i.team_id)
    events.audit('invitation accepted', { user: c.user.id, team: i.team_id, project: i.project_id, ip: c.ip, detail: { role: i.role } })
    if (i.project_id) {
      const p = projects.row(i.project_id), was = access.levelFor(p, c.user.id).level
      // An invitation gives access; it never takes any away from someone who had more.
      if (!atLeast(was, i.role)) projects.changeAccess(p.id, () => db.run('INSERT INTO project_members (project_id, user_id, level, added_by, added_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (project_id, user_id) DO UPDATE SET level = ?3', p.id, c.user.id, i.role, i.invited_by, Date.now()))
      events.record('joined', { actor: c.user.id, team: p.team_id, project: p.id, data: { title: p.title } })
      events.notify([i.invited_by], 'joined', { actor: c.user.id, project: p.id, data: { title: p.title } })
      return { project: { id: p.id, kind: p.kind } }
    }
    db.insert('team_members', { team_id: i.team_id, user_id: c.user.id, role: i.role, joined_at: Date.now() })
    events.record('joined', { actor: c.user.id, team: i.team_id, data: { role: i.role } })
    events.notify([i.invited_by, ownerOf(i.team_id)], 'joined', { actor: c.user.id, team: i.team_id, data: { role: i.role } })
    moved(i.team_id, c.user.id)
    live.toUser(c.user.id, { type: 'notifications' })
    return { team: mine(c.user.id).find((t) => t.id === i.team_id) }
  })
  routes.add('POST', '/invitations/:key/decline', (c) => {
    const i = invitation(c.params.key, c.user.id)
    db.run("UPDATE invitations SET status = 'declined' WHERE id = ?", i.id)
    db.run("DELETE FROM notifications WHERE user_id = ? AND type = 'team-invite' AND team_id IS ?", c.user.id, i.team_id)
    live.toUser(c.user.id, { type: 'notifications' })
    if (i.team_id) changed(i.team_id)
    return {}
  })

  routes.add('PATCH', '/teams/:id/members/:user', async (c) => {
    const t = access.team(c.params.id, c.user.id, 'members'), who = c.params.user, was = access.roleIn(t.id, who), role = roleFor(t.role, (await c.json()).role)
    if (!was) throw missing('This person')
    if (who === c.user.id) throw new Refused(409, 'You cannot change your own role.')
    if (!mayManageRole(t.role, was)) throw denied('Only the owner can change the role of an admin.')
    if (was === role) return {}
    db.run('UPDATE team_members SET role = ? WHERE team_id = ? AND user_id = ?', role, t.id, who)
    events.record('role', { actor: c.user.id, team: t.id, data: { person: people.publicUser(who).name, role } })
    events.audit('role changed', { user: c.user.id, team: t.id, ip: c.ip, detail: { person: who, from: was, to: role } })
    events.notify([who], 'role', { actor: c.user.id, team: t.id, data: { role } })
    moved(t.id, who)
    return {}
  })
  function remove(c, t, who) {
    const name = people.publicUser(who).name, owner = ownerOf(t.id)
    db.tx(() => {
      db.run('DELETE FROM team_members WHERE team_id = ? AND user_id = ?', t.id, who)
      // Their team projects stay with the team, and so does what they were let into there.
      db.run('UPDATE projects SET owner_id = ? WHERE team_id = ? AND owner_id = ?', owner, t.id, who)
      db.run('DELETE FROM project_members WHERE user_id = ? AND project_id IN (SELECT id FROM projects WHERE team_id = ?)', who, t.id)
      db.run('DELETE FROM link_grants WHERE user_id = ? AND link_id IN (SELECT l.id FROM share_links l JOIN projects p ON p.id = l.project_id WHERE p.team_id = ?)', who, t.id)
    })
    live.toUser(who, { type: 'team-gone', teamId: t.id })
    moved(t.id, who)
    return name
  }
  routes.add('DELETE', '/teams/:id/members/:user', (c) => {
    const who = c.params.user, own = who === c.user.id, t = access.team(c.params.id, c.user.id, own ? 'view' : 'members'), role = access.roleIn(t.id, who)
    if (!role) throw missing('This person')
    if (role === 'owner') throw new Refused(409, own ? 'Hand the team to someone else before you leave.' : 'The owner cannot be removed.')
    if (!own && !mayManageRole(t.role, role)) throw denied('Only the owner can remove an admin.')
    const name = remove(c, t, who)
    events.record(own ? 'left' : 'removed', { actor: c.user.id, team: t.id, data: { person: name } })
    events.audit(own ? 'left team' : 'member removed', { user: c.user.id, team: t.id, ip: c.ip, detail: { person: who } })
    if (!own) events.notify([who], 'team-removed', { actor: c.user.id, data: { name: t.name } })
    return {}
  })
  routes.add('POST', '/teams/:id/transfer', async (c) => {
    const t = access.team(c.params.id, c.user.id, 'transfer'), who = String((await c.json()).userId ?? '')
    if (who === c.user.id || !access.roleIn(t.id, who)) throw missing('This person')
    db.tx(() => { db.run("UPDATE team_members SET role = 'admin' WHERE team_id = ? AND user_id = ?", t.id, c.user.id); db.run("UPDATE team_members SET role = 'owner' WHERE team_id = ? AND user_id = ?", t.id, who) })
    events.record('transferred', { actor: c.user.id, team: t.id, data: { person: people.publicUser(who).name } })
    events.audit('ownership transferred', { user: c.user.id, team: t.id, ip: c.ip, detail: { to: who } })
    events.notify([who], 'role', { actor: c.user.id, team: t.id, data: { role: 'owner' } })
    moved(t.id, who); moved(t.id, c.user.id)
    return {}
  })
  routes.add('GET', '/teams/:id/audit', (c) => { const t = access.team(c.params.id, c.user.id, 'settings'); return db.all('SELECT id, at, action, user_id, project_id FROM audit WHERE team_id = ? ORDER BY id DESC LIMIT 200', t.id).map((a) => ({ id: a.id, at: a.at, action: a.action, person: a.user_id ? people.publicUser(a.user_id) : null, project: a.project_id ? db.get('SELECT title FROM projects WHERE id = ?', a.project_id)?.title ?? null : null })) })

  /* Team files */

  routes.add('GET', '/teams/:id/library', (c) => {
    const t = access.team(c.params.id, c.user.id, 'view')
    return {
      assets: db.all('SELECT * FROM assets WHERE team_id = ? ORDER BY created_at DESC', t.id).map((a) => ({ ...projects.assetCard(a), owner: people.publicUser(a.owner_id) })),
      items: db.all('SELECT * FROM team_items WHERE team_id = ?', t.id).map((i) => ({ ...JSON.parse(i.data), id: i.id, teamId: t.id, itemType: i.type, updatedAt: i.updated_at, createdBy: i.created_by })),
    }
  })
  const libraryChanged = (teamId) => live.toTeam(teamId, { type: 'library', teamId })
  const folder = (t, v) => { if (!v) return null; if (!db.get("SELECT 1 FROM team_items WHERE id = ? AND team_id = ? AND type = 'assetFolder'", String(v), t.id)) throw missing('This folder'); return v }
  routes.add('PUT', '/teams/:id/assets/:asset', async (c) => {
    const t = access.team(c.params.id, c.user.id, 'upload'), a = await projects.receive(c, id(c.params.asset, 'File'), t.id)
    if (a.team_id !== t.id) throw new Refused(409, 'A file with this id is already online.', 'exists')
    const info = JSON.parse(a.info)
    if (info.folderId) { try { folder(t, info.folderId) } catch { db.update('assets', a.id, { info: JSON.stringify({ ...info, folderId: null }) }) } }
    events.record('uploaded', { actor: c.user.id, team: t.id, data: { name: a.name } })
    libraryChanged(t.id)
    return projects.assetCard(db.get('SELECT * FROM assets WHERE id = ?', a.id))
  })
  /** Editors look after their own files, and after others' unless the owner of a file kept that to themselves. */
  function mayChange(c, aid, lead) {
    const a = db.get('SELECT * FROM assets WHERE id = ? AND team_id IS NOT NULL', aid)
    if (!a) throw missing('This file')
    const t = access.team(a.team_id, c.user.id, 'view'), can = teamCan(t.role)
    if (!can.includes('assets') && !(can.includes('upload') && (a.owner_id === c.user.id || (!lead && a.editable_by === 'editors')))) throw denied(can.includes('upload') ? 'Only the person who added this file, or an admin, can do this.' : 'Your role in this team does not allow this.')
    return { a, t }
  }
  routes.add('PATCH', '/assets/:asset', async (c) => {
    const b = await c.json(), { a, t } = mayChange(c, c.params.asset, 'editableBy' in b), info = JSON.parse(a.info), next = { updated_at: Date.now() }
    if ('name' in b) next.name = text(b.name, 'File name', { min: 1, max: 200 })
    if ('editableBy' in b) next.editable_by = oneOf(b.editableBy, ['editors', 'owner'], 'Permission')
    if ('folderId' in b) info.folderId = folder(t, b.folderId)
    if ('tags' in b) info.tags = (Array.isArray(b.tags) ? b.tags : []).slice(0, 50).map((x) => text(x, 'Tag', { min: 1, max: 40 }))
    if ('description' in b) info.description = text(b.description ?? '', 'Description', { max: 1000, multiline: true })
    if ('role' in b) info.role = oneOf(b.role, ['photo', 'graphic', 'illustration', 'icon'], 'Kind')
    if ('trashedAt' in b) info.trashedAt = b.trashedAt ? Date.now() : null
    db.update('assets', a.id, { ...next, info: JSON.stringify(info) })
    libraryChanged(t.id)
    return projects.assetCard(db.get('SELECT * FROM assets WHERE id = ?', a.id))
  })
  routes.add('DELETE', '/assets/:asset', (c) => {
    const { a, t } = mayChange(c, c.params.asset, true)
    // Projects that show the file keep it: it only leaves the team's library.
    if (db.get('SELECT 1 FROM kept_assets WHERE asset_id = ?', a.id)) db.update('assets', a.id, { team_id: null })
    else db.run('DELETE FROM assets WHERE id = ?', a.id)
    sweepFiles()
    events.record('file-deleted', { actor: c.user.id, team: t.id, data: { name: a.name } })
    events.audit('team file deleted', { user: c.user.id, team: t.id, ip: c.ip, detail: { name: a.name } })
    libraryChanged(t.id)
    return {}
  })
  routes.add('PUT', '/teams/:id/items/:item', async (c) => {
    const b = await c.json(), type = oneOf(b.type, Object.keys(ITEMS), 'Type'), t = access.team(c.params.id, c.user.id, ITEMS[type]), iid = id(c.params.item, 'Item')
    const was = db.get('SELECT * FROM team_items WHERE id = ?', iid)
    if (was && (was.team_id !== t.id || was.type !== type)) throw missing('This item')
    if (was && was.created_by !== c.user.id && !teamCan(t.role).includes('assets')) throw denied('Only the person who made this, or an admin, can change it.')
    if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw new Refused(400, 'The item could not be read.')
    const data = JSON.stringify({ ...b.data, name: text(b.data.name, 'Name', { min: 1, max: 120 }) })
    if (data.length > 200_000) throw new Refused(413, 'This is too large to share.')
    db.run('INSERT INTO team_items (id, team_id, type, data, created_by, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (id) DO UPDATE SET data = ?4, updated_at = ?6', iid, t.id, type, data, c.user.id, Date.now())
    if (!was && type === 'kit') events.record('kit', { actor: c.user.id, team: t.id, data: { name: b.data.name } })
    libraryChanged(t.id)
    return {}
  })
  routes.add('DELETE', '/teams/:id/items/:item', (c) => {
    const was = db.get('SELECT * FROM team_items WHERE id = ? AND team_id = ?', c.params.item, c.params.id)
    if (!was) throw missing('This item')
    const t = access.team(c.params.id, c.user.id, ITEMS[was.type])
    if (was.created_by !== c.user.id && !teamCan(t.role).includes('assets')) throw denied('Only the person who made this, or an admin, can delete it.')
    db.tx(() => {
      if (was.type === 'folder') { db.run('UPDATE projects SET folder_id = NULL WHERE folder_id = ?', was.id) }
      if (was.type === 'assetFolder') {
        for (const a of db.all('SELECT id, info FROM assets WHERE team_id = ?', t.id)) { const i = JSON.parse(a.info); if (i.folderId === was.id) db.update('assets', a.id, { info: JSON.stringify({ ...i, folderId: null }) }) }
        for (const f of db.all("SELECT id, data FROM team_items WHERE team_id = ? AND type = 'assetFolder'", t.id)) { const d = JSON.parse(f.data); if (d.parentId === was.id) db.run('UPDATE team_items SET data = ? WHERE id = ?', JSON.stringify({ ...d, parentId: null }), f.id) }
      }
      db.run('DELETE FROM team_items WHERE id = ?', was.id)
    })
    if (was.type === 'folder') for (const p of db.all('SELECT id FROM projects WHERE team_id = ?', t.id)) projects.spread(p.id)
    libraryChanged(t.id)
    return {}
  })

  /* Feeds */

  const before = (c) => { const n = Number(c.query.get('before')); return Number.isFinite(n) && n > 0 ? n : Date.now() + 1 }
  routes.add('GET', '/teams/:id/activity', (c) => {
    const t = access.team(c.params.id, c.user.id, 'view')
    // Projects this person is kept out of do not show up here either.
    const hidden = new Set(db.all('SELECT * FROM projects WHERE team_id = ?', t.id).filter((p) => !p.trashed_at && access.levelFor(p, c.user.id).level === 'none').map((p) => p.id))
    return events.shaped(db.all('SELECT * FROM activity WHERE team_id = ? AND at < ? ORDER BY at DESC LIMIT 300', t.id, before(c)).filter((a) => !hidden.has(a.project_id)).slice(0, 60))
  })
  routes.add('GET', '/projects/:id/activity', (c) => { const p = access.project(c.params.id, c.user.id, 'view'); return events.shaped(db.all('SELECT * FROM activity WHERE project_id = ? AND at < ? ORDER BY at DESC LIMIT 60', p.id, before(c))) })
  routes.add('GET', '/me/activity', (c) => {
    const own = access.projectsOf(c.user.id).filter((p) => !p.team_id).map((p) => p.id), at = before(c)
    const rows = [...db.all('SELECT * FROM activity WHERE actor_id = ? AND at < ? ORDER BY at DESC LIMIT 60', c.user.id, at), ...own.flatMap((p) => db.all('SELECT * FROM activity WHERE project_id = ? AND at < ? ORDER BY at DESC LIMIT 30', p, at))]
    // What was done in a project that is now closed to this person keeps only its name.
    return events.shaped([...new Map(rows.map((r) => [r.id, r])).values()].sort((a, b) => b.at - a.at).slice(0, 60)).map((a) => (a.project && access.levelFor(projects.row(a.project.id), c.user.id).level === 'none' ? { ...a, project: null } : a))
  })

  const list = (c, where = '') => events.shaped(db.all(`SELECT * FROM notifications WHERE user_id = ? AND at < ? ${where} ORDER BY at DESC, rowid DESC LIMIT 60`, c.user.id, before(c)))
  routes.add('GET', '/notifications', (c) => {
    const items = list(c, c.query.get('unread') ? 'AND read_at IS NULL' : ''), read = new Map(items.map((n) => [n.id, db.get('SELECT read_at FROM notifications WHERE id = ?', n.id).read_at]))
    return { items: items.map((n) => ({ ...n, readAt: read.get(n.id) })), unread: db.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', c.user.id).n }
  })
  routes.add('POST', '/notifications/read', async (c) => {
    const b = await c.json(), now = Date.now()
    if (b.all) db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now, c.user.id)
    else for (const n of (Array.isArray(b.ids) ? b.ids : []).slice(0, 500)) db.run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', b.unread ? null : now, String(n), c.user.id)
    live.toUser(c.user.id, { type: 'notifications' })
    return {}
  })
}
