# Recordings

Record a browser tab, a window, a whole screen, a camera and a microphone. The result is an ordinary video project.

## Recording

1. Open **Recordings** in the menu and pick a layout: Screen only, Screen with camera, Picture in picture, Side by side, Camera only, Tutorial or Product demo.
2. Choose what to share. The browser asks each time, and CANVIO only receives what was picked.
3. Switch on the camera and the microphone if you want them. Nothing is opened before its button is pressed.
4. Press **Start recording**. Pause, resume, mute, stop and throw away are in the bar under the picture. Chrome and Edge can keep that bar on top of other windows.

Stopping the sharing from the browser's own bar also ends the recording and saves it.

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

Chrome and Firefox were tested. Safari has the same functions, but could not be tested on Windows.

Recording needs an address that starts with `https`, or `localhost`.

Less background noise, no echo and even loudness are done by the browser while recording. They help against steady noise. CANVIO has no noise removal of its own. Blurring the background is only offered when the camera's own driver can do it.

## Privacy

- The camera, the microphone and the screen are let go as soon as a recording stops, is thrown away, or the page is left.
- Recordings stay in this browser until the project is shared or moved to a team.
- The server allows the camera, the microphone and screen sharing for CANVIO itself only. Published pages cannot use them.

## Code

`src/features/recording/`: `session.ts` holds the streams, the recorders and the clock. `pieces.ts` stores what was recorded so far. `finish.ts` makes the files and the project. `layouts.ts` works out where everything goes, for the live picture and for the project. `support.ts` knows what a browser can do.

Tests: `tests/unit/recording.test.ts`, `tests/e2e/specs/recording.mjs` and `recording-safe.mjs`. They share a real tab and compare when it flashes and beeps with a made-up camera and microphone. The whole screen is never recorded in a test.
