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
  3. A bare visit to the portal root reopens the last document.
- `custom/skill/plannotator-share/`: skill and script that export a file as a link and import answers.
- `custom/e2e/`: `serve.py` (static portal with SPA fallback plus a CORS document host) and
  `autosave.mjs` (Playwright check: add a global comment, reload, it must survive).

## Build and host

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
