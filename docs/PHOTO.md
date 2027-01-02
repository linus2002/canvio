# Photo Studio

Opens at `/photos`. Upload a photo, take one from the media library, or take the photos out of a design. Several photos become the pages of one project. A photo project is an ordinary design, so text, shapes, stickers, frames, brand colours, layers, versions, sharing and downloads all work in it. The tools are there for a photo in any other design too.

## What stays as it was

The photo you uploaded is never changed. There are two kinds of edit:

| Kind | Where it is kept | Going back |
| --- | --- | --- |
| Sliders, filters, effects, crop, blend modes, cut-outs | As numbers, or a grey mask, beside the photo in the design | Move the slider back, press **Reset all**, or bring parts back with a brush |
| Retouching, filling, adding room, enlarging | As a new picture in the library that remembers the one it came from | **Earlier versions** in the photo workspace, back to the original |

Undo and redo work in the design and inside the workspace. Work in the workspace is stored about a second after each change. If the browser closes in the middle, the design offers to carry on. What nobody came back for is deleted after 30 days.

## In the side panel

| Part | What is there |
| --- | --- |
| Filters | 61 filters in 14 groups, shown on your own photo, each with a strength |
| Light, colour, detail | Brightness, exposure, contrast, highlights, shadows, gamma, fade, saturation, vibrance, temperature, tint, hue, grayscale, sepia, sharpness, clarity. **Auto correct** sets the sliders from how the light and colours are spread. It is arithmetic, not AI |
| Angle | Straighten, vertical and horizontal perspective |
| Effects | Blur, Gaussian and motion blur, glow, duotone, colour and gradient over the photo, textures, vignette, grain, noise, bulge, swirl, waves, outline |
| Mixing | Opacity, blend modes, and clipping a layer to the one below |
| Crop | Free, fixed shapes, or typed in pixels |
| Every slider | Takes a typed number, and has a **Reset** once it is moved. **Hold to compare** shows the photo without edits |

## The photo workspace

| Tab | Tools |
| --- | --- |
| Select | Rectangle, ellipse, freehand, polygon, brush, by colour, and the main subject. New, add, take away and turn around. Soften, grow, shrink, smooth, and fit the edge to hair and fur. A selection can be cut out, removed, filled, or given sliders of its own on a new layer |
| Background | Remove it, correct the edge with brushes, and put a colour, a gradient, a picture or the blurred old background behind. The old background can become a layer with its own sliders |
| Retouch | Spot healing, removing things, clone stamp, red eyes, skin, teeth, eyes and wrinkles, each with size, strength and a soft edge. Nothing happens until you paint |
| Size | Room around the photo, filled from the photo, with a colour or left empty. Fewer or more pixels. Two or four times larger with more detail |
| History | Every step, and the earlier versions |

## What runs where

| Work | Where |
| --- | --- |
| Sliders, filters and effects | The graphics card, through WebGL. Without one, the same arithmetic in plain code |
| Healing, filling, edges, blurred backdrops | A worker in the browser, so the page stays usable. It can be stopped |
| Finding the subject | U2-Net (small version), on your computer |
| Enlarging | Real-ESRGAN general x4 v3, on your computer |
| Removing a busy background with more precision | Optional: the AI service behind `CANVIO_AI_URL`, if the server has one. See [API.md](API.md#ai-service). The button is not shown without it |

The two models are in `public/ai`, with their licences. They are fetched from your own server the first time they are needed (about 20 MB with the program that runs them), and **no photo leaves the computer** for them. A graphics card that does not answer within 25 seconds is left out until the page is loaded again, and the same model runs on the processor.

Removing objects and adding room copy pieces of the same photo. For new room, the subject model only makes sure that the subject is not copied, and the colours stay close to those at the edge. Neither draws anything new: they continue sky, walls, grass and sand well, and cannot invent a face or the rest of a building.

## Downloads

PNG, JPG, WebP and SVG, and the other formats of a design. Size, resolution (dpi), quality and a clear background can be set, and a title, an author and a copyright line can be written into PNG, JPG and WebP. What the camera wrote, such as the place and the time, is left out of every picture.

**Save a copy to your library** makes a picture of the photo as it looks now. **Use as background** does the same for the page behind your design. **Use in another project** puts it in a design, document, video or other project.

## Limits

- A photo of more than 4,096 pixels on its longest side is made smaller when you upload it, so keep the file of your camera. Retouching works on up to 24 megapixels.
- The small subject model is good with one clear subject. Crowds, glass and fine hair need the brushes or **Refine hair and fine detail**.
- Enlarging without a graphics card takes minutes. It draws likely detail, and cannot bring back what was never in the photo.
- A large removed area or new room is filled on a smaller copy, so it can look softer than its surroundings. Much new room can take half a minute.
- Raw files of cameras (CR3, NEF, DNG) are not opened. Export them as JPG or PNG first.

## For developers

| Path | What is in it |
| --- | --- |
| `src/features/photos` | The page |
| `src/editor/images` | Filters, effects, textures, cuts, blend modes. Each filter has a shader and the same arithmetic in plain code; keep the two in step |
| `src/editor/photo` | The workspace: `lab.ts` (steps and tools), `masks.ts` (selections), `retouch.ts` (healing and filling), `models.ts` (both models), `worker.ts` and `jobs.ts` (background work), `kept.ts` (interrupted work) |
| `src/features/templates/library/photo.ts` | The photo templates |

- **A new filter** is a line in `looks.ts`. Never change the values of an old one, because saved projects hold only its name.
- **A new model** is a function in `models.ts` and a job in `worker.ts`. Put its licence next to it.
- Checked by `photo.test.ts`, `details.test.ts` and the browser tests `photo`, `photo-lab`, `photo-size`, `photo-work` and `photo-card`.
