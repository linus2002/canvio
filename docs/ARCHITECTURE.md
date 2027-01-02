# Architecture

CANVIO works in the browser first. A project lives there until someone shares it, moves it to a team or puts it online. From then on a small server keeps it too.

```
Browser                                      Server (one Node process)
  dashboard, editor, studios                   server/index.mjs     start, settings, commands
  stores (Zustand)                             server/site.mjs      the built app
  services: storage, media, saving             server/workspace/    accounts, teams, projects,
        |                                                           files, live rooms, AI
   IndexedDB  --- HTTPS and WebSocket --->      SQLite + files on disk
```

## Browser

React 19, TypeScript, Vite, Tailwind CSS, Zustand, React Router and Fabric.js.

| Folder | Holds |
| --- | --- |
| `src/pages`, `src/layouts` | Dashboard |
| `src/editor` | Canvas, toolbar, side panels, layers, photo tools, export |
| `src/features` | Studios, templates, brand kits, media library, accounts, teams, live editing, AI |
| `src/stores` | State |
| `src/services` | Storage, saving, media, fonts, `.canvio` files, cloud sync, error reports |

**Pages** are plain JSON in Fabric's object format. Pictures are stored as `asset:<id>`. `EditorController` is the only code that changes the canvas. Each edit ends with `touch()`, which updates the screen, the history and the save. Unchanged objects are shared between history steps, so undo stays small.

**Pages below each other.** Only the current page is live on the Fabric canvas. The others are pictures, drawn when they come near the screen and kept in a limited cache. Pressing on one makes it the live page. All content stays in the store, so nothing is lost when a page scrolls away. `src/editor/pages/layout.ts` works out every position.

**Finding elements.** A `Feed` (`src/features/discover/feed.ts`) asks each `Provider` page by page and joins the answers, without repeats. One that fails shows a message and does not stop the others. CANVIO's own items and Lucide are searched in the browser. Wikimedia Commons is asked directly by the browser, one request at a time. All others go through `server/library/`, which keeps answers for a day. Long lists draw only what is near the screen. Phrases are read in `understand.ts`, and favourites and lists are joined between computers in `saved.ts`. See [LIBRARY.md](LIBRARY.md).

**Loading.** Every studio is a separate download, fetched when it is opened. Export libraries (PDF, PowerPoint, Word, GIF, video) load at the first export. The dashboard loads none of them.

**Heavy work.** Video Studio exports in a worker. Other studios export in the page, a frame at a time, so **Cancel** keeps working.

**Errors.** Each part of the editor (side panel, toolbar, page strip, dialogs, timeline) has its own boundary. If one fails, the rest keeps working and the project keeps saving. Errors are reported to the server, see [SECURITY.md](SECURITY.md#logs).

## Kinds of project

| Kind | Edited in | Edited together |
| --- | --- | --- |
| `design` (also presentations, infographics, collages, photos), `animation`, `whiteboard` | The canvas editor | By everyone at once |
| `sheet` | Sheets, see [SHEETS.md](SHEETS.md) | By everyone at once, cell by cell |
| `document` | Document Studio (Tiptap) | By one person at a time |
| `video` | Video Studio | By one person at a time |
| `email` | Email Studio, see [EMAIL.md](EMAIL.md) | By one person at a time |

**Print** is not a kind of its own. It is a design with print settings, see [PRINT.md](PRINT.md). **Interactive** is a design with actions, questions and settings for the player, see [INTERACTIVE.md](INTERACTIVE.md). A **recording** is a video project of the category `recording`, see [RECORDING.md](RECORDING.md).

**Photo projects** are designs too. Sliders, filters and cut-outs are kept beside the photo, and retouching makes a new picture that remembers the one it came from. Models and other slow work run in a worker. See [PHOTO.md](PHOTO.md).

**Videos** keep their films in the library and hold only numbers and names of files. The preview and the download draw with the same code, and slow work on whole files runs in a worker. See [VIDEO.md](VIDEO.md).

**Themes.** Screens use named colours such as `bg-card` and `text-ink`, which `src/index.css` sets for light and dark. `src/services/theme.ts` keeps the choice in this browser. What people make keeps its own colours, so pages, documents, cells and emails never use those names.

## Server

Plain Node: no framework, and `ws` and `yjs` as its only packages.

| File in `server/workspace` | Does |
| --- | --- |
| `app.mjs` | Puts everything together, and handles each request |
| `http.mjs` | Input checks, limits, routes |
| `access.mjs` | The only place that decides who may do what |
| `accounts`, `teams`, `projects`, `comments`, `events` | Routes and their rules |
| `live.mjs` | Rooms, presence, changes |
| `sheets.mjs` | Protected cells, and who changed what in a spreadsheet |
| `db.mjs`, `files.mjs`, `uploads.mjs`, `filetypes.mjs` | Storage |
| `ai.mjs`, `mail.mjs`, `providers.mjs` | Doors to other services. Each is off until it is set up |
| `upkeep.mjs` | Daily clean-up |

| File in `server/social` | Does |
| --- | --- |
| `index.mjs` | Routes and their rules |
| `engine.mjs` | The queue: sends at the time, tries again, fetches numbers, checks connections |
| `net.mjs` | The only way out to the platforms, and what their errors mean |
| `platforms/` | One file per platform: login, sending, numbers |

| File in `server/email` | Does |
| --- | --- |
| `index.mjs` | Routes and their rules. The review is in `server/workspace/review.mjs`, which designs use too |
| `providers.mjs` | One object per sending service |
| `links.mjs` | Opens the links of an email, on public addresses only |

| File in `server/print` | Does |
| --- | --- |
| `index.mjs` | Prices and orders, and their rules, see [PRINT.md](PRINT.md#print-companies) |
| `providers.mjs` | One object per print company. There is none yet |

| File in `server/play` | Does |
| --- | --- |
| `index.mjs` | Publishing, answers, counts, results and their rules, see [INTERACTIVE.md](INTERACTIVE.md#publishing) |
| `page.mjs` | The published page at `/p/…`, with its own strict security headers |
| `visitor.js` | The only script of that page, next to the player |

`npm run dev` and `npm run preview` run the same workspace code inside Vite.

## Social media

The plan is in the table `social_jobs`, so it survives a restart and needs no open browser. The engine takes what is due, at most four jobs at once and one per account. Before each request that makes a post public it notes that in the database. If the server stops right there, the post is not sent a second time by itself. A post is "published" only after the platform confirmed it. [SOCIAL.md](SOCIAL.md#how-a-post-is-sent) describes the rest.

`shared/social.mjs` holds the rules of each platform. The composer shows them, and the server applies them again before sending.

## Editing together

`shared/pages.mjs` turns a design into a [Yjs](https://yjs.dev) document and back, and is used by both sides. Each property of each element is an entry of its own.

1. A change is applied in the browser, stored there, and sent.
2. The server checks the access level, writes the change to the database, and then passes it on.
3. After a break, browser and server tell each other what they have and exchange the rest.

Edits to different things always merge. For the same property at the same moment one value wins, and it is the same one for everyone.

`shared/sheets.mjs` does the same for spreadsheets, with every cell and every format as an entry. Rows and columns have an id that never changes, so inserting one moves nothing that others are working on.

Documents, videos and emails have a turn: one person edits and the others watch. A save names the version it was based on, and an older one is refused. If someone edited offline meanwhile, both versions are kept.

## Limits of this design

- One server process. Rooms and limits are in memory, and one engine sends social posts, so running several needs a shared message channel, a shared limiter and another database.
- SQLite has one writer at a time. How many people that carries has not been measured.
- Listing projects checks access for each project in turn. That is fine for hundreds per person, not for many thousands.

## Adding to it

See "Where things are" in the [README](../README.md#where-things-are).
