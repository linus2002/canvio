import { uid } from './secrets.mjs'

/* What happened, who should hear of it, and what is kept for security. */

/** Repeated edits by one person to one project within this time are one line in the feed. */
const EDIT_WINDOW = 30 * 60_000

export function events(db, live, mail, publicUser) {
  const parse = (r) => ({ ...r, data: JSON.parse(r.data) })
  const shaped = (rows) => rows.map(parse).map((a) => ({
    id: a.id, type: a.type, at: a.at, data: a.data, teamId: a.team_id, projectId: a.project_id, actor: a.actor_id ? publicUser(a.actor_id) ?? { id: a.actor_id, name: 'Someone who left', username: '', picture: null } : null,
    project: a.project_id ? db.get('SELECT id, title, kind FROM projects WHERE id = ?', a.project_id) ?? null : null,
    team: a.team_id ? db.get('SELECT id, name FROM teams WHERE id = ?', a.team_id) ?? null : null,
  }))
  const LINES = {
    'team-invite': (n) => [`${n.actor} invited you to ${n.team}`, 'Open CANVIO to accept or decline.'],
    'project-shared': (n) => [`${n.actor} shared "${n.project}" with you`, 'Open CANVIO to see it.'],
    comment: (n) => [`${n.actor} commented on "${n.project}"`, n.data.text], reply: (n) => [`${n.actor} replied on "${n.project}"`, n.data.text], mention: (n) => [`${n.actor} mentioned you on "${n.project}"`, n.data.text],
    'social-published': (n) => [`"${n.data.title}" was published`, 'Every account confirmed it.'],
    'social-failed': (n) => [`"${n.data.title}" was not published everywhere`, `${n.data.published} of ${n.data.accounts} accounts have it. ${n.data.error}`],
    'social-soon': (n) => [`"${n.data.title}" goes out soon`, `Planned for ${new Date(n.data.at).toLocaleString('en-GB', { timeZone: n.data.zone, dateStyle: 'medium', timeStyle: 'short' })}.`],
    'social-account': (n) => [`${n.data.account} has to be connected again`, 'Until then, posts to this account do not go out.'], 'social-ending': (n) => [`The connection to ${n.data.account} ends soon`, 'Connect the account again to keep planned posts going out.'],
    'social-review': (n) => [`${n.actor} asks you to approve "${n.data.title}"`, n.data.text], 'social-approved': (n) => [`${n.actor} approved "${n.data.title}"`, n.data.text], 'social-changes': (n) => [`${n.actor} asks for changes to "${n.data.title}"`, n.data.text], 'social-rejected': (n) => [`${n.actor} rejected "${n.data.title}"`, n.data.text],
    'social-comment': (n) => [`${n.actor} commented on "${n.data.title}"`, n.data.text], 'social-assigned': (n) => [`${n.actor} gave you the post "${n.data.title}"`, 'Open CANVIO to work on it.'], 'social-campaign': (n) => [`The campaign "${n.data.name}" changed`, 'Open CANVIO to see it.'],
    review: (n) => [`${n.actor} asks you to review "${n.project}"`, n.data.text || 'Open CANVIO to look at it.'], 'review-approved': (n) => [`${n.actor} approved "${n.project}"`, n.data.text], 'review-changes': (n) => [`${n.actor} asks for changes to "${n.project}"`, n.data.text],
    'market-approved': (n) => [`"${n.data.title}" is in the marketplace`, n.data.text || 'Open CANVIO to see it.'], 'market-changes': (n) => [`"${n.data.title}" needs changes`, n.data.text], 'market-rejected': (n) => [`"${n.data.title}" was not accepted`, n.data.text],
    'market-held': (n) => [`"${n.data.title}" was reported`, 'It is off the shelves while somebody looks at it. Open CANVIO to answer.'], 'market-removed': (n) => [`"${n.data.title}" was removed from the marketplace`, n.data.text], 'market-back': (n) => [`"${n.data.title}" is back in the marketplace`, n.data.text], 'market-sold': (n) => [`"${n.data.title}" was sold`, 'Open CANVIO to see your earnings.'],
    'market-review': (n) => [`New review of "${n.data.title}"`, `${n.data.stars} of 5 stars.`], 'market-new': (n) => [`${n.actor} published "${n.data.title}"`, 'Open CANVIO to see it.'],
    answers: (n) => [`New answers to "${n.project}"`, 'Open CANVIO to read them.'],
    role: (n) => [`Your role in ${n.team} changed`, `You are now ${n.data.role}.`], access: (n) => [`Your access to "${n.project}" changed`, `You can now ${n.data.level}.`],
  }

  /** Ways a notification leaves the app. A browser push service would be one more function here. */
  const channels = [
    (user, n) => {
      const line = LINES[n.type]
      if (!mail.on || !line || !user.email_ok || !JSON.parse(user.settings).email) return
      const [subject, body] = line({ data: n.data, actor: n.actor?.name ?? 'Someone', team: n.team?.name ?? 'a team', project: n.project?.title ?? n.data.title ?? 'a project' })
      void mail.send({ to: user.email, subject, text: `${body ?? ''}\n\n${mail.origin}/notifications` })
    },
  ]

  return {
    shaped,
    record(type, { actor = null, team = null, project = null, data = {} }) {
      const at = Date.now()
      if (type === 'edited') {
        const last = db.get('SELECT * FROM activity WHERE project_id = ? ORDER BY at DESC LIMIT 1', project)
        if (last?.type === 'edited' && last.actor_id === actor && at - last.at < EDIT_WINDOW) { db.run('UPDATE activity SET at = ? WHERE id = ?', at, last.id); return }
      }
      db.insert('activity', { id: uid(), type, actor_id: actor, team_id: team, project_id: project, data: JSON.stringify(data), at })
      if (team) live.toTeam(team, { type: 'activity', teamId: team })
      if (project) live.toProject(project, { type: 'activity' })
    },
    notify(userIds, type, { actor = null, team = null, project = null, data = {} }) {
      for (const userId of new Set(userIds)) {
        const user = userId !== actor && db.get('SELECT * FROM users WHERE id = ?', userId)
        if (!user) continue
        const row = { id: uid(), user_id: userId, type, actor_id: actor, team_id: team, project_id: project, data: JSON.stringify(data), at: Date.now(), read_at: null }
        db.insert('notifications', row)
        db.run('DELETE FROM notifications WHERE user_id = ? AND id NOT IN (SELECT id FROM notifications WHERE user_id = ? ORDER BY at DESC LIMIT 500)', userId, userId)
        const n = { ...shaped([row])[0], readAt: null }
        live.toUser(userId, { type: 'notification', notification: n })
        for (const c of channels) try { c(user, n) } catch { /* A channel that fails must not stop the change itself. */ }
      }
    },
    audit(action, { user = null, team = null, project = null, ip = '', detail = {} } = {}) {
      db.insert('audit', { at: Date.now(), action, user_id: user, team_id: team, project_id: project, ip, detail: JSON.stringify(detail) })
      db.run('DELETE FROM audit WHERE at < ?', Date.now() - 365 * 86_400_000)
    },
  }
}
