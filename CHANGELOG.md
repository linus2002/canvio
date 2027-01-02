# Changelog

## 0.18.0: Video Studio

### Added
- A page for videos (`/videos`), with drafts, published and starred ones, folders, and 15 templates with places for your own footage.
- Six frame shapes and sizes of your own. What is on top moves and shrinks along, so it stays in view.
- Movement between places you choose, speed that changes along the way, reverse, freeze frame, masks, and pictures in a corner.
- The filters, colours and effects of Photo Studio on clips, and a green screen with a film, a picture or a colour behind it.
- Blur as a transition, sides for transitions, callouts, animated text and rolling credits.
- Volume lines, music that makes room for voices, voice-over, sound on its own row, and lining up two recordings by what can be heard.
- A list to edit subtitles in, several languages, and reading SRT and VTT files.
- MOV, MKV, M4V, TS, AAC, FLAC, OGG and OPUS files, and moving GIF and WebP files. Files that cannot be opened say why, and what to do.
- Downloads up to 4K, with a bitrate and codecs, the last ten downloads, and an offer to carry on with a download that was cut off.
- Light copies of large videos for a smoother preview.
- Charts and tables from Sheets in a video, and a picture of a video in an email.

### Changed
- Things on the timeline also snap to the marks of the ruler.

### Fixed
- Reversed clips went silent partway.
- The best quality asked for a sound rate that Windows refuses, so the download failed.
- Mixing several sounds could clip.
- The preview could stay empty after a clip was added. It now starts the film again by itself.

## 0.17.0: Photo Studio

### Added
- Photo Studio (`/photos`): start from an upload, the library or the photos of a design, with recent and starred projects, folders and 12 photo templates.
- 61 filters in 14 groups, shown on your own photo, with a strength. New sliders for vibrance, gamma, fade, hue and clarity, and 21 effects, from motion blur to light leaks.
- Straighten, perspective, typed crops, 16 blend modes, and clipping a layer to the one below.
- A photo workspace: background removal by a model on your own computer, new backgrounds, selections, healing, removing things, clone stamp, and brushes for red eyes, skin, teeth, eyes and wrinkles.
- Room around a photo, filled from the photo itself. Fewer or more pixels, and enlarging 2 or 4 times with a model on your own computer.
- Every earlier version of a retouched photo, back to the original. Work that was interrupted is offered again.
- WebP downloads, a resolution in dpi, and a title, author and copyright line in PNG, JPG and WebP.
- Save an edited photo to the library, or use it in another project.

### Changed
- Dropdowns have one arrow everywhere, at the same distance from the edge.
- Rows that run off the side have arrows instead of a scrollbar.
- Pictures you download no longer carry what the camera wrote, such as the place.

### Fixed
- Escape in a number field put the typed value in. Now it leaves the old one.
- Using an edited photo as the page background took the photo without its edits.

## 0.16.0: Marketplace

### Added
- Marketplace (`/market`): featured, trending, popular, new and recommended resources, 21 categories, collections, and a search with suggestions, filters and sorting that forgives typing mistakes.
- Share any project as a template that others can edit, or pictures, sounds, videos, fonts and other files. Others get a copy, and your project stays private.
- A reviewer looks at everything before others can see it, and can approve it, ask for changes or turn it down with a reason. New versions go the same way.
- Creator pages and a creator studio with resources, numbers, reviews, followers, collections and earnings. Follow creators and hear of their new resources.
- Six licences, shown before you get something and kept as they were on that day, and a list of work by others with its own licence.
- Reviews by people who got the resource, with answers from its maker.
- Reports and copyright claims, with the maker's answer and a decision that is written down.
- A review desk for reviewers and administrators: waiting resources, reports, creators, collections, categories, reviewers and activity.
- Prices, offers, orders, earnings and payouts are ready for a payment service. None is connected, so nothing can be bought yet.

## 0.15.0: Recordings

### Added
- Recordings (`/recordings`, `/record`): a browser tab, a window or a whole screen, with your camera, your microphone and the sound of the computer where the browser allows it. Seven layouts, four shapes and any size.
- Screen, camera and voice are kept apart, so the camera can still be moved and a volume changed in Video Studio.
- Every three seconds are stored at once. A recording that was cut off by a crash or a closed tab can be saved afterwards.
- Rounded corners, a border and a shadow for clips, pictures and videos in Video Studio.
- Record while presenting: your slides with your camera and voice, and your notes beside them. Each slide is a clip of its own and can be recorded again.
- Video Studio: cut a part out of all rows at once, intros and outros from the brand kit, and a watermark for the whole video.
- Downloads of only the sound (M4A, WAV) and of subtitles (SRT, VTT).
- Publish any video on a page of its own, with subtitles people can switch off, parts to jump to, a password or a download button if you want them, and numbers that show how far people watched.
- Subtitles from speech, for servers with a speech service behind `/captions`.

### Changed
- Covers of videos show footage that was recorded in CANVIO.
- The browser tab says Canvio.
- A published project can be replaced by one of the same size. Before, the old files took up the room of the new ones.
- The server allows the camera, the microphone and screen sharing for CANVIO itself. Published pages still cannot use them.

### Fixed
- Firefox never finished saving a camera that was recorded without the microphone. A recorder that does not answer no longer holds up the saving.
- A video download or a published video no longer stops when the encoder of the graphics card refuses a picture. CANVIO starts over once without it, which is slower.
- Saving a long recording spent most of its time redrawing the progress bar.

## 0.14.0: Interactive

### Added
- Interactive projects (`/interactive`): presentations, infographics and stories that people click through. Any design can become one with **File menu > Make interactive**.
- Elements can do something when they are clicked or pointed at, when a page opens, when the project starts or after their animation: go to pages and sections, open links, show and hide things, open popups and tooltips, play sounds and videos, and start or stop animations.
- Ready-made buttons, side paths, information spots, cards and popups, and players for your own sound and video or one from YouTube and Vimeo.
- A preview at the size of a computer, tablet and phone, and a download as one web page or as files for a website.
- Questions in eleven types, with points, feedback, explanations, other wordings that count, questions that depend on an earlier answer, a passing score, a time limit, pages in a mixed order, and a result page that says what to look at again.
- Flashcards, folding panels, progress, numbers that count up and bars that grow, and ready-made starts for a quiz and a lesson.
- Publishing: a project gets a page of its own at an address nobody can guess. Open it to anyone with the link, the public, people with a password, or only the people of the project, and allow it inside other websites with a piece of code.
- Collected answers: marked on the server, stored encrypted, deleted after the time you choose, with an optional tick box for agreement and a last day. People get a reference to have their answers deleted with.
- Results for each project: visits, how many reached the end, scores, what was opened and pressed, a summary per question, every single answer, and a table to download. Visits are counted without cookies, names or internet addresses.
- A question that asks for files, and a ready-made start for a form in steps.
- 13 interactive templates, one for each kind from business presentations to marketing. Try one before using it, search them, and keep favourites.
- Pictures of their own for the quiz, form and lesson starts.
- Review of designs and interactive projects, as emails already had: ask people to look, and they approve or ask for changes. A later change takes the approval back. Publishing does not wait for it.
- People who may only look at or comment on an interactive project can try it, instead of seeing still pages.

### Changed
- The database gains the tables for published pages and their answers (step 9). Make a backup before updating, as always.

### Fixed
- On a built site, the browser did not show YouTube and Vimeo videos in the preview of an interactive project.

## 0.13.0: Print

### Added
- Print: a page with 25 products in real paper sizes, print settings in the editor (units, bleed, safe area, folds, guides, spine, inks) and a print-ready PDF with text as text, bleed, marks and CMYK colours.
- Print checks before a download: small pictures, missing bleed, text near the cut or on a fold, colours that ink cannot make, fonts, page order and more, most with a button that fixes them.
- Print previews: after the cut, with bleed, in estimated print colours, and as a folded, stapled, bound, boxed or two-sided piece.
- Print downloads as PNG, JPG and SVG in their real size, and a package with everything a print shop may ask for.
- 29 new print templates in real sizes, in ten groups: business, education, healthcare, restaurants, events, marketing, retail, personal use, packaging and publishing.
- Guides for print designs: drag one out of a ruler, move it with the mouse or the arrow keys, and things snap to it.
- Your printer's own colour profile (`.icc`, CMYK) for the PDF and the colour estimates.
- Version history shows print designs with their bleed edge, and the **Create a design** window leads to the Print page.
- Groundwork on the server for connecting a print company. None is connected, so CANVIO offers no ordering.
- A light and a dark theme, or the same as the device. Choose it at the bottom of the sidebar or in an editor's File menu. Designs, documents, cells and emails keep their own colours, and downloads do not change.

### Changed
- The database gains `print_orders` (step 8). Make a backup before updating, as always.
- The studios on the home page are two rows of wide cards with arrows. The sizes lost their scrollbar and have arrows too.

### Fixed
- A new name for a design could be lost when its page was closed straight after typing it.
- On a server built on Windows, the browser refused the two short start-up scripts, so the chosen theme came late and the opening animation did not play.
- On a slow connection, news that arrived while a page was still connecting, such as somebody joining a team, only showed after a reload.
- See-through photos with a shadow came out slightly too light in print PDFs.

## 0.12.0: Email

### Added
- Email Studio (`/emails`): emails built from 20 kinds of block, with typing in place, dragging, undo, blocks saved for reuse, and styles from your brand kit.
- 26 templates in 18 kinds, and quick starts for a newsletter, a promotion and an announcement.
- Preview at the width of a computer, tablet and phone, for a sample reader or people from a spreadsheet.
- Fields such as the first name, with a fallback, written the way Mailchimp, Brevo or SendGrid expects.
- **Check** finds missing descriptions, empty and broken links, weak contrast, small text, a missing unsubscribe link and mistakes in the HTML.
- Downloads: HTML, a ZIP with pictures, a test message, the pictures, and one finished email per person.
- Connections to Mailchimp, Brevo and SendGrid for templates and tests. CANVIO reports only what the service confirmed.
- Review of an email: ask people, approve, or ask for changes. A change takes the approval back.

### Changed
- Pages of designs can be sent to an email as pictures.
- The database gains `project_reviews` and `email_services` (step 7). Make a backup before updating, as always.

### Fixed
- The Share and History windows closed after **Put online** in documents and videos.

### Security
- Keys of sending services are encrypted and never reach the browser. The link check cannot reach addresses inside your network.

## 0.11.0: a larger library

### Added
- Elements has 183 topics in 13 categories, and new sources: 3D pictures from Fluent, materials from ambientCG, photos and films from NASA, characters from DiceBear, and Openverse with a free key.
- 67 new drawings, more mockups, tables, mind maps, lines and frames made for CANVIO.
- Phrases such as "blue abstract background" are read for their meaning. The panel says how, and can search the exact words instead.
- Filters that fit the kind, such as length for films and outline or filled for icons, and sorting by popularity, date and name.
- **For you** with things like what you used, what is popular here and what is new. **Saved** with favourites and lists of your own, which follow your account.
- Details show category, collection, plan and related elements. Drawings can be recoloured before they are added, and pictures can become the page background.
- **Media library > Explore** opens the same library outside the editors.
- A shared collection that administrators look after (`npm run admin`), with suggestions from others, a check of every library, and a list of refused files.

### Changed
- Long lists draw only what is near the screen.
- Photo topics start with pictures that reviewers on Wikimedia Commons approved.
- Backgrounds from Elements now fill the page instead of lying on it as a picture.
- The database gains the `library_` tables and `users.admin` (step 6). Make a backup before updating, as always.

### Fixed
- **Wide** and **Tall** found nothing on Wikimedia Commons, and neither did its backgrounds.
- Small drawings were shown far too small in the list.
- Wikimedia Commons is asked again by itself when it has no room for a moment.

### Security
- Uploaded drawings lose scripts, event handlers, embedded pages and outside links before they are stored.

## 0.10.0: Sheets

### Added
- Sheets, a spreadsheet editor of its own (`/sheets`): several sheets in one file, 128 functions, formats, merged cells, frozen, hidden and resized rows and columns, sorting, filters, find and replace, dropdowns and rules for what may go in, conditional formatting, tidying, and protected cells. See [SHEETS.md](docs/SHEETS.md).
- Nine kinds of chart that follow their numbers.
- Excel files (`.xlsx`) and CSV open and are saved, with formulas, formats, sheets and charts. What could not be taken over is listed when a file is opened. PDF, pictures and a web table as further downloads.
- 14 spreadsheet templates.
- Several people can edit one spreadsheet at the same time, with each other's selection, comments on cells, versions with a comparison, and a list of who changed what.
- Charts and cells can be used in designs, presentations, infographics and documents. Charts stay tied to the spreadsheet and can be updated.
- **Fill a design from rows** makes a page for every row, such as name cards.

### Changed
- The database gains the table `sheet_changes` (step 5). Make a backup before updating, as always.

### Fixed
- An edit made just before a tab was closed was missing, or came back later, when something was sent to that project, copied from it, or it was put online from the dashboard.
- A project that was renamed on the dashboard right after its tab was closed got its old name back.

### Security
- The server checks protected cells for every change, not only the page.

## 0.9.0: social media

### Added
- Social media, a new part of CANVIO: write a post once, fit it to each platform, plan it, and see how it did. For Facebook Pages, Instagram, TikTok, LinkedIn, Pinterest, YouTube and X, each with your own developer app. Not yet tried with the real platforms, see [SOCIAL.md](docs/SOCIAL.md).
- Designs and videos can be used in a post straight from the editor or the dashboard, and opened again from the post.
- A calendar by day, week and month, with dragging, repeating posts and time zones.
- Campaigns, drafts, saved hashtags and captions, labels, categories and post templates.
- Approval in several stages for teams, with comments, and a list of editors who may publish.
- Numbers from the platforms, comparisons, and reports as PDF and CSV. What a platform does not give is marked as not available.
- 20 templates for social media, sorted by platform and purpose.
- Notices about sent, failed and coming posts, connections that end, and approval.

### Changed
- The twelve studios on the home page are cards, each with its own 3D picture in its own colour. The pictures were made for CANVIO.
- **Start from a size** on the home page shows a 3D object for each of the twenty sizes, made for CANVIO.
- Sidebar, buttons, icons, search bars, fields and headings are smaller, so more fits on the screen.
- The database gains the social media tables (step 4). Make a backup before updating, as always.
- Changing `CANVIO_SECRET` now also means that social accounts have to be connected again.

### Fixed
- A search suggestion chosen with the arrow keys could change when more suggestions arrived.
- The chosen workspace was lost when the page was left right after choosing it, or when a second tab showed another one.

### Security
- Keys of social accounts are encrypted in the database and never reach a browser.

## 0.8.0: a larger library, and pages below each other

### Added
- Elements is now a library with twelve categories. It searches CANVIO's own art, Lucide, Iconify and Wikimedia Commons at once, and Unsplash, Pexels and Pixabay when the server has a key for them.
- Search with suggestions, recent searches, favourites, results by kind with counts, and filters that change what is found.
- Details for every find: maker, licence and source. The source stays with the element, and the download window lists the credits to publish.
- More art made for CANVIO: 3D and organic shapes, borders, dividers, textures, faces, characters, abstract graphics, moving stickers, mockups and 14 sound effects.
- More fonts, from the Google Fonts collection, in the font list.
- All pages of a design stand below each other in one workspace, each with its own toolbar, title, lock and size.
- An overview of all pages for ordering, naming, copying and deleting several at once.
- A side panel that can be made wider or put away.

### Changed
- The database gains a `searches` table (step 3). Make a backup before updating, as always.
- Pages that nobody has named go by their place, also after they are moved.

## 0.7.0: ready for a rehearsal

### Fixed
- An element added, moved or deleted in the moment a page was being redrawn could be lost, most often just after opening a shared design.
- Work done in the first moments after opening a shared design in a new browser, before the live connection was there, was thrown away while the status said "saved". It is now added once the connection is there, also after closing the tab.
- One malformed request to the live address could stop the server.
- `npm run dev` handed out the server's data folder, with its database and signing secret, to anyone who could reach it. Built releases (`npm start`, `npm run preview`) were never affected.
- An error in the toolbar or a side panel took the whole editor down. Now only that part stops.
- Uploads that were refused broke off without a reason.
- A document or video open in two tabs could be overwritten by the older tab. Its version is now kept as a second project.
- A save that failed was reported once and not repeated. Now it is retried, and the tab warns before it closes.
- Files could not be stored in private windows of browsers with Safari's engine.
- Some buttons in the video timeline and folder list lost keyboard focus after each use.

### Security
- AI requests go through the server. The key is no longer kept in the browser, and one saved there earlier is removed.
- Content-Security-Policy and other security headers on the built app.
- Files are checked by their content and, up to 64 MB, by their fingerprint.
- Sessions end 30 days after signing in, also when they are in use.
- The server checks its settings and does not start with unsafe ones.

### Added
- Uploads in parts that continue after a break.
- Backup, restore and data check commands.
- Structured log without secrets, error reports from browsers, and a health address.
- Daily clean-up of ended sessions, unfinished uploads and unused files.
- Daily limit, cancel and clear messages for AI requests.
- Tests for the built app in four browsers, for unstable connections and for reliability. A linter.
- Documentation, settings examples for each environment, and examples for a service and proxy.

### Changed
- **AI:** set `CANVIO_AI_URL` and `CANVIO_AI_KEY` on the server. The address typed into the app earlier is no longer used.
- The database gets two tables and ten indexes on the first start. Older releases cannot open it afterwards, so make a copy of `.canvio-data` before updating.
- Pages are compressed, and fonts for scripts that are not used are no longer downloaded.

## 0.5.0: working together
Accounts, teams, roles, sharing links, live editing, comments, notices, activity and version history, with a server and database of its own.

## 0.4.0: media library and brand kits
One library for all studios, with folders, tags, collections, trash and usage. Brand kits. Copies in Sanity.

## 0.3.0: creative suite
Presentation, video, document, animation, whiteboard, infographic and collage studios.

## 0.2.0: advanced editor
Layers, guides, text and photo tools, backgrounds, drawing, page settings.

## 0.1.0: first version
Dashboard, templates, design editor, saving in the browser, export.
