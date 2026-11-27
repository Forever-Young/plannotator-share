# Custom changes (not upstream)

This checkout is a clone of backnotprop/plannotator (Apache-2.0 / MIT) with a few additions
for a personal share portal. Branch `custom`; upstream `main` is untouched.

- `packages/ui/utils/customSource.ts` (+ test): source-URL parsing, payload parsing, localStorage drafts.
- `packages/ui/hooks/useSharing.ts`: three additions marked `Custom:`
  1. `/<host>/<path>` loads `https://<host>/<path>` (scheme prefix allowed; `localhost` uses http).
     Body: share payload JSON, `{"markdown": ...}`, HTML (by extension or content type) or plain text.
     The host must send CORS headers.
  2. Autosave: annotations are written to localStorage 400 ms after each change (and on page hide),
     keyed by the source URL or by a hash of a share link. A reload restores them.
  3. A library of opened documents (see below).
  4. `/?url=<encoded url>` is the same as `/<host>/<path>`, and the source URL's own query string is kept.
- `custom/skill/plannotator-share/`: skill and script that export a file as a link and import answers.
- `apps/portal/Landing.tsx`: start page at the portal root: your documents (library), then a paste box (link, share
  link, JSON or text; choose or drop a file) and a copyable prompt that lets any agent make a link and read the answer
  with no extra tools.
- Library (`customSource.ts`, localStorage): every opened document is listed with title, source, annotation count and
  time. Pasted and share-link documents keep their text in the browser (`?open=<key>` reopens one; a reload keeps
  working); link documents keep annotations only and are refetched. Nothing is removed unless you confirm: Remove on the
  start page (asks inline), or the notice after the first copy from Export (marks the entry exported; Clear removes the
  saved copy, Keep leaves it). No browser alert/confirm boxes are used. When the browser is full, the oldest exported entries go first. `ExportModal.tsx` has a one-line hook.
  Only copies from the Export dialog count; "Copy Share Link" in the Options menu does not mark an entry.
  Drive/Dropbox/OneDrive links get an explanation instead of a fetch: those hosts block cross-origin reads.
- Bundles (`apps/portal/Bundle.tsx`): a link to a `bundle.json` (`{"bundle":1,"title":"...","docs":[{"name":"a.md","url":"a.md"}]}`,
  relative URLs resolve against the bundle's URL) opens several documents behind the stock Inbox file stepper (`‹ 2 of 4 · name ⌄ ›`; its dropdown is the stock
  `ImagePeek` grid, a bottom sheet on phones; the stepper CSS and the icon stroke rule are copied into `apps/portal/switcher.css`). The page carries
  `<meta name="darkreader-lock">` so the Dark Reader extension leaves its colours alone. Markdown, text and HTML open in the
  editor, annotated and autosaved separately; PDFs (browser's built-in viewer in a frame) and images are view-only.
  The address bar keeps the bundle link. **Export all** opens a dialog with every document's annotations (under its file name) in a field with a copy icon,
  and a separate red "Clear saved copies…" that asks again in the dialog. The start page lists a bundle as one entry. The skill builds bundles from several
  files, or any PDF or image, uploading each file and then `bundle.json`.
- A link straight to an image or a PDF (pasted on the start page, or `/<host>/<path>.png`) opens it read-only as a one-file bundle.
- Notes-only link (`#<payload>` with `{n:1, u?, a}`): Export > Share offers it first. With `u` (the document came from a link)
  opening it fetches the document and lays the notes over it; without `u` it explains that it holds notes only and
  is for an agent with the skill (`import` prints the notes from it).
- Export dialog: links are made on this site; Share offers a `#` link only up to 2 KB (otherwise it points to the Annotations
  text), and the hosted short-link service is switched off, so nothing leaves the browser.
- Settings: `WEB_ONLY` (in `customSource.ts`) hides what needs a backend: the Saving, Hooks, Files, Obsidian, Bear, Octarine and
  Notion tabs, Auto-close Tab, the repository-owner option and the Submit/Save shortcuts in the list.
- `PORTAL_BASE=/repo/` at build time hosts the portal under a sub-path (GitHub project pages).
- `custom/e2e/`: `serve.py` (static portal with SPA fallback plus a CORS document host) and
  `autosave.mjs`, `landing.mjs`, `bundle.mjs`, `export.mjs`, `answers.mjs`, `single.mjs` and `settings.mjs`, `export.mjs` (Playwright checks: annotate, reload, library, export prompt, paste box, links, Drive message).

CORS: a document host must send `Access-Control-Allow-Origin` for the portal's origin (GET only). On S3-compatible
storage that is a bucket CORS rule; on a CDN a response header rule.

## Build and host

    custom/build-pages.sh [/sub-path/]   # -> custom/site/, ready for GitHub Pages or Cloudflare Pages

    bun install --frozen-lockfile
    bun run build:portal        # output: apps/portal/dist/

Deploy `apps/portal/dist/` to any static host that returns `index.html` for unknown paths
(GitHub Pages: copy it to `404.html`; Cloudflare Pages: `_redirects` with `/* /index.html 200`).
Source URLs need that fallback because the document location is part of the path.

## Check

    bun test packages/ui/utils/customSource.test.ts
    python3 -I -m unittest discover -s custom/skill/plannotator-share/tests
    python3 -I custom/e2e/serve.py apps/portal/dist <docs dir> &   # ports 8790 and 8791
    CHROME=... PLAYWRIGHT=... node custom/e2e/autosave.mjs http://127.0.0.1:8790/localhost:8791/<doc>.md

## Known limits

Upstream editor unchanged otherwise. Encrypted short links need the paste service; Markdown images
that exist only on the author's machine do not travel. The autosave key for a source URL ignores
document changes: if the remote file is edited, old annotations re-anchor by their quoted text.
