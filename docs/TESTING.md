# Testing

```
npm run typecheck
npm run lint
npm test                             # unit and server tests, no browser needed
npm run test:e2e                     # drives the app in Chrome
npm run test:e2e -- video            # only files whose name contains "video"
npm run build
npm run test:journey -- chrome       # one complete journey on the built app
npm run test:journey -- edge exports # the same, plus every export format
```

`npm run test:e2e` starts its own development server and uses a data folder of its own. To use one that is already running, set `E2E_URL`. The tests need Chrome. If it is not in the usual place, set `CHROME_PATH`. On a computer with little memory, run a few files at a time. On a slow one, `E2E_PATIENCE=3` waits three times as long before a step fails.

The journey runs in `chrome`, `edge`, `firefox` and `webkit`. The last two need a download first: `npx playwright-core install firefox webkit`.

## What there is

| Tests | Cover |
| --- | --- |
| `tests/unit` | Pages, history, templates, text, timeline, documents, media library, saving to the cloud, and error reports |
| `workspace*.test.ts`, `shared.test.ts` | The server through its front door: accounts, roles, sharing, files, live editing, versions |
| `unstable.test.ts` | Three people editing at once while their connections keep breaking. All must end with the same design, and so must the disk |
| `production.test.ts` | Broken requests, uploads that stop and continue, AI failures, settings, logs, headers, clean-up, backups, and what the development server gives away |
| `discover.test.ts` | Search ranking, suggestions, history, licences, credits, sounds, page layout, and the server's side of the library |
| `collection.test.ts` | Reading phrases, filters per kind, long lists, other colours, saved things on two computers, rights and refusals in the shared collection, 5,000 elements, and data from before it |
| `sheets*.test.ts` | The formula engine against answers from Microsoft Excel, editing, Excel and CSV files, templates, linked charts, and several people in one spreadsheet |
| `social*.test.ts` | Logins, sending, refusals, lost answers, restarts, time zones, repeating, approval, numbers, reports |
| `email*.test.ts` | The HTML of emails, fields for each service, checks, templates, unsafe text, downloads, sending services, link check, review and rights |
| `print*.test.ts` | Sizes, units, colours, the PDF writer, the check, templates, and orders at a stand-in for a print company |
| `interactive.test.ts`, `play*.test.ts` | Actions, questions and points, templates, what a published page may hold, answers, privacy, counts and rights |
| `recording.test.ts`, `ripple.test.ts`, `video-ends.test.ts`, `publish-video.test.ts`, `film-server.test.ts` | Layouts, pieces, cutting, intros, subtitles and sizes, and videos on a page of their own |
| `photo.test.ts`, `details.test.ts` | Selections, healing, filling, retouching brushes, cut-outs, earlier versions, and what picture files say about themselves |
| `timeline.test.ts`, `movie.test.ts`, `file-options.test.ts`, `video-*.test.ts` | The arithmetic of the timeline, tracks, movement and speed, masks and green screens, sound levels, lining up, download options, and templates, places and frames |
| `market*.test.ts` | What a shared copy may hold, approval, versions, access, licences, search, reviews, claims, reviewers, 5,000 resources, and orders and payouts at a stand-in for a payment service |
| `tests/e2e/specs` | 69 files that use the app like a person. They export real files and check what is in them |
| `tests/e2e/journey.mjs` | The built app on the real server: register, create, edit, upload, refresh, reopen, export, team, invite, edit together, comment, publish a form and get an answer, record a made-up camera, publish it and watch it, share the design in the marketplace and use it from another account, AI, sign out |

The Sanity, AI, sign-in, picture, social and email services are stand-ins that run on your computer. No test uses the internet.

## Exports

Checked by `exports`, `fidelity`, `animation`, `document`, `email`, `infographic`, `media`, `print` and everything that starts with `video`, by opening the finished files:

| Format | Checked | Known limits |
| --- | --- | --- |
| PNG, JPG, WebP | Size, resolution, colours, transparency, page choice, title, author and copyright, and that nothing of the camera is left | JPG has no transparency. Safari may not make WebP, and CANVIO says so |
| SVG | Text, pictures, fonts | |
| PDF | Page count, size and order | Design pages are pictures, so text cannot be selected. Text in PDFs from Document Studio can |
| PPTX | Text, shapes, positions, notes, order | Photos and effects become pictures. Fonts are not included |
| DOCX | Styles, tables, lists, links, pictures | Word may break pages in other places |
| XLSX | Values, formulas, formats, rules, charts and widths, by opening it again and, by hand, in Excel 16 | See [SHEETS.md](SHEETS.md#excel-files) |
| CSV | Values, separators, special characters | Values only, one sheet |
| HTML, ZIP, EML of emails | Tables, styles, pictures, links, fields, widths from 320 to 1,200 pixels in Chrome | Mailbox programs differ, see [EMAIL.md](EMAIL.md#what-mailboxes-do-with-it) |
| Print PDF | Boxes, marks, inks, spot plates, fonts, page order, and how it looks in two other PDF readers | Not certified as PDF/X, see [PRINT.md](PRINT.md#limits) |
| HTML, ZIP of interactive projects | Opened without CANVIO: pages, actions, pictures, and that no other script runs | Answers are only collected on a published page |
| GIF | Size, frames, movement | 256 colours, no sound |
| M4A, WAV, SRT, VTT | Length, sound, channels, times and words | |
| MP4, WebM | Size, length, movement, codec, colours, sound at the right moment | 4K, H.265 and AV1 depend on the computer. | Not in browsers without WebCodecs video. CANVIO says so |

## Not covered

- Safari on a real Mac or iPhone. `webkit` is the same engine, built for Windows by the Playwright project.
- A Linux server, HTTPS, a proxy, and the files in `deploy/`
- Many people at once. The largest live test has three.
- Unsplash, Pexels, Pixabay and Openverse with real keys. The sources without a key were tried by hand, every topic of every category
- Real social platforms. `tests/platforms.mjs` stands in for them, written from their documentation
- Real accounts at Mailchimp, Brevo and SendGrid, which `tests/platforms.mjs` stands in for too, and emails in real mailboxes
- Print files on a real press, in Adobe Acrobat, or in a PDF/X validator, and any real print company
- Photos of real people. The photo tests use made-up pictures, so judge the subject model and the retouching brushes on your own photos
- Recording a real screen, camera and microphone. A real browser tab is recorded, next to a made-up camera and microphone, because a test must not film anybody
- Published pages on a public address, inside another website, or with many visitors at once
- A real payment service, and a marketplace with many visitors at once
- Real services for AI, email, Google sign-in, Sanity and monitoring
- Single React components on their own. They are tested through the app.
- An outside security review
