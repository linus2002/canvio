# Database

SQLite, through Node's own `node:sqlite`. The file is `canvio.db` in `CANVIO_DATA_DIR`. `server/workspace/db.mjs` holds the tables and is the only code that opens it.

It runs with write-ahead logging, foreign keys on, `synchronous = NORMAL` and a 4 second wait for locks. One process uses it, with one connection. `synchronous = NORMAL` cannot damage the file, but a power cut can lose the last moments of work. The browsers still have those and send them again.

## Tables

| Table | Holds | Goes with |
| --- | --- | --- |
| `users` | Profile, password hash, settings | |
| `identities` | Links to Google or another provider | user |
| `sessions` | Hash of each session key, dates, browser name | user |
| `tokens` | Hashes of one-time links (reset, confirm) | user |
| `teams`, `team_members` | Teams and roles | team, user |
| `team_items` | Shared folders, brand kits, collections | team |
| `projects` | Name, kind, size, owner, team, `rev`, trash date | |
| `project_docs` | Content, compressed or as a Yjs document | project |
| `project_updates` | Live changes since the last compaction | project |
| `project_members` | Access for single people | project, user |
| `share_links`, `link_grants` | Links, and who used them | project |
| `invitations` | Open and answered invitations | team or project |
| `assets` | Details of uploaded files, and the SHA-256 of their bytes | team |
| `project_assets` | Which project uses which file | project, asset |
| `comments` | Comments and replies | project |
| `notifications`, `activity` | Notices and history | notices: user |
| `audit` | Sign-ins, permission changes, removals, refused requests | |
| `sheet_changes` | Who changed which cell of a spreadsheet, from what to what. The latest 5,000 per project | project |
| `project_reviews` | Who asked for the review of an email or a design, who was asked, and the answer | project |
| `email_services` | Connected sending services. Their keys are encrypted | user or team |
| `print_orders` | Prices and orders at a print company. Empty until a company is connected. Addresses are encrypted | user |
| `plays` | The page of an interactive project: address, access, settings and the published pages, compressed | project |
| `play_files`, `play_questions` | Files of that page, and its questions, also old ones that still have answers | page |
| `play_answers`, `play_uploads` | Answers, encrypted, and files that came with them | page; file: answer |
| `play_visits`, `play_counts` | Visits without names or addresses, and how often pages and elements were used on a day | page |
| `versions` | Version records. Their content is stored in the row, compressed | project |
| `uploads` | Uploads that are under way | user |
| `searches` | How often an ordinary word was searched for. Never who, and never other text | |
| `library_items` | Shared elements: name, category, topic, search words, maker, licence, plan, state, file | person who added it, kept without them |
| `library_uses` | How often an element was used on a day. Not by whom | |
| `library_saved` | Favourites, lists and searches of an account | user |
| `library_sources`, `library_failures` | Libraries that are switched off, and files that were refused | |
| `social_accounts` | Connected accounts. Their keys are encrypted | team or user |
| `social_campaigns`, `social_saved`, `social_settings` | Campaigns, saved hashtags, captions, categories, labels and post templates, settings | team or user |
| `social_posts`, `social_targets` | Posts, and for each account of a post its text, state, address and error | team or user; target: post |
| `social_media` | Which post or campaign uses which file | file, post, campaign |
| `social_jobs` | What is to be done and when: send, remind, fetch numbers, check a connection | post or account |
| `social_log`, `social_notes` | What happened to a post, and what people wrote about it | post |
| `social_numbers`, `social_account_numbers` | Numbers from the platforms, one row per day | target, account |
| `ai_usage` | Who used which AI task, when and how long. Never what was asked | user |
| `market_creators`, `market_staff`, `market_categories` | Creator pages, reviewers, and changes to the categories | user |
| `market_items`, `market_versions` | What is offered, its price and state, and each version with its text, licence and decision. The project in it is compressed | creator; item |
| `market_files` | Which stored file belongs to which resource | item |
| `market_access` | Who got what, when, and on what terms | user, item |
| `market_saved`, `market_follows`, `market_reviews`, `market_helpful` | Saved resources, followed creators, reviews and who found them helpful | user |
| `market_reports` | Reports and copyright claims. Contact details are encrypted | kept without the item or person |
| `market_collections`, `market_collection_items` | Lists of resources | owner |
| `market_counts`, `market_words` | How often something was looked at, taken or saved on a day, and how often a word was searched for. Never by whom | item |
| `market_orders`, `market_payouts` | Sales and payouts. Empty until a payment service is connected | kept without the item or person |

"Goes with" means the row is deleted together with that parent (`ON DELETE CASCADE`). Deleting a team deletes its projects and files too, after the owner has typed the name of the team.

Media files are not in the database. Project content is, because it is JSON or a Yjs document and must change in the same transaction as its record.

## Rules

- All queries use placeholders. Table and column names come only from the code.
- Changes that belong together run in `db.tx`, which is all or nothing.
- Documents, videos and emails are saved with the `rev` they were based on. An older `rev` is refused, so a late save never overwrites a newer version.
- Every live change is written before others see it. After 200 changes, or when everyone has left, they are packed into one document.
- Lists that can grow without end (notices, activity, audit, versions) are read in limited pages.

## Migrations

`MIGRATIONS` in `db.mjs` is a list of SQL steps, and `PRAGMA user_version` says how many were run. On start, missing steps run in order, each in its own transaction. A step that fails is undone and the server does not start.

| Step | Adds |
| --- | --- |
| 1 | The tables of the first shared release |
| 2 | `uploads`, `ai_usage`, and indexes for owners, comments, invitations, sign-in links, session end and folders |
| 3 | `searches` |
| 4 | The `social_` tables, and `kept_assets`, a view of all files that something still uses |
| 5 | `sheet_changes` |
| 6 | The `library_` tables, and `users.admin` for who looks after the shared collection |
| 7 | `project_reviews` and `email_services` |
| 8 | `print_orders` |
| 9 | The `play` tables |
| 10 | The `market_` tables |

To change the database, add a step at the end. Never edit one that has been released. Prefer adding over renaming or removing.

An older release refuses to open a database made by a newer one. So make a backup before each update. See [DEPLOYMENT.md](DEPLOYMENT.md#go-back-to-the-last-release).

## Backup and checking

```
npm run backup                  # into backups/, while the server runs
npm run backup -- /mnt/backups  # somewhere else
npm run check-data              # looks for damage, changes nothing
npm run restore -- <folder>     # only into an empty CANVIO_DATA_DIR
```

A backup is a consistent copy of the database, all files in use and the signing secret. Each file is compared with its fingerprint. Sessions and one-time links are left out, so nobody is signed in after a restore. The keys of social accounts are left out too: connect the accounts again, or planned posts fail with that reason.

**A backup holds everyone's work and the signing secret.** Keep it as safe as the server. It is not encrypted.
