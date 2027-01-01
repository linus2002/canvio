# Print

The Print page (`/print`) starts designs for paper: 25 products in real sizes, and 29 templates. They are ordinary designs, edited in the ordinary editor, with print settings added. Any design can be given print settings in the **Print** panel.

The code is in `src/features/print`, with `shared/print.mjs` for what both sides must agree on, and `server/print` for print companies.

## How it is built

| Part | Does |
| --- | --- |
| `products.ts`, `setup.ts` | The products with their sizes, bleed, folds and colours, and starting a design from one |
| `units.ts`, `geometry.ts` | Millimetres, centimetres, inches and pixels. Trim, bleed, safe area, folds and spine |
| `PrintPanel.tsx`, `InkList.tsx` | The settings in the editor, and what each colour becomes on paper |
| `RulerGuides.tsx` | Guides that are dragged out of the rulers |
| `engine.ts`, `color.ts`, `inks.ts`, `lcms/` | Colours through Little CMS, compiled to WebAssembly |
| `worker.ts` | Turns pictures into inks, away from the page so that the editor stays usable |
| `inspect.ts`, `preflight.ts`, `fixes.ts` | Measures the pages, finds problems, and repairs those that can be repaired |
| `Preview.tsx`, `PrintDialog.tsx` | Previews and downloads |
| `pdf/` | Writes the PDF: shapes as lines, letters as letters, photos in inks |
| `files.ts`, `density.ts` | PNG, JPG and SVG in their real size, and the package |

**Storage.** The settings are part of the design (`print`), so saving, undo, versions, copies and live editing treat them like everything else. Lengths are kept in millimetres, whatever unit is shown.

**The page is the finished size.** Bleed lies outside it. Changing the bleed never moves what is on the page.

## Colours

Designs are made in screen colours (RGB). CANVIO does not pretend that they are inks: the change happens when the PDF is made, and the panel shows the result for each colour beforehand.

| Setting | What it does |
| --- | --- |
| Colours in the file | **CMYK** turns everything into inks. **RGB** keeps screen colours, for print shops that prefer to do it themselves |
| Profile | The paper and press: FOGRA39 (coated), FOGRA47 (uncoated), GRACoL 2013 (coated, the Americas), or your printer's own `.icc` file |
| Black | Pure black ink for letters and lines. Large areas can get a richer black of C60 M40 Y40 K100 |
| Spot colours | A named ink for one colour, written as its own plate with a CMYK stand-in |

Colours that lose more than 6 steps (Delta E) are reported as duller on paper. What a screen shows of that is an estimate, because a screen cannot show ink.

The profiles that come with CANVIO may be passed on, see `public/profiles/README.txt`. Those of ECI may not, so add them yourself. An own profile must be for CMYK, up to 10 MB. It is kept in the media library.

## The check

**Print > Check** looks at every page that will be printed:

| Subject | Looks for |
| --- | --- |
| Pictures | Missing, too few dots for their size on paper, strongly compressed |
| Fonts | Missing, or not allowed or not possible to put in a PDF |
| Edges | No bleed, artwork that stops too early, text that is cut off or close to the cut, things off the page |
| Folds and spine | Text that runs over them |
| Fine details | Text under 5 points, lines under a quarter of a point |
| Colours | Duller on paper, too much ink, small dark text in several inks, a missing profile |
| Parts that become pictures | Effects and drawings that cannot stay lines, see-through parts |
| Pages | Another size, empty, hidden, in the wrong order, a booklet that is not a multiple of four |

Many have a button that repairs them, and each can be undone. The report can be downloaded.

## Downloads

| File | What is in it |
| --- | --- |
| PDF | Trim, bleed and media boxes, the colour profile, fonts, lines as lines. Crop and registration marks, colour bars and page information if you want them. Booklets page by page or as sheets to fold |
| PNG, JPG | One picture per page, with its dots per inch written in the file. Screen colours |
| SVG | One drawing per page in its real size. Screen colours |
| Package | The PDF, a picture of every page, the pictures you used, the settings and the report. Fonts are named but not copied, because most may not be passed on |

### Limits

- **Not certified as PDF/X.** The files have the parts that PDF/X asks for, such as the boxes and the output profile, but no validator has confirmed them, so they do not carry the name.
- **Some letters become pictures:** letters with colour blends, scripts that join their letters (such as Arabic), and fonts that are variable, have CFF outlines or may not be embedded.
- **Shadows and effects are pictures** too. Effects have the sharpness you asked for, and at least 150 dpi. Shadows have up to 150 dpi, which is enough because they are soft.
- **Transparency is kept.** It is not flattened.
- **Very large pages** get pictures with fewer dots, because browsers cannot make pictures beyond 16,000 dots on a side or 180 million in all. The dialog says which sharpness was reached.
- **Guides, folds and the safe area** are never in a file.

Ask your print shop which profile and bleed they want, and look at a proof before a large run.

## Print companies

CANVIO cannot order prints. No company is connected, so the app shows no way to order, no prices and no delivery times.

The server is ready for one. `server/print/providers.mjs` says what a company must be able to do: list its products, give a real price, take an order, and say how far it is. To add one, write that object and name it in `ALL`. The screens for ordering still have to be made, with the first company.

These rules are built in already:

- Prices, delivery times and order numbers only come from the company.
- An order needs the exact price that the person saw. If it changed, they have to look again.
- CANVIO never takes money or card details. The company bills its customer, or has its own page to pay.
- If an answer got lost, the order is marked as uncertain and never sent again by itself.
- Addresses are encrypted, never sent back to a browser, and deleted 30 days after the order ended.

This part is tested with a stand-in only.
