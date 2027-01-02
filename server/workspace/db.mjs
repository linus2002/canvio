import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/* The only file that knows the database. Each entry runs once, in order; add new ones at the end. */
export const MIGRATIONS = [`
CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, email_ok INTEGER NOT NULL DEFAULT 0, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL, bio TEXT NOT NULL DEFAULT '', picture TEXT, password TEXT, settings TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
CREATE TABLE identities (provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (provider, subject));
CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, agent TEXT NOT NULL DEFAULT '');
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE tokens (id TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, data TEXT, expires_at INTEGER NOT NULL);

CREATE TABLE teams (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', logo TEXT, billing TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
CREATE TABLE team_members (team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL, joined_at INTEGER NOT NULL, PRIMARY KEY (team_id, user_id));
CREATE INDEX team_members_user ON team_members(user_id);
CREATE TABLE team_items (id TEXT PRIMARY KEY, team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE, type TEXT NOT NULL, data TEXT NOT NULL, created_by TEXT, updated_at INTEGER NOT NULL);
CREATE INDEX team_items_team ON team_items(team_id);

CREATE TABLE projects (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, team_id TEXT REFERENCES teams(id) ON DELETE SET NULL, team_access TEXT NOT NULL DEFAULT 'role',
  title TEXT NOT NULL, kind TEXT NOT NULL, category_id TEXT NOT NULL, width REAL NOT NULL, height REAL NOT NULL, page_count INTEGER NOT NULL DEFAULT 1,
  folder_id TEXT, is_template INTEGER NOT NULL DEFAULT 0, thumbnail TEXT, rev INTEGER NOT NULL DEFAULT 1, trashed_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX projects_owner ON projects(owner_id);
CREATE INDEX projects_team ON projects(team_id);
CREATE TABLE project_docs (project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, state BLOB NOT NULL);
CREATE TABLE project_updates (seq INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, data BLOB NOT NULL);
CREATE INDEX project_updates_project ON project_updates(project_id);
CREATE TABLE project_members (project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, level TEXT NOT NULL, added_by TEXT, added_at INTEGER NOT NULL, PRIMARY KEY (project_id, user_id));
CREATE INDEX project_members_user ON project_members(user_id);
CREATE TABLE share_links (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, level TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL, expires_at INTEGER, revoked_at INTEGER);
CREATE INDEX share_links_project ON share_links(project_id);
CREATE TABLE link_grants (link_id TEXT NOT NULL REFERENCES share_links(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (link_id, user_id));
CREATE INDEX link_grants_user ON link_grants(user_id);
CREATE TABLE invitations (
  id TEXT PRIMARY KEY, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, project_id TEXT REFERENCES projects(id) ON DELETE CASCADE, email TEXT, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL, invited_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX invitations_team ON invitations(team_id);
CREATE INDEX invitations_project ON invitations(project_id);

CREATE TABLE assets (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, editable_by TEXT NOT NULL DEFAULT 'editors', name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  hash TEXT NOT NULL, thumb TEXT, info TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX assets_team ON assets(team_id);
CREATE INDEX assets_hash ON assets(hash);
CREATE TABLE project_assets (project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE, PRIMARY KEY (project_id, asset_id));
CREATE INDEX project_assets_asset ON project_assets(asset_id);

CREATE TABLE comments (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, parent_id TEXT REFERENCES comments(id) ON DELETE CASCADE, author_id TEXT, author_name TEXT, text TEXT NOT NULL,
  page_id TEXT NOT NULL DEFAULT '', object_id TEXT, x REAL, y REAL, created_at INTEGER NOT NULL, edited_at INTEGER, deleted INTEGER NOT NULL DEFAULT 0, resolved_at INTEGER, resolved_by TEXT);
CREATE INDEX comments_project ON comments(project_id);
CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL, actor_id TEXT, team_id TEXT, project_id TEXT, data TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL, read_at INTEGER);
CREATE INDEX notifications_user ON notifications(user_id, at);
CREATE TABLE activity (id TEXT PRIMARY KEY, type TEXT NOT NULL, actor_id TEXT, team_id TEXT, project_id TEXT, data TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL);
CREATE INDEX activity_actor ON activity(actor_id, at);
CREATE INDEX activity_team ON activity(team_id, at);
CREATE INDEX activity_project ON activity(project_id, at);
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, action TEXT NOT NULL, user_id TEXT, team_id TEXT, project_id TEXT, ip TEXT, detail TEXT NOT NULL DEFAULT '{}');
CREATE INDEX audit_team ON audit(team_id, at);
CREATE TABLE versions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', author_id TEXT, authors TEXT NOT NULL DEFAULT '[]', hash TEXT NOT NULL, content BLOB NOT NULL, page_count INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX versions_project ON versions(project_id, created_at);
`, `
CREATE TABLE uploads (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, size INTEGER NOT NULL, received INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX uploads_user ON uploads(user_id);
CREATE TABLE ai_usage (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, task TEXT NOT NULL, status TEXT NOT NULL, ms INTEGER NOT NULL, at INTEGER NOT NULL);
CREATE INDEX ai_usage_user ON ai_usage(user_id, at);
CREATE INDEX assets_owner ON assets(owner_id);
CREATE INDEX comments_parent ON comments(parent_id);
CREATE INDEX invitations_user ON invitations(user_id);
CREATE INDEX identities_user ON identities(user_id);
CREATE INDEX tokens_user ON tokens(user_id);
CREATE INDEX sessions_expires ON sessions(expires_at);
CREATE INDEX audit_at ON audit(at);
CREATE INDEX projects_folder ON projects(folder_id);
`, `
CREATE TABLE searches (word TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL);
`, `
CREATE TABLE social_accounts (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, connected_by TEXT, platform TEXT NOT NULL, kind TEXT NOT NULL, remote_id TEXT NOT NULL,
  name TEXT NOT NULL, handle TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'ok', note TEXT NOT NULL DEFAULT '', scopes TEXT NOT NULL DEFAULT '[]', secrets BLOB, access_until INTEGER, refresh_until INTEGER,
  data TEXT NOT NULL DEFAULT '{}', rest_until INTEGER NOT NULL DEFAULT 0, checked_at INTEGER, warned_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE UNIQUE INDEX social_accounts_once ON social_accounts(COALESCE(team_id, user_id), platform, remote_id);
CREATE TABLE social_campaigns (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', objective TEXT NOT NULL DEFAULT '', color TEXT NOT NULL,
  status TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', starts_at INTEGER, ends_at INTEGER, accounts TEXT NOT NULL DEFAULT '[]', created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX social_campaigns_team ON social_campaigns(team_id);
CREATE INDEX social_campaigns_user ON social_campaigns(user_id);
CREATE TABLE social_posts (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, campaign_id TEXT REFERENCES social_campaigns(id) ON DELETE SET NULL, created_by TEXT, assignee_id TEXT,
  title TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', media TEXT NOT NULL DEFAULT '[]', labels TEXT NOT NULL DEFAULT '[]', category TEXT NOT NULL DEFAULT '', design TEXT,
  status TEXT NOT NULL DEFAULT 'draft', review TEXT NOT NULL DEFAULT 'none', stage INTEGER NOT NULL DEFAULT 0, stages TEXT NOT NULL DEFAULT '[]', reviewers TEXT NOT NULL DEFAULT '[]', asked_by TEXT, when_approved INTEGER NOT NULL DEFAULT 0,
  publish_at INTEGER, zone TEXT NOT NULL DEFAULT 'UTC', repeat TEXT, series_id TEXT, published_at INTEGER, rev INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX social_posts_team ON social_posts(team_id, status);
CREATE INDEX social_posts_user ON social_posts(user_id, status);
CREATE INDEX social_posts_campaign ON social_posts(campaign_id);
CREATE INDEX social_posts_time ON social_posts(publish_at);
CREATE TABLE social_targets (
  id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, account_id TEXT REFERENCES social_accounts(id) ON DELETE SET NULL, platform TEXT NOT NULL, kind TEXT NOT NULL, account_name TEXT NOT NULL, format TEXT NOT NULL,
  text TEXT, options TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'waiting', step BLOB, remote_id TEXT, url TEXT, error TEXT, code TEXT, note TEXT, published_at INTEGER);
CREATE INDEX social_targets_post ON social_targets(post_id);
CREATE INDEX social_targets_account ON social_targets(account_id, status);
CREATE TABLE social_media (id INTEGER PRIMARY KEY, asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE,
  post_id TEXT REFERENCES social_posts(id) ON DELETE CASCADE, campaign_id TEXT REFERENCES social_campaigns(id) ON DELETE CASCADE, at INTEGER NOT NULL);
CREATE UNIQUE INDEX social_media_once ON social_media(asset_id, COALESCE(post_id, ''), COALESCE(campaign_id, ''));
CREATE INDEX social_media_post ON social_media(post_id);
CREATE INDEX social_media_campaign ON social_media(campaign_id);
CREATE VIEW kept_assets AS SELECT asset_id FROM project_assets UNION SELECT asset_id FROM social_media;
CREATE INDEX social_media_asset ON social_media(asset_id);
CREATE TABLE social_jobs (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, post_id TEXT REFERENCES social_posts(id) ON DELETE CASCADE, target_id TEXT REFERENCES social_targets(id) ON DELETE CASCADE, account_id TEXT REFERENCES social_accounts(id) ON DELETE CASCADE,
  run_at INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'ready', locked_until INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX social_jobs_due ON social_jobs(state, run_at);
CREATE INDEX social_jobs_post ON social_jobs(post_id);
CREATE INDEX social_jobs_target ON social_jobs(target_id);
CREATE INDEX social_jobs_account ON social_jobs(account_id);
CREATE TABLE social_log (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, target_id TEXT, at INTEGER NOT NULL, level TEXT NOT NULL, text TEXT NOT NULL, actor_id TEXT);
CREATE INDEX social_log_post ON social_log(post_id, at);
CREATE TABLE social_notes (id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES social_posts(id) ON DELETE CASCADE, author_id TEXT, kind TEXT NOT NULL, stage TEXT, text TEXT NOT NULL, at INTEGER NOT NULL, edited_at INTEGER);
CREATE INDEX social_notes_post ON social_notes(post_id, at);
CREATE TABLE social_saved (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, type TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL, created_by TEXT, updated_at INTEGER NOT NULL);
CREATE INDEX social_saved_team ON social_saved(team_id);
CREATE INDEX social_saved_user ON social_saved(user_id);
CREATE TABLE social_settings (scope TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE social_numbers (target_id TEXT NOT NULL REFERENCES social_targets(id) ON DELETE CASCADE, day INTEGER NOT NULL, at INTEGER NOT NULL, numbers TEXT NOT NULL, PRIMARY KEY (target_id, day));
CREATE TABLE social_account_numbers (account_id TEXT NOT NULL REFERENCES social_accounts(id) ON DELETE CASCADE, day INTEGER NOT NULL, at INTEGER NOT NULL, numbers TEXT NOT NULL, PRIMARY KEY (account_id, day));
`, `
CREATE TABLE sheet_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL,
  sheet_id TEXT NOT NULL, sheet_name TEXT NOT NULL, spot TEXT NOT NULL, count INTEGER NOT NULL, before TEXT, after TEXT);
CREATE INDEX sheet_changes_project ON sheet_changes(project_id, id);
CREATE INDEX sheet_changes_spot ON sheet_changes(project_id, sheet_id, spot);
`, `
ALTER TABLE users ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
CREATE TABLE library_items (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, topic TEXT NOT NULL DEFAULT '', look TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', hash TEXT, thumb TEXT, thumb_mime TEXT, mime TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0,
  width REAL, height REAL, duration REAL, author TEXT NOT NULL DEFAULT '', author_url TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT '', licence TEXT NOT NULL, licence_url TEXT NOT NULL DEFAULT '', credit INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'free', featured INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, added_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX library_items_state ON library_items(status, created_at);
CREATE INDEX library_items_by ON library_items(added_by);
CREATE TABLE library_uses (item TEXT NOT NULL, day INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (item, day));
CREATE INDEX library_uses_day ON library_uses(day);
CREATE TABLE library_saved (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE library_sources (id TEXT PRIMARY KEY, off INTEGER NOT NULL DEFAULT 0);
CREATE TABLE library_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, name TEXT NOT NULL, why TEXT NOT NULL);
`, `
CREATE TABLE project_reviews (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, state TEXT NOT NULL CHECK (state IN ('waiting','approved','changes','outdated')),
  asked_by TEXT REFERENCES users(id) ON DELETE SET NULL, asked_at INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', reviewers TEXT NOT NULL DEFAULT '[]',
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL, decided_at INTEGER, answer TEXT NOT NULL DEFAULT ''
);
CREATE TABLE email_services (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, team_id TEXT REFERENCES teams(id) ON DELETE CASCADE, service TEXT NOT NULL, account TEXT NOT NULL,
  can TEXT NOT NULL, senders TEXT NOT NULL, secret BLOB NOT NULL, broken INTEGER NOT NULL DEFAULT 0, added_by TEXT REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL,
  CHECK ((user_id IS NULL) <> (team_id IS NULL))
);
CREATE INDEX email_services_user ON email_services(user_id);
CREATE INDEX email_services_team ON email_services(team_id);
`, `
CREATE TABLE print_orders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, project_id TEXT REFERENCES projects(id) ON DELETE SET NULL, provider TEXT NOT NULL,
  item TEXT NOT NULL, country TEXT NOT NULL, quote TEXT NOT NULL, currency TEXT NOT NULL, shipping TEXT, total INTEGER, address BLOB,
  status TEXT NOT NULL CHECK (status IN ('quoted','sending','placed','printing','shipped','delivered','cancelled','refused','unsure')),
  remote_id TEXT, pay_at TEXT, tracking TEXT, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX print_orders_user ON print_orders(user_id, created_at);
CREATE INDEX print_orders_state ON print_orders(status, updated_at);
`, `
CREATE TABLE plays (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE, slug TEXT NOT NULL UNIQUE, mode TEXT NOT NULL CHECK (mode IN ('link','public','password','people')), password TEXT,
  live INTEGER NOT NULL DEFAULT 0, collect INTEGER NOT NULL DEFAULT 1, embed INTEGER NOT NULL DEFAULT 0, counts INTEGER NOT NULL DEFAULT 1, agree INTEGER NOT NULL DEFAULT 0, notice TEXT NOT NULL DEFAULT '', keep_days INTEGER NOT NULL DEFAULT 180,
  closes_at INTEGER, version INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL DEFAULT '', show BLOB, files TEXT NOT NULL DEFAULT '{}', by_user TEXT REFERENCES users(id) ON DELETE SET NULL, created_at INTEGER NOT NULL, published_at INTEGER, stamp TEXT
);
CREATE TABLE play_files (play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE, hash TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (play_id, hash));
CREATE TABLE play_questions (play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE, id TEXT NOT NULL, version INTEGER NOT NULL, place INTEGER NOT NULL, block TEXT NOT NULL, PRIMARY KEY (play_id, id));
CREATE TABLE play_visits (
  id TEXT PRIMARY KEY, play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE, visitor TEXT, day INTEGER NOT NULL, at INTEGER NOT NULL, last_at INTEGER NOT NULL, screen TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
  ended INTEGER NOT NULL DEFAULT 0, answered INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX play_visits_play ON play_visits(play_id, day);
CREATE TABLE play_counts (play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE, day INTEGER NOT NULL, kind TEXT NOT NULL, item TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (play_id, day, kind, item));
CREATE TABLE play_answers (
  id TEXT PRIMARY KEY, play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE, code TEXT NOT NULL, at INTEGER NOT NULL, version INTEGER NOT NULL, data BLOB NOT NULL, points REAL NOT NULL, most REAL NOT NULL, passed INTEGER, timed INTEGER NOT NULL DEFAULT 0, seconds INTEGER
);
CREATE INDEX play_answers_play ON play_answers(play_id, at);
CREATE UNIQUE INDEX play_answers_code ON play_answers(play_id, code);
CREATE TABLE play_uploads (
  id TEXT PRIMARY KEY, play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE, answer_id TEXT REFERENCES play_answers(id) ON DELETE CASCADE, question TEXT NOT NULL, hash TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL
);
CREATE INDEX play_uploads_play ON play_uploads(play_id, answer_id);
`, `
CREATE TABLE market_creators (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, about TEXT NOT NULL DEFAULT '', links TEXT NOT NULL DEFAULT '[]', cover TEXT, verified INTEGER NOT NULL DEFAULT 0, featured INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE market_staff (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, added_by TEXT, at INTEGER NOT NULL);
CREATE TABLE market_categories (id TEXT PRIMARY KEY, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', accepts TEXT, place INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0);
CREATE TABLE market_items (
  id TEXT PRIMARY KEY, creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('template','file')), live INTEGER, hidden TEXT NOT NULL DEFAULT '' CHECK (hidden IN ('','withdrawn','held','removed')), hidden_why TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free','paid','premium')), price INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'USD', sale INTEGER, sale_until INTEGER, featured INTEGER NOT NULL DEFAULT 0, pick INTEGER NOT NULL DEFAULT 0,
  source TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, published_at INTEGER
);
CREATE INDEX market_items_creator ON market_items(creator_id);
CREATE TABLE market_versions (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, n INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('draft','waiting','live','changes','rejected','old')),
  title TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', category TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '', licence TEXT NOT NULL DEFAULT '', terms TEXT NOT NULL DEFAULT '', credit TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  facts TEXT NOT NULL DEFAULT '{}', content BLOB, files TEXT NOT NULL DEFAULT '[]', pics TEXT NOT NULL DEFAULT '[]', alerts TEXT NOT NULL DEFAULT '[]', reason TEXT NOT NULL DEFAULT '', decided_by TEXT, created_at INTEGER NOT NULL, sent_at INTEGER, decided_at INTEGER, UNIQUE (item_id, n)
);
CREATE INDEX market_versions_state ON market_versions(state, sent_at);
CREATE TABLE market_files (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, part TEXT NOT NULL CHECK (part IN ('file','pic')), ref TEXT NOT NULL, hash TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL
);
CREATE INDEX market_files_item ON market_files(item_id);
CREATE INDEX market_files_hash ON market_files(hash);
CREATE TABLE market_access (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, how TEXT NOT NULL CHECK (how IN ('free','bought','member')), version INTEGER NOT NULL, licence TEXT NOT NULL, terms TEXT NOT NULL DEFAULT '', credit TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL, last_at INTEGER NOT NULL, times INTEGER NOT NULL DEFAULT 1, ended_at INTEGER, PRIMARY KEY (user_id, item_id)
);
CREATE INDEX market_access_item ON market_access(item_id);
CREATE TABLE market_saved (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (user_id, item_id));
CREATE INDEX market_saved_item ON market_saved(item_id);
CREATE TABLE market_follows (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, PRIMARY KEY (user_id, creator_id));
CREATE INDEX market_follows_creator ON market_follows(creator_id);
CREATE TABLE market_reviews (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5), body TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, hidden_why TEXT NOT NULL DEFAULT '',
  answer TEXT NOT NULL DEFAULT '', answer_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (item_id, user_id)
);
CREATE TABLE market_helpful (review_id TEXT NOT NULL REFERENCES market_reviews(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (review_id, user_id));
CREATE TABLE market_reports (
  id TEXT PRIMARY KEY, about TEXT NOT NULL CHECK (about IN ('item','review','creator')), target TEXT NOT NULL, item_id TEXT REFERENCES market_items(id) ON DELETE SET NULL, title TEXT NOT NULL DEFAULT '', creator_id TEXT REFERENCES users(id) ON DELETE SET NULL, by_user TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL, body TEXT NOT NULL, original TEXT NOT NULL DEFAULT '', contact BLOB, held INTEGER NOT NULL DEFAULT 0, answer TEXT NOT NULL DEFAULT '', answer_at INTEGER, state TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','upheld','dismissed')), decision TEXT NOT NULL DEFAULT '', decided_by TEXT, decided_at INTEGER, at INTEGER NOT NULL
);
CREATE INDEX market_reports_state ON market_reports(state, at);
CREATE TABLE market_collections (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('creator','editor','season')), title TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', starts_at INTEGER, ends_at INTEGER, live INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE market_collection_items (collection_id TEXT NOT NULL REFERENCES market_collections(id) ON DELETE CASCADE, item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, place INTEGER NOT NULL, PRIMARY KEY (collection_id, item_id));
CREATE TABLE market_counts (item_id TEXT NOT NULL REFERENCES market_items(id) ON DELETE CASCADE, day INTEGER NOT NULL, what TEXT NOT NULL CHECK (what IN ('view','get','save')), n INTEGER NOT NULL, PRIMARY KEY (item_id, day, what));
CREATE TABLE market_words (word TEXT NOT NULL, day INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (word, day));
CREATE TABLE market_orders (
  id TEXT PRIMARY KEY, item_id TEXT REFERENCES market_items(id) ON DELETE SET NULL, title TEXT NOT NULL, buyer_id TEXT REFERENCES users(id) ON DELETE SET NULL, creator_id TEXT REFERENCES users(id) ON DELETE SET NULL, provider TEXT NOT NULL, remote_id TEXT, price INTEGER NOT NULL, fee INTEGER NOT NULL DEFAULT 0, refunded INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL, licence TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('open','paid','refunded','failed')), created_at INTEGER NOT NULL, paid_at INTEGER, updated_at INTEGER NOT NULL
);
CREATE INDEX market_orders_creator ON market_orders(creator_id, state);
CREATE INDEX market_orders_buyer ON market_orders(buyer_id);
CREATE UNIQUE INDEX market_orders_remote ON market_orders(provider, remote_id);
CREATE TABLE market_payouts (
  id TEXT PRIMARY KEY, creator_id TEXT REFERENCES users(id) ON DELETE SET NULL, provider TEXT NOT NULL, remote_id TEXT, amount INTEGER NOT NULL, currency TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('sending','sent','paid','failed','unsure')), note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX market_payouts_creator ON market_payouts(creator_id, created_at);
`]
export const SCHEMA = MIGRATIONS.length

export function openDatabase(dir) {
  if (dir) mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(dir ? join(dir, 'canvio.db') : ':memory:')
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;')
  const at = db.prepare('PRAGMA user_version').get().user_version
  // An older release does not know what a newer one stored, and could damage it.
  if (at > MIGRATIONS.length) { db.close(); throw new Error(`This database was made by a newer release of CANVIO (step ${at}, this one knows ${MIGRATIONS.length}). Install that release, or restore a backup made before it.`) }
  for (let i = at; i < MIGRATIONS.length; i++) { db.exec('BEGIN'); try { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version = ${i + 1}`); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e } }

  const ready = new Map()
  const stmt = (sql) => { let s = ready.get(sql); if (!s) { s = db.prepare(sql); ready.set(sql, s) } return s }
  let depth = 0
  return {
    get: (sql, ...a) => stmt(sql).get(...a),
    all: (sql, ...a) => stmt(sql).all(...a),
    run: (sql, ...a) => stmt(sql).run(...a),
    insert(table, row) { const k = Object.keys(row); return stmt(`INSERT INTO ${table} (${k.join()}) VALUES (${k.map(() => '?').join()})`).run(...Object.values(row)) },
    update(table, id, row) { const k = Object.keys(row); if (k.length) stmt(`UPDATE ${table} SET ${k.map((x) => `${x} = ?`).join()} WHERE id = ?`).run(...Object.values(row), id) },
    /** All or nothing. The work must not wait for anything. */
    tx(fn) {
      if (depth) return fn()
      depth++
      db.exec('BEGIN IMMEDIATE')
      try { const out = fn(); db.exec('COMMIT'); return out } catch (e) { db.exec('ROLLBACK'); throw e } finally { depth-- }
    },
    /** A complete copy in one file, made while people keep working. */
    copyTo: (file) => { db.prepare('VACUUM INTO ?').run(file) },
    close: () => { ready.clear(); db.close() },
  }
}
