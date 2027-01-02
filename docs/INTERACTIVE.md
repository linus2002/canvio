# Interactive

The Interactive page (`/interactive`) starts projects that people click through: presentations, infographics, stories for phones, quizzes, forms and lessons. They are ordinary designs, edited in the ordinary editor. Any design can become one with **File menu > Make interactive**.

The code is in `src/features/interactive`. The player, `shared/player.mjs`, has no dependencies and is the same in the preview, on published pages and in downloads, so what you test is what people get.

## How it is built

| Part | Does |
| --- | --- |
| `src/types/play.ts`, `shared/play.mjs` | The shape of everything below, and the settings of a project |
| `starts.ts`, `kits.ts`, `pieces.ts` | Starting a project, and ready-made pieces |
| `templates.ts`, `TemplateShelf.tsx` | Ready-made projects, and finding, trying and using them |
| `deeds.ts`, `InteractInspector.tsx` | What an element does, and choosing it |
| `ask.ts`, `AskInspector.tsx` | Questions and the other blocks, and their settings |
| `block.ts`, `sheet.ts` | Draws a block on the canvas, in pictures and in PDFs |
| `compile.ts` | Turns the pages into what the player needs: one picture per element, its words, its movement and its actions |
| `PlayDialog.tsx`, `exportHtml.ts` | The preview, and the download |
| `online.ts`, `PublishDialog.tsx`, `ResultsPage.tsx` | Publishing and the results |
| `shared/show.mjs` | Builds what was published again, field by field |
| `server/play` | The published page, the answers and the counts |

**Storage.** Actions (`act`), `startHidden` and blocks (`block`) are part of an element. A popup is a page with `popup`. Sections are a name on a page. Settings of the whole project are in `play`. So saving, undo, versions, copies and live editing treat them like everything else.

## Templates

There are 13 templates, one for each kind: business presentations, quizzes, product demonstrations, infographics, company profiles, training, online learning, events, product catalogs, portfolios, surveys, assessments and marketing. Each is a whole project whose buttons, paths, popups, questions and results work. The play button tries one without making a project, and the heart keeps it under **Your favorites**.

A template is a function in `templates.ts` that builds its pages, with new ids each time. `tests/unit/play-templates.test.ts` refuses one with a button that leads nowhere, a page nobody can reach or a drawing that does not exist.

## Actions

| When | What |
| --- | --- |
| Clicked, pointed at, its page opens, the project starts, its animation ends, its question is answered right or wrong | Next, previous, first or last seen page, a page, a section, a link, show, hide, show or hide, play a sound or video, start or stop an animation, a tooltip, a popup, a larger view, close, start again |

Everything is data. No field runs as code, and links can only be `https:`, `http:`, `mailto:` or `tel:`.

## Questions and learning

Eleven types: one answer, several answers, dropdown, short text, long text, number, email, date, blanks, pairs and order. True or false, yes or no, and choosing a picture are ready-made versions of these. A twelfth asks for files and only works on a published page.

A question can count for points, accept other wordings, say at once whether an answer is right, explain it, mix its choices, and depend on an earlier answer. The project has a passing score, a time limit, and can mix its pages with questions. A result block ends it.

Lessons also have flashcards, folding panels, numbers that count up, bars that grow, and a list of what is done.

## Publishing

**Publish** in the editor puts the project on the server and gives it an address, `/p/` and 16 random characters. Later changes stay private until you publish again.

| Who can open it | |
| --- | --- |
| Anyone with the link | Search engines are asked to stay away |
| Public | Search engines may list it |
| With a password | The password is asked first. Changing it shuts out everyone who used the old one |
| Only people of the project | They sign in to CANVIO. It cannot be shown inside other sites |

Publishing, settings and deleting answers need full access to the project. Reading results needs editing rights.

Videos can have a page too, see [RECORDING.md](RECORDING.md#a-page-of-its-own).

Other people can only reach the page when CANVIO runs at a public address, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Review

An online project can be sent to people for review, from **File menu > Review** or from the Publish window. Whoever may comment on it can try it and approve it or ask for changes. Who asked cannot approve it while there is someone else who can. Any change to the project takes an approval back. The Publish window shows the state, but publishing does not wait for an approval.

People who may only look or comment get the same player with **Try it**, both in the project and behind a share link. What they fill in there is not sent.

## Answers

- The server marks them. It builds the questions from what was published and does not believe points, or a missing required answer, that a browser sends.
- Right answers are left out of the page when a question does not say at once how it went. **A question with feedback at once has its answer in the page**, where somebody who looks for it can find it. Use feedback at the end for a real test.
- The time limit is kept by the browser. Treat it as a help, and not as proof.
- Answers are stored encrypted. The server can read them, so they are protected if the database leaks, but not from who runs the server.
- They are deleted after 30, 90, 180 (the default) or 365 days, or kept until you delete them.
- People get a reference such as `K7QP-2MXD`. Find an answer by it in the results to delete it.
- You can ask for agreement first, with a note of your own. CANVIO does not decide whether the note is enough for the law that applies to you.

## What is counted

Visits, pages that were opened, things that were pressed, whether somebody reached the end and answered, and the kind of screen. There are no cookies, and no internet address is stored. Visitors of one day are told apart by a code made with a key that changes daily and is never written down, so the same person counts again the next day. Browsers that ask not to be tracked only count as a visit. Counting can be turned off. Counts are deleted after 400 days.

## Downloads

| File | What works |
| --- | --- |
| Web page (one HTML file) | Everything except collecting answers and files. Works without internet, apart from YouTube and Vimeo |
| Website (ZIP) | The same, with pictures and sound as separate files |
| PDF, pictures, PowerPoint | The look only. Nothing in them can be clicked through |

In a download the right answers are part of the file.

## Limits

| What | Limit |
| --- | --- |
| A published project | 12 MB of pages, and 400 MB of pictures, sound and video |
| Answers | 50,000 per project. The summary reads the newest 5,000 |
| Files with an answer | 5 per question, 10 MB each, 1 GB per project. Pictures, PDF, sound, video and Office files |
| Password | 20 tries in 10 minutes per address |

- Elements are shown as pictures, so they stay as you made them, but letters do not flow into new lines on a small screen. Pages for phones should be tall. Words are read out by screen readers.
- Maps are pictures with buttons on them. They are not maps that can be moved.
- Videos over 64 MB are sent again each time you publish.
