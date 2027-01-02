# CANVIO

A creative suite that runs in the browser. Projects and files are saved in the browser you use, with no account. With an account, you can share projects, work in teams and edit designs together, live. A Sanity project can keep a copy in the cloud.

| Studio | Opens at | Downloads as |
| --- | --- | --- |
| Graphic design, collage, infographic, logo, social media, custom canvas | `/design/:id` | PNG, JPG, WebP, SVG, PDF, PPTX, GIF, MP4, WebM |
| Photos | `/photos`, then `/design/:id` | The same |
| Presentation | `/design/:id` | The same, with editable text, shapes and charts in PPTX |
| Animation | `/animation/:id` | The same. GIF, MP4 and WebM keep the movement |
| Whiteboard | `/whiteboard/:id` | PNG, JPG, SVG, PDF |
| Video | `/video/:id`, all of them at `/videos` | MP4, WebM, GIF, sound only (M4A, WAV), subtitles (SRT, VTT), and a page with its own address |
| Recording | `/record`, all of them at `/recordings` | The formats of a video, and a page with its own address |
| Document | `/document/:id` | PDF, DOCX, HTML |
| Spreadsheet | `/sheet/:id`, all of them at `/sheets` | XLSX, CSV, PDF, PNG, web table |
| Email | `/email/:id`, all of them at `/emails` | HTML, ZIP with pictures, test message (EML), pictures |
| Print | `/design/:id`, all products at `/print` | Print-ready PDF in inks, PNG, JPG, SVG, package for the print shop |
| Interactive | `/design/:id`, all of them at `/interactive` | A page with its own address, a web page (HTML), a ZIP for a website, and the formats of a design without the interaction |

Every project can also be saved as a `.canvio` file that includes its media and fonts.

**Social media** (`/social`) plans posts and sends them to Facebook, Instagram, TikTok, LinkedIn, Pinterest, YouTube and X, with a calendar, campaigns, approval and numbers. It needs an account, and your own developer app at each platform, see [SOCIAL.md](docs/SOCIAL.md).

**Photo Studio** (`/photos`): filters, corrections, effects, cut-outs, selections, retouching and enlarging. The original always stays in your library, and no photo leaves your computer for it. See [PHOTO.md](docs/PHOTO.md).

**Video Studio** (`/videos`): many tracks, movement, changing speed, green screen, colour, subtitles, sound tools and templates for your own footage, up to 4K where the computer can. Films are edited and made on your own computer. See [VIDEO.md](docs/VIDEO.md).

**Marketplace** (`/market`): share templates and files with the other people on your server, and use theirs. A reviewer looks at everything first. It starts empty, and no payment service is connected. See [MARKETPLACE.md](docs/MARKETPLACE.md).

All studios share one media library (`/library`), and one set of brand kits (`/brand`). **Open media library** in the side panel of a studio opens it over your work.

## Run it

Requires Node 22.22 or newer.

```
npm install
npm run dev        # development server
npm run build      # type check and production build in dist/
npm run preview    # serve the build
npm start          # serve the build with accounts, teams and live editing
```

`npm run dev` and `npm run preview` include accounts, teams and live editing too. `dist/` on its own is a static site: everything made in one browser works, and the parts that need the server say that it cannot be reached. Send unknown paths to `index.html`. The cloud library runs only next to `npm run dev` and `npm run preview`.

MP4 and WebM export use the browser's own encoder (WebCodecs), so no FFmpeg download is needed. Video Studio exports in a worker, and you can keep editing meanwhile.

`npm run dev` and `npm run preview` are for your own computer. To let other people in, use `npm start`, see [DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Browsers

| Browser | State |
| --- | --- |
| Chrome | Used for all browser tests |
| Edge, Firefox | The main journey and every export format work. Firefox is slower at video |
| Safari | Not tried on a real Mac or iPhone. In a test browser with the same engine, the main journey works. MP4 and WebM export do not, and CANVIO says so |

On phones and tablets you can open, view, comment and make simple edits. Use a computer for detailed work, long timelines and dragging layers.

## Documentation

| Document | About |
| --- | --- |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit together |
| [DATABASE.md](docs/DATABASE.md) | Tables, migrations, backups |
| [API.md](docs/API.md) | Server routes, live connection, AI service |
| [SECURITY.md](docs/SECURITY.md) | Protections, limits, what you must take care of |
| [SHEETS.md](docs/SHEETS.md) | How spreadsheets work, functions, Excel files, limits |
| [EMAIL.md](docs/EMAIL.md) | How emails are made, fields, sending services, what mailboxes do with them |
| [PRINT.md](docs/PRINT.md) | Print products, colours, the check, print files and their limits |
| [RECORDING.md](docs/RECORDING.md) | Recording the screen, camera and voice, browsers, privacy and limits |
| [PHOTO.md](docs/PHOTO.md) | Photo tools, what runs where, and limits |
| [VIDEO.md](docs/VIDEO.md) | Video tools, files, downloads and limits |
| [INTERACTIVE.md](docs/INTERACTIVE.md) | Actions, questions, publishing, answers, privacy and limits |
| [SOCIAL.md](docs/SOCIAL.md) | Connecting social platforms, what works where, how posts are sent |
| [MARKETPLACE.md](docs/MARKETPLACE.md) | Publishing, reviewing, licences, copyright claims, and what selling still needs |
| [STORAGE.md](docs/STORAGE.md) | Where files are kept, uploads, clean-up |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Installing, updating, going back, watching |
| [TESTING.md](docs/TESTING.md) | Tests and what they do not cover |
| [ENVIRONMENT.md](docs/ENVIRONMENT.md) | Every setting |
| [CHANGELOG.md](CHANGELOG.md) | What changed |

## What is not connected

These need a service that you choose and host. The app says so where it matters.

| Feature | What works now | What it needs |
| --- | --- | --- |
| Cloud library | Everything lives in this browser's IndexedDB | A Sanity project, see below |
| Reaching other computers | Accounts, teams and live editing work for everyone who can open the address CANVIO runs at. By default that is this computer only | A host with HTTPS, see below |
| Notices by email | Invitations and notices appear in CANVIO, and invitation links can be copied | `CANVIO_MAIL_URL` |
| Google and other sign-in | Email and password | Your own client ID and secret |
| Mailchimp, Brevo, SendGrid | Designing, checking and downloading emails. Saving templates and sending tests is only tested against stand-ins | An account there and its API key, see [EMAIL.md](docs/EMAIL.md#sending-services) |
| Ordering prints | Designing, checking and downloading print files. There is no ordering | A print company, see [PRINT.md](docs/PRINT.md#print-companies) |
| Browser push notices | Notices appear while CANVIO is open | A push service |
| Team billing | The owner can keep billing details. Nothing is charged | A payment provider |
| AI text and images, and background removal by a service | Off. Backgrounds are removed by a small model on your own computer | `CANVIO_AI_URL`, see [API.md](docs/API.md#ai-service) |
| Social platforms | Drafts, calendar, campaigns, approval, previews and checks. Sending is only tested against stand-ins | An app of your own at each platform, and its review for some, see [SOCIAL.md](docs/SOCIAL.md) |
| Error monitoring | Errors are written to the server's log | `CANVIO_LOG_URL` |
| Unsplash, Pexels, Pixabay, Openverse | Photos, films and sounds from Wikimedia Commons and NASA, drawings and icons from Iconify, Fluent 3D, DiceBear and Lucide, materials from ambientCG | A free key for each, see [LIBRARY.md](docs/LIBRARY.md) |
| Premium elements | A label and a filter. Everybody can use everything | Billing |
| Premium templates | Labelled, and open to everyone | Billing |

Clearing the browser's site data deletes everything that has no cloud copy. Use **Save as .canvio file** for a backup.

## Cloud library with Sanity

1. Create a project at [sanity.io/manage](https://www.sanity.io/manage). Note the project ID and the dataset name.
2. Under **API > Tokens**, add a token that may write.
3. Copy `.env.example` to `.env.local` and fill in `SANITY_PROJECT_ID`, `SANITY_DATASET` and `SANITY_TOKEN`. Git ignores this file.
4. Start CANVIO, open **Media library > Cloud**, and choose **Connect**.

Projects, templates, brand kits, folders, collections and all uploaded files go up, and later changes follow on their own. Connect a second computer to the same Sanity project to get the same library there.

- **Who can read it.** Records have ids that Sanity shows only with a token. Uploaded files are different: each has a long address that cannot be guessed, but anyone who has the address can open the file, [whatever the dataset setting](https://www.sanity.io/docs/content-lake/keeping-your-data-safe). Do not store files there that must stay secret.
- **The token** stays in the local server (`server/sanity.mjs`). It answers only to CANVIO on the same computer, has no sign-in, and must not be opened to a network.
- **Two computers, one project.** An open project waits for changes from elsewhere until it is closed. If it was changed in both places, both versions are kept.
- **Limits.** Large files go up in 32 MB parts, up to 200 parts. A single project whose content does not fit in one Sanity request (4 MB, compressed first) stays in the browser, and the Cloud page names it. Comments, activity and upload history are not copied. Check [your plan's limits](https://www.sanity.io/docs/content-lake/technical-limits).

In Sanity, each item is a `canvioRecord` with a readable `name` and `kind`, and `usesFiles` lists the files a project uses. Files are `canvioFile` documents. Do not edit these by hand.

To use another service, implement `CloudProvider` in `src/services/cloud/provider.ts`.

## Accounts, teams and live editing

A project stays in the browser until it is shared, moved to a team or put online. From then on the server keeps it, and each browser that opens it keeps a copy for working offline.

To put it on a server for other people, follow [DEPLOYMENT.md](docs/DEPLOYMENT.md). All settings are in [ENVIRONMENT.md](docs/ENVIRONMENT.md).

If someone forgets their password and email is not set up, make a link for them: `npm run reset-link -- name@example.com`.

### Who may do what

| Team role | Team projects | Also |
| --- | --- | --- |
| Owner | Everything | Billing details, deleting the team, handing it over |
| Administrator | Everything | Members, team files, brand kits and settings |
| Editor | Create and edit | Upload files |
| Commenter | View and comment | |
| Viewer | View | |

One project can differ from the role: share it with one person at another level, or limit it for the whole team. Links can be for viewing, commenting or editing, can end on a date, and can be turned off. Without an account a link only shows the project.

The server decides all of this in `server/workspace/access.mjs`, for each request and each live message. Hiding a button is only a courtesy. When access is removed, open windows are closed at once.

### How changes meet

- **Designs, animations and whiteboards** are one shared [Yjs](https://yjs.dev) document per project. Each property of each element merges on its own, so one person can move a shape while another recolours it. Edits made offline merge on return. If two people change the same property at the same moment, one value wins, the same one for everyone.
- **Spreadsheets** work the same way, cell by cell. Rows that somebody inserts do not move what another person is typing. Protected cells are checked on the server.
- **Documents, videos and emails** are edited by one person at a time while others watch. If someone edited offline meanwhile, both versions are kept.
- **Versions** are kept every 10 minutes of editing and when everyone has left: the latest 60, and all that you name. Going back to a version first keeps the present one.

### Backups

Everything the server keeps is in one folder, `.canvio-data` unless you choose another.

```
npm run backup                 # a checked copy in backups/, also while people work
npm run check-data             # looks for damage, changes nothing
npm run restore -- <folder>    # only into an empty data folder
```

Backups hold everyone's work and are not encrypted. Keep them safe.

### The simple relay

Designs that are not online can still be edited from two computers without accounts:

```
npm run collab
VITE_COLLAB_WS_URL=ws://localhost:4400 npm run dev
```

Send the `.canvio` file, and everyone who opens it joins. Here whole pages are sent and the latest edit wins. The relay has no sign-in, so keep it off the internet.

## AI service

AI requests go through the CANVIO server, which holds the address and key of the service. Set `CANVIO_AI_URL` and `CANVIO_AI_KEY`, and people who are signed in can use **Apps > AI assistant**. The service must follow the contract in [API.md](docs/API.md#ai-service).

Earlier releases kept an address and key in the browser. They are removed from there on the first start, so set them on the server instead.

## Where things are

```
src/editor/                  canvas, toolbar, side panels, layers, photo tools, export
src/features/studios/        the studios, their start pages and file import
src/features/video/          Video Studio
src/features/recording/      Recordings: screen, camera, voice and slides
src/features/documents/      Document Studio
src/features/sheets/         Sheets: engine, grid, charts, files, templates
src/features/email/          Email Studio: blocks, templates, checks, downloads
src/features/print/          Print: products, colours, check, previews, PDF
src/features/interactive/    Interactive: actions, questions, templates, preview, publishing, results
src/features/market/         Marketplace: finding, using, publishing, creator studio, reviewing
src/features/photos/         Photo Studio page. The tools are in src/editor/photo and src/editor/images
src/features/transfer/       sending elements and pages to another project
src/features/discover/       Elements library: search, suggestions, sources, saved lists, credits
src/features/library-admin/  looking after the shared collection
src/features/assets/         media library: search, folders, details, storage, cloud page
src/features/brand-kit/      brand kits and applying them
src/features/                templates, collage, infographic, animation, presentations, collaboration, ai
src/stores/                  app state (Zustand)
src/services/                storage, media, fonts, .canvio files, cloud sync
src/pages/, src/layouts/     dashboard
src/features/online/         shared projects: live document, presence, viewer, history, notices
src/features/social/         social media: composer, calendar, campaigns, numbers
src/features/account/, teams/  sign-in, profile, team pages
server/index.mjs             the built app and the workspace server on one address
server/workspace/            accounts, teams, access, sharing, live rooms, versions, notices
shared/sheets.mjs            how a spreadsheet becomes a shared document, used by both sides
shared/pages.mjs             how a design becomes a shared document, used by both sides
server/collab.mjs            simple relay without accounts
server/social/               planning and sending posts, one file per platform
server/email/                sending services and link check
server/print/                groundwork for print companies
shared/social.mjs            what each platform accepts, used by both sides
server/library/              outside libraries and the shared collection: keys, licences, limits
shared/words.mjs             related words for search
server/sanity.mjs            link to Sanity, holds the token
server/config.mjs, log.mjs, data.mjs   settings, log, backups
deploy/                      service and proxy examples
tests/unit, tests/e2e        tests
```

A page is plain JSON in Fabric.js object format, and images are stored as `asset:<id>` references. `EditorController` is the only code that changes the canvas. Panels call its methods, and it records history and saves.

To extend the editor:

- **A new object setting** goes in `CustomProps` (`src/types/index.ts`) and `CUSTOM_PROPS` (`src/editor/canvas/fabric.ts`), or it is lost on save. Keep it optional, because saved designs do not have it.
- **A new edit** is a method on `EditorController` that ends with `touch()`, which updates the screen, the history and the save. Unchanged objects are shared between history steps, so never modify stored page data in place.
- **A new studio** is one entry in `src/features/studios/studios.ts`. If it needs its own editor, add a `ProjectKind` and a lazy route in `src/App.tsx`, whose path starts with that kind. Keep the import lazy: the dashboard must not load an editor.
- **Whiteboard cards and ready-made boards** are in `src/editor/board/cards.ts`, and connectors in `connectors.ts` and `route.ts` beside it. A connector stores the ids of the elements it joins, so sessions and copies stay tied.
- **Infographic blocks** are in `src/features/infographic/blocks.ts`, and collage layouts in `src/features/collage/layouts.ts`.
- **A new source of pictures** is a `Provider` in `src/features/discover/providers/`, named once in `feed.ts`. If it needs a key, the request belongs in `server/library/`.
- **Categories and topics** of Elements are in `src/features/discover/categories.ts`, and own art in `src/editor/elements/art.ts`, `moreArt.ts` and `plusArt.ts`.
- **Shapes and frames** are in `src/editor/elements/shapes.ts`, photo grids in `insert.ts` beside it, and background patterns in `src/editor/background/patterns.ts`.

Add a template in `src/features/templates/library/` with the helpers in `dsl.ts`. Add an animation or transition in `src/features/animation/engine.ts`.

## Files and storage

A file has two parts: a record in `assets` (name, type, size, folder, tags, dates, owner, star) and its bytes in `files`, joined by `fileRef`. Designs hold only the asset id, so renaming, moving or tagging a file never touches a design, and a copy shares the bytes of the original. Each project lists the assets it uses in `media`, which is where "Used in" and the warnings before deleting come from.

`StorageAdapter` and `FileStore` in `src/services/storage.ts` are the only doors to the database. Libraries from before this split are upgraded when they are opened. Accepted file types are in `src/services/assets.ts`. To search by something other than words, such as what a picture shows, add an `AssetSearcher` in `src/features/assets/search.ts`.

## PowerPoint files

Text, shapes, lines and charts stay editable. Photos, illustrations and effects that PowerPoint does not have become separate pictures. Fonts are not embedded: PowerPoint uses its own copy, or a substitute if the computer does not have the font.

## Licences

The logo, illustrations and templates were made for this project. Fonts come from Fontsource and icons from Lucide, under their own open licences.

Finds from outside keep the licence of their maker. CANVIO only shows files whose licence allows use in any design: public domain, attribution, and the libraries' own free licences. Share-alike, non-commercial and no-derivatives files are left out. The licence is what the source states; check it before a large campaign. Photos of people and trademarks can carry other rights.
