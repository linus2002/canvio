# Sheets

The code is in `src/features/sheets`, and what browser and server share is in `shared/sheets.mjs`.

## How it is built

| Part | Does |
| --- | --- |
| `shared/sheets.mjs` | The spreadsheet as a [Yjs](https://yjs.dev) document, limits, and checks of what comes in |
| `engine/` | Formulas, values and number formats. Knows nothing about the screen or storage |
| `model.ts` | Ties document and engine together: one change goes in, all affected cells come out |
| `session.ts`, `commands.ts`, `keys.ts`, `typing.ts` | Selection, actions, keyboard, writing formulas |
| `Grid.tsx`, `paint.ts` | The cells, drawn on one canvas |
| `book.ts` | Opening, saving, recovery, and the live connection |
| `files/` | XLSX, CSV and PDF |
| `links.ts`, `send.ts`, `bulk/` | Use in other projects |
| `templates/` | The 14 templates |

**Storage.** Each sheet holds separate maps for cells, formats, sizes, merged cells, rules and charts. Rows and columns have an id that never changes. A cell is found by those two ids, and formulas store ids as well, so inserting or deleting rows changes no other cell. The same document is used with and without an account.

**Drawing.** Only the visible cells are drawn, on a canvas. There is no element per cell.

## Formulas

A formula is split into tokens, read into a tree and worked out from that tree. Each cell knows what it reads. After a change only the cells that depend on it are worked out again, in the right order. Cells that depend on themselves show `#CIRC!`.

There are 128 functions. **Functions** in the formula bar lists them with an explanation. To add one, add a `def` in `engine/functions.ts`.

The engine is tested against answers that Microsoft Excel 16 gave for the same formulas (`tests/unit/sheets/excel.json`). Where CANVIO differs on purpose, the reason is written in `sheets-excel.test.ts`:

- `MOD(1,0.1)` and `MROUND(6.05,0.1)` have no rounding error.
- `VALUE("$1,000")` knows all currencies.
- One formula fills one cell. Results that would spill over several cells are not supported.
- Dates before 1 March 1900 follow the calendar.

## Excel files

| Comes in and goes out | Left out or changed, with a note when the file is opened |
| --- | --- |
| Values, formulas, sheets, hidden and frozen rows and columns, sizes, merged cells | Formulas with functions CANVIO does not have keep their last value |
| Fonts, colours, borders, alignment, number formats | Text with several formats in one cell gets one |
| Column, bar, line, area, pie, doughnut, scatter, radar and combined charts | Other charts, pictures and shapes |
| Conditional formatting, dropdowns and data rules, one filter per sheet | Kinds that CANVIO does not have |
| | Pivot tables keep their values. Macros, comments and sheet protection are left out |

Files made by CANVIO were opened in Excel 16 on Windows: the 14 templates had the same values in all 1,516 cells. Files from other programs, and Excel on a Mac, were not tried. The old `.xls` format is not read.

## Charts in other projects

A chart that is sent to a design or document keeps a note of where it came from, and a copy of its numbers. It can be updated when the spreadsheet has changed, and still shows when the spreadsheet is gone. Changes to its look are kept. Cells become a picture in a design and a table in a document. Those do not follow the spreadsheet.

## Limits

| What | Limit |
| --- | --- |
| Rows, columns | 100,000 and 702 (ZZ) in a sheet |
| Sheets | 100 |
| Filled cells | 500,000 in all sheets together |
| Text in a cell, formula | 32,767 and 8,192 characters |
| Pages in a PDF | 1,000 |
| **Fill a design from rows** | 200 rows, 400 pages. Texts only, not pictures |

- Formulas are worked out in the page, not in a worker. Long work is done in turns, so the page stays usable. With 100,000 filled cells a change took about 0.1 to 0.2 seconds on the computer it was tested on. A file with very many dependent formulas takes longer.
- A spreadsheet is loaded as a whole. Only the sheet you look at is drawn.
- Without an account there is no version history.
- If two people change the same cell at the same moment, one of the two values stays, the same one for everyone.
- When a tab is closed right after a change to a very large spreadsheet, that last change can be lost if the browser stops the save.
