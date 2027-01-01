# Elements library

Everything under **Elements** in the editors and under **Media library > Explore**: where it comes from, how it is found, and how to look after the shared collection.

## Sources

| Source | Gives | Licence | Needs |
| --- | --- | --- | --- |
| CANVIO | Graphics, illustrations, shapes, stickers, frames, backgrounds, charts, diagrams, mockups, sound effects | Made for CANVIO | Nothing |
| Lucide | Interface icons | ISC | Nothing |
| Iconify | Icons, flat and gradient drawings, stickers, flags, brand icons | Only collections that allow use in any design. Shown per drawing | Internet |
| Fluent 3D | Over a thousand 3D pictures by Microsoft | MIT | Internet |
| Wikimedia Commons | Photos, films, recordings, drawings, backgrounds | Public domain, CC0 and CC BY. Share-alike and non-commercial files are left out | Internet |
| ambientCG | Paper, fabric, marble, concrete, wood and other materials | CC0 | Internet |
| NASA | Photos and films of space, Earth and science | NASA asks to be named and not to be shown as endorsing you | Internet |
| DiceBear | Drawn characters | Shown per style | Internet |
| Unsplash | Photos | Unsplash licence | `CANVIO_UNSPLASH_KEY` |
| Pexels | Photos, films | Pexels licence | `CANVIO_PEXELS_KEY` |
| Pixabay | Photos, drawings, films | Pixabay licence | `CANVIO_PIXABAY_KEY` |
| Openverse | Openly licensed photos and sounds | Shown per file | `CANVIO_OPENVERSE_ID` and `CANVIO_OPENVERSE_SECRET` |
| CANVIO collection | What the people who run your server add | What they fill in | An administrator, see below |
| Your uploads | Your own files | Yours | Nothing |

Keys are free to request and go in `.env.local`. They stay on the server. Restart CANVIO after adding one. A source without its key is not offered.

A source is only asked for kinds it really has, and only in an order it can really give. If one fails, the others still show their results, and the message has **Try again**.

**Left out on purpose:** the Art Institute of Chicago (refuses automated requests), Google's moving emoji (licence for these files not confirmed) and Openclipart (no working service).

## Searching

- A phrase is read for its meaning. "Blue abstract background" looks for backgrounds about *abstract* in blue. The panel says how it was read, and **Search the exact words** does it word for word.
- Results also cover related words and forgive typing mistakes. This works from CANVIO's own word list (`shared/words.mjs`), not from an AI service.
- Filters fit the kind: length for films and sounds, outline or filled and collection for icons, people or no people for photos.
- *People* and *plain background* are judged from the words that come with a photo, since nothing looks at the picture.
- Topics under Photos start with pictures that reviewers on Wikimedia Commons approved, and go on with the others.

## Saved things

**Saved** holds favourites and your own lists. **For you** holds what you used last, things like it, and what is used most on this server. Signed in, both follow your account to other computers. Two computers are joined, not overwritten: the later change to the same thing wins.

The server counts how often an element is used per day, without saying by whom. Your own uploads are never counted.

## Colours

Drawings made of plain colours can be recoloured in their details before they are added, and part by part afterwards. Photos and drawings that stay one picture show no colour controls.

## The shared collection

An administrator can add elements for everybody who uses the server. Make somebody one on the server itself:

```
npm run admin -- name@example.com
npm run admin -- name@example.com off
```

They then find **Media library > Explore > Manage the shared collection**:

- **Elements:** add files, edit name, category, search words, maker, licence and plan, feature on the first page, hide, delete, and accept what others suggested.
- **Libraries:** see whether each source answers, check it, and switch it off for everybody.
- **Failed files:** what was refused, and why.

Other people see **Suggest an element**. Nobody else sees a suggestion until it is accepted. A licence has to be filled in for every element.

**Plans.** An element can be marked free, premium, subscription or individually licensed. This is a label and a filter only. Nothing is sold, so everybody can use everything.

## Adding a source

Write a `Provider` in `src/features/discover/providers/` and name it in `feed.ts`, or, if it goes through the server, add it to `server/library/open.mjs` or `stock.mjs`. State the licence for each item. Leave out what may not be used in any design.
