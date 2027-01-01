import { denied, missing } from './http.mjs'

/* Who may do what. Every route and every live message asks here; nothing else decides. */

export const ROLES = ['owner', 'admin', 'editor', 'commenter', 'viewer']
export const LEVELS = ['view', 'comment', 'edit']
const RANK = { none: 0, view: 1, comment: 2, edit: 3, manage: 4 }
export const atLeast = (level, need) => (RANK[level] ?? 0) >= RANK[need]
const BY_ROLE = { owner: 'manage', admin: 'manage', editor: 'edit', commenter: 'comment', viewer: 'view' }

const TEAM_CAN = {
  owner: ['view', 'create', 'upload', 'assets', 'kits', 'members', 'settings', 'billing', 'delete', 'transfer'],
  admin: ['view', 'create', 'upload', 'assets', 'kits', 'members', 'settings'],
  editor: ['view', 'create', 'upload'],
  commenter: ['view'],
  viewer: ['view'],
}
export const teamCan = (role) => TEAM_CAN[role] ?? []
/** Admins look after everyone below them. Only an owner can touch an owner or an admin. */
export const mayManageRole = (mine, theirs) => (mine === 'owner' ? theirs !== 'owner' : mine === 'admin' && !['owner', 'admin'].includes(theirs))

export function access(db, sign) {
  const roleIn = (teamId, userId) => (teamId && userId ? db.get('SELECT role FROM team_members WHERE team_id = ? AND user_id = ?', teamId, userId)?.role ?? null : null)

  /** The link behind a token, if it still works. */
  function openLink(token, projectId) {
    const id = sign.read('share', token)
    const l = id && db.get('SELECT * FROM share_links WHERE id = ?', id)
    return l && !l.revoked_at && (!l.expires_at || l.expires_at > Date.now()) && (!projectId || l.project_id === projectId) ? l : null
  }

  /** What someone may do with a project right now, and until when if that is limited. */
  function levelFor(project, userId, token) {
    if (!project) return { level: 'none' }
    let level = 'none', expires = null
    const offer = (l, until = null) => {
      if (RANK[l] > RANK[level]) { level = l; expires = until }
      else if (RANK[l] === RANK[level] && expires && (!until || until > expires)) expires = until
    }
    if (userId) {
      const role = roleIn(project.team_id, userId)
      const own = db.get('SELECT level FROM project_members WHERE project_id = ? AND user_id = ?', project.id, userId)?.level
      if (project.owner_id === userId && (!project.team_id || role)) offer('manage')
      else if (role === 'owner' || role === 'admin') offer('manage')
      // A level set for this person on this project replaces what their role would give.
      else if (own) offer(own)
      else if (role && project.team_access === 'role') offer(BY_ROLE[role])
      if (own !== 'none') {
        for (const l of db.all('SELECT l.level, l.expires_at FROM link_grants g JOIN share_links l ON l.id = g.link_id WHERE g.user_id = ? AND l.project_id = ? AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at > ?)', userId, project.id, Date.now())) offer(l.level, l.expires_at)
      }
    }
    const link = token && openLink(token, project.id)
    // Without an account there is nobody to put a name to, so a link only lets a guest look.
    if (link) offer(userId ? link.level : 'view', link.expires_at)
    // Things in the trash can only be seen by whoever can take them out.
    if (project.trashed_at && !atLeast(level, 'manage')) return { level: 'none' }
    return { level, expires }
  }

  return {
    roleIn, openLink, levelFor,
    project(id, userId, need, token) {
      const p = db.get('SELECT * FROM projects WHERE id = ?', id), { level, expires } = levelFor(p, userId, token)
      // No access and no such project look the same from outside.
      if (!atLeast(level, 'view')) throw missing('This project')
      if (!atLeast(level, need)) throw denied(need === 'manage' ? 'Only people who manage this project can do this.' : `You need ${need === 'edit' ? 'editing' : 'commenting'} access for this.`)
      return { ...p, level, expires }
    },
    team(id, userId, can) {
      const role = roleIn(id, userId)
      if (!role) throw missing('This team')
      if (!teamCan(role).includes(can)) throw denied(`Your role in this team does not allow this.`)
      return { ...db.get('SELECT * FROM teams WHERE id = ?', id), role }
    },
    /** Every project someone can open, with what they may do in it. */
    projectsOf(userId) {
      const ids = db.all(`SELECT id FROM projects WHERE owner_id = ?1
        UNION SELECT project_id FROM project_members WHERE user_id = ?1
        UNION SELECT p.id FROM projects p JOIN team_members m ON m.team_id = p.team_id WHERE m.user_id = ?1
        UNION SELECT l.project_id FROM link_grants g JOIN share_links l ON l.id = g.link_id WHERE g.user_id = ?1`, userId)
      return ids.map(({ id }) => { const p = db.get('SELECT * FROM projects WHERE id = ?', id); return { ...p, ...levelFor(p, userId) } }).filter((p) => p.level !== 'none')
    },
    /** Everyone with an account who can open a project. */
    peopleOf(project) {
      const ids = db.all(`SELECT owner_id AS id FROM projects WHERE id = ?1 UNION SELECT user_id FROM project_members WHERE project_id = ?1
        UNION SELECT user_id FROM team_members WHERE team_id = ?2 UNION SELECT g.user_id FROM link_grants g JOIN share_links l ON l.id = g.link_id WHERE l.project_id = ?1`, project.id, project.team_id)
      return ids.map(({ id }) => ({ id, level: levelFor(project, id).level })).filter((p) => p.level !== 'none')
    },
    asset(id, userId, token, projectId) {
      const a = db.get('SELECT * FROM assets WHERE id = ?', id)
      if (!a) return null
      if (a.team_id && roleIn(a.team_id, userId)) return a
      const projects = projectId ? [{ project_id: projectId }].filter(() => db.get('SELECT 1 FROM project_assets WHERE project_id = ? AND asset_id = ?', projectId, id)) : db.all('SELECT project_id FROM project_assets WHERE asset_id = ?', id)
      return projects.some((p) => levelFor(db.get('SELECT * FROM projects WHERE id = ?', p.project_id), userId, token).level !== 'none') ? a : null
    },
  }
}
