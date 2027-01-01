import { UPLOAD_LIFE } from './uploads.mjs'

const DAY = 86_400_000
/** Clears away what has run out. Nothing a person can still see or bring back is touched. */
export function upkeep({ db, files, log }) {
  const work = [
    ['sessions', 'DELETE FROM sessions WHERE expires_at < ?', 0],
    ['tokens', 'DELETE FROM tokens WHERE expires_at < ?', 0],
    ['invitations', "DELETE FROM invitations WHERE expires_at < ? OR (status != 'open' AND created_at < ?)", 30 * DAY],
    ['links', 'DELETE FROM share_links WHERE revoked_at < ? OR expires_at < ?', 90 * DAY],
    ['notifications', 'DELETE FROM notifications WHERE read_at IS NOT NULL AND at < ?', 180 * DAY],
    ['activity', 'DELETE FROM activity WHERE at < ?', 365 * DAY],
    ['audit', 'DELETE FROM audit WHERE at < ?', 365 * DAY],
    ['ai usage', 'DELETE FROM ai_usage WHERE at < ?', 90 * DAY],
    // Pictures and films that were added to a social post which was never saved.
    ['social files', 'DELETE FROM social_media WHERE post_id IS NULL AND campaign_id IS NULL AND at < ?', DAY],
    ['social numbers', "DELETE FROM social_numbers WHERE at < ?", 730 * DAY],
    ['elements never finished', 'DELETE FROM library_items WHERE hash IS NULL AND created_at < ?', DAY],
    ['element counts', 'DELETE FROM library_uses WHERE day * 86400000 < ?', 120 * DAY],
    ['print prices', "DELETE FROM print_orders WHERE status = 'quoted' AND updated_at < ?", 7 * DAY],
    // Nobody needs to know where a parcel went once it has been there for a while.
    ['print addresses', "UPDATE print_orders SET address = NULL WHERE address IS NOT NULL AND status IN ('delivered','cancelled','refused') AND updated_at < ?", 30 * DAY],
    // Files of projects that are gone. A file is only kept by a team, or by a project or social post that uses it.
    ['files', 'DELETE FROM assets WHERE team_id IS NULL AND updated_at < ? AND id NOT IN (SELECT asset_id FROM kept_assets)', DAY],
  ]
  return async function run(now = Date.now()) {
    const gone = {}
    for (const [name, sql, age] of work) {
      const n = db.run(sql, ...Array(sql.split('?').length - 1).fill(now - age)).changes
      if (n) gone[name] = Number(n)
    }
    for (const u of db.all('SELECT id FROM uploads WHERE created_at < ?', now - UPLOAD_LIFE)) { db.run('DELETE FROM uploads WHERE id = ?', u.id); await files.drop(u.id); gone.uploads = (gone.uploads ?? 0) + 1 }
    db.run('PRAGMA optimize')
    if (Object.keys(gone).length) log.info('upkeep', gone)
    return gone
  }
}
