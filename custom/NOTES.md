# Investigation notes

- Upstream: github.com/backnotprop/plannotator, dual Apache-2.0 / MIT (LICENSE-APACHE, LICENSE-MIT).
  Older copies were BSL 1.1. Reuse and self-hosting are allowed.
- Repo has `apps/portal` (static share portal), `apps/paste-service` (encrypted short links),
  `apps/guides-show`, `apps/inbox`.
- Share flow: markdown + annotations compressed into URL fragment (`#...`); the portal is static
  and decodes it in the browser. Reviewer adds annotations, copies the updated link; the owner uses
  "Import Review" and pastes it. Over ~2 KB: encrypted short link via paste service (7-day retention).
  Raw HTML always needs the paste service.
- Docs mark the OSS share flow "deprecated, retained for compatibility", no removal date; hosted
  Workspaces is the successor.
- Self-host: `bun run build:portal`, deploy `apps/portal/dist/` (SPA fallback for `/p/<id>`),
  set `PLANNOTATOR_SHARE_URL`.
- Open question: whether it covers global comments etc. and browser autosave (not verified).
