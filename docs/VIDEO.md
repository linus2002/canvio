# Video Studio

Opens at `/videos`, which has your videos, drafts, published and starred ones, folders and templates. A video opens at `/video/:id`. Recordings are videos too, see [RECORDING.md](RECORDING.md).

Your files are never changed. A project keeps what was done to them as numbers, and a reversed clip or a converted file is a new file in the library.

## Files

| Kind | Comes in as it is | Put into an MP4, WebM or sound file on the way in | Refused, with the way out |
| --- | --- | --- | --- |
| Video | MP4, WebM | MOV, M4V, MKV, TS | AVI, WMV, FLV, MPG, MPEG, VOB, 3GP, MTS and others: turn it into an MP4 first |
| Sound | MP3, WAV, M4A | AAC, FLAC, OGG, OPUS | WMA, AMR, AIFF, APE |
| Pictures | PNG, JPG, WebP, SVG, GIF. Moving GIF and WebP files move | | |

Picture and sound are copied as they are whenever the browser can play them. When it cannot play what is inside a file, CANVIO names the codec. Videos may be up to 500 MB each.

## The timeline

- One main track, where clips follow each other, and as many video, image, text, overlay and sound tracks as you like above and below it.
- Drag to move, drag the ends to trim, drag to another track. Things snap to each other and to the playhead, and otherwise to the marks of the ruler, which get finer as you zoom in. The magnet turns that off.
- Tracks can be locked, hidden, muted, renamed and reordered.
- The playhead moves by 1/30 of a second.

| Key | Does |
| --- | --- |
| Space | Play, pause |
| Left, Right | One frame. With Shift, one second |
| Home, End | Start, end |
| S | Split at the playhead |
| M | Mute |
| Ctrl + D | Duplicate |
| Delete | Delete |
| Ctrl + Z, Ctrl + Shift + Z | Undo, redo |

## Clips

| Tool | What it does |
| --- | --- |
| Shape and place | Crop, rotate, flip, size, place, rounded corners, border, shadow, opacity, and the four corners for a picture in a picture |
| Mask | Six shapes, with a soft edge, or turned inside out |
| Movement | Places, sizes, rotation and opacity at moments you choose, with ready-made camera moves |
| Speed | From 0.25 to 4 times. Or changing along the way, from 0.1 to 8 times |
| Reverse | Makes a copy that runs backwards, with its sound |
| Freeze, save a frame | Holds the picture, or puts it in the library as a PNG |
| Replace | Another file, with everything that was set |
| Transitions | Fade, dissolve, slide, push, wipe, zoom, blur, with a length, and a side where that makes sense |
| Colour | The filters and sliders of [Photo Studio](PHOTO.md), and effects such as vignette, grain, glow and duotone |
| Green screen | Takes out the colour you click, with how much, how soft, and how much of its glow to remove. Behind it: the track below, which can be a film, a picture, a blurred copy or a colour |

## Text and subtitles

Titles, lower thirds, callouts, labels, animated text and rolling credits, in every font of CANVIO and your own. Text can enter, leave and keep moving.

Subtitles can have several languages. They are typed in a list, moved together, styled together, read from SRT and VTT files, and saved as SRT and VTT. **Make from speech** is only there when the server has a speech service, see `/captions` in [API.md](API.md). CANVIO never makes up words.

## Sound

- Volume up to 200%, fades, and a volume line with points.
- **Make room for voices** turns music down while somebody speaks, and up again after.
- **Voice-over** records while the video plays. The microphone is only on during a take.
- **Put its sound on its own row** separates the sound of a film from its picture.
- **Line up by sound** moves one recording so that it fits another one of the same moment.
- Loud moments of the mix are turned down smoothly, so it does not clip.

## Templates and frames

15 templates have places for your own footage, for YouTube, Shorts, TikTok, Reels, Stories, Facebook, adverts, companies, events, lessons, tutorials, talks, memories, vlogs and cinema. Click a place, drop a file on it, or press **Add your media** and choose several at once. An empty place is never drawn in a download, only its colour.

The frame can be 16:9, 9:16, 1:1, 4:5, 3:4, 4:3, or typed. Changing it moves and resizes what is on top so it stays in view. Trying several and going back gives the first one again.

## Downloads

| Format | Choices |
| --- | --- |
| MP4, WebM | 480p, 720p, 1080p, 1440p, 4K. 24, 30 or 60 frames a second. Three qualities, or 1 to 80 megabits a second. Video and sound codec |
| GIF | Up to 720p, 10 to 25 frames a second |
| M4A, WAV | Only the sound |
| SRT, VTT | Only the subtitles |

- Only what this computer can make is offered. H.264 works nearly everywhere; H.265, AV1 and 4K depend on the browser and the graphics card.
- A download is made in a worker, with its progress and **Cancel**. You can keep editing.
- The last ten are listed under **Earlier downloads**, and can be kept in the media library.
- Closing the page ends a download. The next time you open the project it is offered again, from the start.

## Large films

**Light copies of large videos**, in the settings of the preview, makes a copy of up to 1,280 pixels of films that are larger than full HD or heavy to play. Only the preview uses it. Downloads use the film itself. The copies are kept in this browser, and **Storage** shows and deletes them.

## With the rest of CANVIO

- A chart or table of a spreadsheet can be sent to a video.
- The **Video** block of an email takes a picture from one of your videos, and its address when it is published.
- **Publish** gives a video its own page, see [RECORDING.md](RECORDING.md#a-page-of-its-own).
- Videos are also in the media library, brand kits, the marketplace and the social media planner.

## Limits

- There is no motion tracking, object tracking, stabilisation or switching between several cameras, and no way to separate a voice from music in one recording.
- Playing something faster raises its pitch, and slower lowers it.
- A voice-over is only in memory until you press **Finish**.
- **Line up by sound** uses the first ten minutes, and needs both at normal speed. It says so when it is not sure.
- One person edits a video at a time, and others watch.
- Browsers without WebCodecs video cannot make MP4 or WebM. CANVIO says so.

## For developers

| Path in `src/features/video` | What is in it |
| --- | --- |
| `store.ts`, `timeline.ts`, `rows.ts`, `clipTools.ts` | The project, its arithmetic, its rows, and the tools of a clip |
| `compositor.ts`, `grade.ts`, `keying.ts`, `mask.ts` | Draw one moment. The preview and the download use the same code |
| `player.ts` | The preview |
| `exportVideo.ts`, `exportWorker.ts`, `render.ts`, `able.ts` | Downloads, and what this computer can make. The encoder itself is in `src/editor/export` (`movie.ts`, `fileOptions.ts`) |
| `mixer.ts`, `loudness.ts`, `levels.ts`, `lineUp.ts`, `voice.ts` | Sound |
| `moves.ts`, `ramp.ts`, `reverse.ts` | Movement and speed |
| `convert.ts`, `lighten.ts`, `mediaJobs.ts`, `mediaWorker.ts` | Slow work on whole files |
| `outlines.ts`, `places.ts`, `adapt.ts` | Templates, filling places, other frames |

- **A new template** is an entry in `outlines.ts`. Every place needs a `hint`, which is what people read in it.
- **A new effect** belongs in `src/editor/images`, so photos have it too. It needs a shader and the same arithmetic in plain code.
- Files are read and written with Mediabunny and the browser's own codecs (WebCodecs). There is no FFmpeg, and no film is sent to a server to be edited.
- Checked by `timeline`, `movie`, `file-options`, `video-*` and `ripple` in `tests/unit`, and by the browser tests whose names start with `video`.
