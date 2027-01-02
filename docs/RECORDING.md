# Recordings

Record a browser tab, a window, a whole screen, a camera and a microphone. The result is an ordinary video project.

## Recording

1. Open **Recordings** in the menu and pick a layout: Screen only, Screen with camera, Picture in picture, Side by side, Camera only, Tutorial or Product demo.
2. Choose what to share. The browser asks each time, and CANVIO only receives what was picked.
3. Switch on the camera and the microphone if you want them. Nothing is opened before its button is pressed.
4. Press **Start recording**. Pause, resume, mute, stop and throw away are in the bar under the picture. Chrome and Edge can keep that bar on top of other windows.

Stopping the sharing from the browser's own bar also ends the recording and saves it.

## Recording a presentation

Pick **Record a presentation** on the Recordings page, or **File menu > Record while presenting** in a presentation.

- The slides are drawn by CANVIO itself, with their transitions and animations. No window is shared, so nothing else can get into the picture. Hidden slides are left out.
- Your notes and the next slide are shown beside the picture and are not recorded.
- Change slides with the arrow keys, the space bar, Page up and Page down, or a presenter remote.
- Every slide becomes a clip of its own. Under the finished recording each slide can be played by itself, or recorded again with **Record again**. The new take goes in its place, what comes after it moves along, and music keeps playing. **Use the old take** brings the earlier one back until you leave the page.
- The sound of a slide, such as a video or an audio player, is not recorded. Record the presentation as a browser tab when you need it.
- For an interactive project with working buttons, open its preview in another tab and record that tab.

## Editing

A recording opens in Video Studio. These tools were made for recordings:

| Tool | What it does |
| --- | --- |
| **Cut out a part** | Removes a stretch from every row and closes the gap. A locked row plays on. |
| **Add intro**, **Add outro** | A card of three seconds in the colour, font and logo of your brand kit |
| **Use as a watermark** | Puts a picture small in the corner for the whole video |
| **Sound only** in the download window | M4A or WAV |
| **Subtitles** in the download window | SRT or VTT |
| **Make from speech** | Sends the sound to the speech service of the server and adds its answer as subtitles. It is only there when a service is connected. See `/captions` in [API.md](API.md). |

## A page of its own

**Publish** in Video Studio, or right after recording, gives any video its own address. It works like [publishing an interactive project](INTERACTIVE.md#publishing), with the same four choices of who can open it.

| On the page | |
| --- | --- |
| Video | Made on your computer as MP4, in 1080p, 720p or 480p. It gets a lower bitrate when it would not fit otherwise |
| Subtitles | Sent beside the picture, so viewers can switch them off. They show in the player's style, not in yours |
| Parts | One for each recorded slide, to jump to |
| Picture before it plays | Any moment you choose |
| Description, speed and a download button | The button is only there when you allow it |

Without the button a video can still be recorded by whoever watches it.

**Results** shows visits, and how many of them started the video, saw a quarter, half and three quarters of it, and reached the end. Jumping ahead does not count as watching.

A changed description, title or subtitle is saved without making the video again. Other changes stay private until you publish them.

One page holds 400 MB. That is about 50 minutes in 1080p, 90 in 720p and 150 in 480p, with less detail the longer it gets. CANVIO says so before it starts when a video is too long.

## What is stored

| Part | Where |
| --- | --- |
| While recording | A piece every 3 seconds in the file store of this browser, and one record in `settings` |
| Afterwards | One file for the screen, one for the camera and one for a microphone without a camera, in the media library folder **Recordings** |
| The project | A video project of the category `recording` |

With a camera, the voice is in the camera's file, so lips and words cannot drift apart. In the project it still has a row of its own. The files begin a moment apart. The project cuts off everything before the last one started.

A browser writes recordings without a length or a table of contents. CANVIO adds both with mediabunny and copies picture and sound as they are, without encoding them again.

After a crash or a closed tab the pieces are listed under **Unfinished recordings**, where they can be saved or deleted. At most the last few seconds are lost. The Storage page counts them and never clears them as leftovers.

## Browsers

| | Screen | Sound of the computer | Camera and microphone |
| --- | --- | --- | --- |
| Chrome, Edge | Yes | Tabs, and the whole screen on Windows | Yes |
| Firefox | Yes | No | Yes |
| Safari on a Mac | Should work | No | Should work |
| Phones and tablets | No | No | Yes |

Chrome, Edge and Firefox were tested: record, save, publish and watch. Safari has the same functions, but could not be tested on Windows. Its engine for Windows cannot record, and CANVIO says so there.

The longest recording that was tested took 12 minutes, in Chrome. Memory did not grow, nothing was missing, and sound and picture were never more than 50 ms apart.

Recording needs an address that starts with `https`, or `localhost`.

Less background noise, no echo and even loudness are done by the browser while recording. They help against steady noise. CANVIO has no noise removal of its own. Blurring the background is only offered when the camera's own driver can do it.

## Privacy

- The camera, the microphone and the screen are let go as soon as a recording stops, is thrown away, or the page is left.
- Recordings stay in this browser until the project is shared, published or moved to a team.
- The server allows the camera, the microphone and screen sharing for CANVIO itself only. Published pages cannot use them.

## Code

`src/features/recording/`: `session.ts` holds the streams, the recorders and the clock. `pieces.ts` stores what was recorded so far. `finish.ts` makes the files and the project. `layouts.ts` works out where everything goes, for the live picture and for the project. `support.ts` knows what a browser can do. `deck.ts` draws the slides that are recorded, and notes when each one came on screen. `finish.ts` moves those moments to the exact picture in the file, so that no slide opens with a glimpse of the one before.

In `src/features/video/`: `ripple.ts` cuts parts out, puts parts in and swaps one for another. `ends.ts` makes the intro and outro. `soundOnly.ts` writes sound files, and `speech.ts` sends the sound to a speech service. `publishVideo.ts` and `VideoPublish.tsx` put a video on its page. The player that visitors get is `server/play/film.js`.

Tests: `recording.test.ts`, `ripple.test.ts`, `video-ends.test.ts`, `publish-video.test.ts` and `film-server.test.ts` in `tests/unit/`, and `recording.mjs`, `recording-safe.mjs`, `recording-slides.mjs`, `recording-publish.mjs` and `video-tools.mjs` in `tests/e2e/specs/`. They share a real tab and compare when it flashes and beeps with a made-up camera and microphone. The whole screen is never recorded in a test.
