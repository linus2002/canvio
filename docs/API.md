# API

The app talks to one address, `/api/workspace`. It is made for CANVIO's own pages: there are no API keys, and no promise that it stays the same between releases.

## Requests

- Sign-in is a cookie. Everything except the routes marked *guest* needs it.
- Every request that is not a `GET` needs the header `x-canvio: 1`, and an `Origin` that matches the site.
- Bodies are JSON, except for files, which are sent as they are.
- A share link goes along as `x-canvio-link: <token>`, or `?link=<token>`.

A refusal looks like this. `error` is written for the person using the app, and `code` for the program:

```json
{ "error": "This project was changed somewhere else.", "code": "changed" }
```

| Status | Meaning |
| --- | --- |
| 400 | The request is not valid |
| 401 | Not signed in |
| 403 | Not allowed |
| 404 | Not there, or no access. The two look the same on purpose |
| 409 | Does not fit the current state, such as an old `rev` |
| 413, 415, 422 | File too large or no space, wrong type, damaged on the way |
| 423 | Someone else is editing this document or video |
| 429 | Too many requests. `Retry-After` says how many seconds to wait |
| 502 | The AI service failed |

## Routes

Levels are `view` < `comment` < `edit` < `manage`. Team permissions are listed in the [README](../README.md#who-may-do-what).

### Account

| Route | Does |
| --- | --- |
| `GET /session` *guest* | Who is signed in, and which ways of signing in are set up |
| `POST /auth/register`, `/auth/login` *guest* | Start a session |
| `POST /auth/logout` | End it |
| `POST /auth/forgot`, `/auth/reset`, `/auth/confirm` *guest* | One-time links |
| `GET /auth/:provider/start`, `/callback` *guest* | Google and other providers |
| `PATCH /me`, `POST /me/email`, `/me/password`, `/me/confirm-email` | Change the profile |
| `PUT`, `DELETE /me/picture` | Profile picture |
| `DELETE /me/providers/:provider` | Unlink a provider |
| `GET /me/sessions`, `DELETE /me/sessions/:id` | Signed-in devices |
| `POST /me/delete` | Delete the account |
| `GET /people` | Find one person by exact username or confirmed address |

### Projects

| Route | Needs |
| --- | --- |
| `GET /projects` | Lists what you can open |
| `POST /projects` | An account, and `create` in the team if there is one |
| `GET /projects/:id`, `/content`, `/thumbnail`, `/assets`, `/comments` *guest* | `view` |
| `PATCH /projects/:id`, `PUT .../content`, `.../thumbnail` | `edit`. Trash, team and team access need `manage` |
| `DELETE /projects/:id` | `manage` |
| `POST /projects/:id/leave` | `view` |
| `GET /projects/:id/sharing` | `view`. Links are listed only with `manage` |
| `POST /projects/:id/people`, `PUT`, `DELETE .../people/:user` | `manage` |
| `POST /projects/:id/links`, `PATCH`, `DELETE .../links/:link` | `manage` |
| `GET /links/:token` *guest* | A working link |
| `GET`, `POST /projects/:id/versions`, `PATCH .../:version`, `POST .../:version/restore` | `edit` |
| `GET /projects/:id/activity` | `view` |
| `GET /projects/:id/changes?before=&sheet=&cell=` | `edit`. Spreadsheets only: who changed which cell, a hundred at a time |
| `GET /projects/:id/people`, `POST`, `PATCH`, `DELETE .../comments` | `comment`. Only authors edit a comment. `manage` may delete any |

`PUT /projects/:id/content` is for documents, videos and emails. It takes `{ rev, title, width, height, pageCount, content }`, and answers 409 if `rev` is not the newest. Designs, animations, whiteboards and spreadsheets change only through the live connection.

### Files

| Route | Does |
| --- | --- |
| `PUT /projects/:id/assets/:asset`, `PUT /teams/:id/assets/:asset` | Store a file. Details go in `x-asset` as URL-encoded JSON, and the fingerprint in `x-sha256` |
| `POST /uploads` `{ size }` | Start an upload in parts. Answers `{ id, received, part }` |
| `GET /uploads/:id` | How much has arrived |
| `PUT /uploads/:id?at=<bytes>` | The next part, at most `part` bytes |
| `DELETE /uploads/:id` | Give up |
| `GET /assets/:asset` *guest* | The bytes, for anyone who can open a project that uses them |
| `PATCH`, `DELETE /assets/:asset` | Rename, move or delete a team file |

A finished upload is handed in by calling the first route with `x-upload: <id>` and no body.

### Teams, notices and the rest

| Route | Needs |
| --- | --- |
| `GET`, `POST /teams` | An account |
| `PATCH /teams/:id`, `PUT`, `DELETE .../logo`, `GET .../audit` | `settings`, or `billing` for billing details |
| `GET /teams/:id/members`, `/library`, `/activity` | Membership |
| `GET`, `POST /teams/:id/invitations`, `PATCH`, `DELETE .../members/:user`, `DELETE /invitations/:id` | `members` |
| `POST /teams/:id/transfer`, `/delete` | Owner |
| `PUT`, `DELETE /teams/:id/items/:item` | Depends on the kind: folder, file folder, brand kit or collection |
| `GET /invitations/:key` *guest*, `POST .../accept`, `.../decline` | The key |
| `GET /notifications`, `POST /notifications/read`, `GET /me/activity` | An account |
| `GET /ai`, `POST /ai/text`, `/ai/image`, `/ai/cutout`, `/ai/captions` | An account |
| `GET /health` *guest* | `{ "ok": true, "uptime": 123 }`, or an error when the database cannot be read |
| `POST /problems` *guest* | Error reports from browsers |

### Elements library

These work without an account and are limited per person or address.

| Route | Answer |
| --- | --- |
| `GET /library` | Which sources are connected, what each can give, and what is featured |
| `GET /library/search/:from` | One source, such as `icons`, `fluent`, `ambientcg`, `nasa`, `own` or `unsplash`. Takes `q`, `page`, `size`, `sort`, and `set` or `kind`, `group`, `look`, `orientation`, `color`, `tier` |
| `GET /library/some/:from` | Particular elements by `ids` |
| `GET /library/top` | What is used most, and more than before |
| `POST /library/count` | Counts one use. Only ids of public elements are taken |
| `GET /library/items/:item/file`, `/thumb` | A file of the shared collection. Hidden and waiting ones only for administrators |
| `GET /library/file` | Bytes of a file that a search returned. Needs its `seal` |
| `POST /library/used` | Tells Unsplash that a photo was used, as it asks |
| `GET /library/words`, `/library/popular` | Words for suggestions |
| `POST /library/searched` | Counts a search, only for words in CANVIO's own list |
| `GET /library/fonts`, `/library/fonts/:id` | Open fonts and their files |

With an account:

| Route | What it does |
| --- | --- |
| `GET`, `PUT /me/library` | Favourites, lists and searches. A `PUT` sends the time it started from, and gets `409 newer` if something changed since |
| `POST /library/items`, `PUT /library/items/:item/file`, `/thumb` | Offers an element. From an administrator it is visible at once |

Only for administrators of the collection:

| Route | What it does |
| --- | --- |
| `GET /library/manage/items`, `/sources`, `/failures` | Lists for the manage page |
| `PATCH`, `DELETE /library/items/:item` | Changes, accepts, hides or deletes an element |
| `PATCH /library/manage/sources/:id`, `POST .../check` | Switches a source off or on, or asks it something |
| `DELETE /library/manage/failures` | Clears the list of failed files |

### Email

| Route | Needs |
| --- | --- |
| `GET`, `POST /projects/:id/review` | Emails and designs only. `view` to read, `edit` to ask or withdraw, `comment` to answer |
| `GET /email/services?team=` | An account, and for a team the right to create there. Keys are never part of an answer |
| `POST /email/services` | `{ service, key, teamId?, eu?, replace? }`. Asks the service whether the key works. For a team: its owner or an administrator |
| `DELETE /email/services/:id` | The same people. Only CANVIO forgets the key. Delete it at the service too |
| `POST /email/services/:id/template` | Saves the email as a template at the service |
| `POST /email/services/:id/test` | Sends one test through the service |
| `POST /email/links` | `{ links }`, up to 80. Opens each and says what it answered |

"Accepted" in an answer means that the service confirmed it. It does not mean that an email arrived.

### Print companies

All need an account. Without a connected company the list is empty and the rest answers 404. Orders belong to one person and nobody else can see them.

| Route | Does |
| --- | --- |
| `GET /print/providers`, `/print/providers/:id/products` | The companies, and what one prints |
| `POST /print/quotes` | `{ provider, item, to, projectId? }`. Asks the company for a price and keeps it |
| `PATCH /print/orders/:id` | `{ address, shipping }`. The address is encrypted and never sent back |
| `POST /print/orders/:id/submit?total=` | Places the order with the PDF as its content. `total` is the price that was shown, such as `2490EUR` |
| `GET /print/orders`, `/print/orders/:id` | Orders, and how far one is |
| `POST /print/orders/:id/cancel` | Asks the company to cancel |

### Interactive pages

For its makers:

| Route | Does |
| --- | --- |
| `GET /plays`, `/projects/:id/play` | Published projects of this account, and the page of one |
| `POST /projects/:id/play/files` | `{ hashes }`. Says which files are missing |
| `PUT /projects/:id/play/files/:key` | One picture, sound or video |
| `PUT /projects/:id/play` | `{ show, files, settings, stamp }`. Publishes. The server builds `show` again and keeps only what it knows. `show.film` is a video instead of pages |
| `PATCH /projects/:id/play` | Settings, and `live` to take it offline |
| `POST /projects/:id/play/address` | A new address. The old one stops working |
| `GET /projects/:id/play/numbers?days=`, `/summary`, `/answers?before=&n=&code=` | Results |
| `DELETE /projects/:id/play/answers` | `{ ids }` or `{ all: true }` |
| `GET /projects/:id/play/uploads/:upload` | A file that came with an answer |

For visitors, without an account. The page itself is `GET /p/:slug`, outside of the API.

| Route | Does |
| --- | --- |
| `POST /play/:slug/open` | `{ password }` |
| `POST /play/:slug/visit` | Counts of pages and presses |
| `PUT /play/:slug/files/:question` | A file for an answer. It is deleted after a day if no answer comes |
| `POST /play/:slug/answers` | `{ answers, seen, agree, visit, timed }`. Marks and stores them |

### Social media

All under `/social`. Add `?team=<id>`, or `team` in the body, for the posts of a team. What a team role may do is in [SOCIAL.md](SOCIAL.md#in-a-team).

| Route | Needs |
| --- | --- |
| `GET /social` | `view`. Accounts, campaigns, saved items, settings, counts, and which platforms are set up |
| `PATCH /social/settings` | `accounts` |
| `POST /social/connect/:login`, `GET .../callback` | `accounts`. Starts a login at a platform, and ends it |
| `GET`, `POST /social/choices/:key` | `accounts`. Which accounts of that login to connect |
| `POST /social/accounts/:id/check`, `/numbers`, `GET .../choices`, `DELETE /social/accounts/:id` | Test, refresh numbers, boards and privacy choices, disconnect |
| `GET`, `POST /social/posts`, `GET`, `PATCH`, `DELETE /social/posts/:id` | `view`, and `create` to change |
| `POST /social/posts/:id/copy` | `create` |
| `POST /social/posts/:id/schedule`, `/publish`, `/cancel` | `publish` |
| `POST /social/posts/:id/review` | `create` to ask, and being named in the stage to answer |
| `POST`, `DELETE /social/posts/:id/notes` | `comment` |
| `GET /social/posts/:id/numbers`, `GET /social/numbers` | `view` |
| `GET`, `PUT /social/media` | `view`, and `create` to add |
| `POST`, `PATCH`, `DELETE /social/campaigns`, `/social/saved` | `create` |
| `GET /social/out/:seal` *guest* | One file for a platform to fetch. The signed address ends after about six hours |
| `GET`, `POST /social/hooks/:login` *guest* | Notices from Meta and TikTok. Their signature is checked |

The keys of an account are never part of an answer.

## Live connection

WebSocket at `/api/workspace/live`. With `?project=<id>` it joins a project, and without it receives notices. `Origin` must match.

- **Text messages** are JSON: `welcome`, `join`, `leave`, `at` (cursor and selection), `level`, `turn`, `content`, `assets`, `removed` and others. `server/workspace/live.mjs` lists them.
- **Binary messages** are Yjs. The first byte is `0` for "send me what I am missing" with a state vector, or `1` for a change.

Every change is checked against the current access level, and written to the database before others get it. The browser syncs again after each reconnection.

## AI service

CANVIO has no AI of its own. Set `CANVIO_AI_URL` to a service that follows this contract. The server calls it with `Authorization: Bearer <CANVIO_AI_KEY>`:

| Path | Request | Response |
| --- | --- | --- |
| `/text` | `{ "task": "write" \| "rewrite" \| "shorten" \| "outline", "prompt": "..." }` | `{ "text": "..." }` |
| `/image` | `{ "prompt": "...", "width": 1080, "height": 1080 }` | `{ "image": "data:image/png;base64,..." }` |
| `/cutout` | `{ "image": "data:image/png;base64,..." }` | `{ "image": "data:image/png;base64,..." }` |
| `/captions` | `{ "audio": "data:audio/wav;base64,..." }` | `{ "cues": [{ "start": 0.4, "end": 2.1, "text": "..." }] }` |

For `outline`, return plain lines as slide titles, and lines that start with `- ` as points. Pictures may be PNG, JPG or WebP. Sound for `/captions` is one channel at 16,000 samples a second, at most four minutes for each request, and times are in seconds from its start. A longer video is sent in several requests, and each counts towards the daily number.

The server checks requests and answers. It tries again up to twice when the service cannot be reached or answers 429, 502, 503 or 504. A request that ran out of time is not repeated. **Cancel** in the app ends the request to the service too.
