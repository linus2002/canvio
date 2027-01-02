# Storage

There are two stores. Work that was never shared stays in the browser. Work that is shared, in a team or put online is also kept by the server.

## In the browser

IndexedDB, database `canvio`, version 2. `StorageAdapter` and `FileStore` in `src/services/storage.ts` are the only code that opens it.

| Kept | Where |
| --- | --- |
| Projects (name, size, folder, thumbnail) | `designs` |
| Project content as JSON | `contents` |
| File details (name, type, tags, folder, star) | `assets` |
| File bytes | `files` |
| Folders, collections, brand kits, comments, activity, upload history | their own collections |

- Designs hold only the id of a file. Renaming, moving or tagging a file never touches a design, and a copy of a file shares its bytes.
- Recent searches, favourites, lists and the panel width are small settings in `localStorage` (`canvio-discover`). Favourites and lists keep the facts of a find, not a copy of its file. Signed in, they are also kept on the server (`library_saved`).
- A find that is added is stored once as a file, with its source and licence. Editable drawings become part of the design instead.
- An edit is saved shortly after it is made. The newest state is also written to a draft when the page closes, and is recovered on the next visit.
- If a save fails, CANVIO says so, tries again after 3, 8, 20 and then every 60 seconds, and warns before the tab is closed.
- If a document or video is open in two tabs, the older tab cannot overwrite the newer one. Its version is kept as a second project, "... (from another tab)".
- Browsers may refuse to store more when the disk is full. CANVIO shows what the browser reports as available and never deletes files on its own.
- Some private windows cannot store files as blobs. CANVIO then stores plain bytes.

Clearing the site data deletes this store. **Save as .canvio file** makes a complete copy of one project.

## On the server

Everything is in `CANVIO_DATA_DIR`:

```
canvio.db          database, with -wal and -shm next to it while it runs
secret             signs links, unless CANVIO_SECRET is set
files/ab/abcd...   file bytes, named by their SHA-256
files/incoming/    uploads that are still arriving
```

| Kind | Where | How long |
| --- | --- | --- |
| File details | Database, `assets` | Until deleted |
| File bytes and thumbnails | `files/` | Until nothing points to them |
| Shared elements | Facts in the database, `library_items`. Files in `files/` | Until an administrator deletes them |
| Published interactive projects and videos | Pages in the database, `plays`. Pictures, sound and video in `files/` | Until the page or its project is deleted |
| Files sent with an answer | `files/`, listed in `play_uploads` | As long as the answer, which the owner of the project decides |
| Shared in the marketplace | Projects in the database, `market_versions`. Files and pictures in `files/` | Until the resource is deleted. A version that was replaced goes after 30 days |
| Unfinished photo work | In the browser only, one piece for each design | Until it is finished or left on purpose, and 30 days at most |
| Light copies of large videos | In the browser only, next to the film | Until they are deleted in Storage, or the film is |
| Unfinished uploads | `files/incoming/` | One day |
| Exports | Not stored on the server. They are made in the browser, and can be kept in the media library | |

### Uploads

1. Files up to 8 MB go in one request. Larger ones go in 8 MB parts, up to 500 MB.
2. After a break the browser asks how much has arrived and goes on from there, even after the tab was closed. An unfinished upload can be continued for one day.
3. The server looks at the first bytes and refuses a file whose content does not match its type.
4. The browser sends a SHA-256 fingerprint for files up to 64 MB, and the server refuses a file that was damaged on the way. Larger files have no such check, because the browser would need the whole file in memory.
5. The same bytes are stored once, however many people use them. Each owner's quota still counts them.

### Clean-up

A minute after the start and then daily, `server/workspace/upkeep.mjs` removes ended sessions and links, unfinished uploads, and files that no project, team or social post uses. Files of a post that was never saved go after a day. Bytes are deleted only when no record points to them and they are at least ten minutes old.

### Another store

`diskFiles` in `server/workspace/files.mjs` is the only code that touches file bytes. An object store such as S3 can take its place by offering the same functions. **None is included.** Do not count on a free plan of such a service being large enough: check its limits first.

## Copies in Sanity

Optional, and separate from the server store. See the [README](../README.md#cloud-library-with-sanity).
