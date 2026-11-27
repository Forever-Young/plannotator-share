# Changes to upstream files (Apache-2.0 §4(b))

Upstream: https://github.com/backnotprop/plannotator (commit 1e53a0d when forked). Files changed:

| File | Change |
|---|---|
| `packages/ui/hooks/useSharing.ts` | Source-URL loading, autosave, document library hooks (marked `Custom:`) |
| `packages/editor/App.tsx` | Short-link button only with a paste service; passes `answersUrl` and the long-link rule to the Export dialog |
| `packages/ui/components/Settings.tsx`, `KeyboardShortcuts.tsx` | `WEB_ONLY`: no Saving, Hooks, Files, Obsidian/Bear/Octarine/Notion tabs, no Auto-close Tab or repository-owner setting, no Submit/Save shortcuts listed |
| `packages/ui/components/ExportModal.tsx` | `noteExported()` after a copy; no link over 2 KB, text offered instead |
| `apps/portal/index.tsx` | Start page when nothing is open; bundle detection; "Open another" link |
| `apps/portal/vite.config.ts` | `base` from `PORTAL_BASE` |
| `.github/` | Upstream workflows, issue templates and bots removed; `pages.yml` added |
| `README.md` | Replaced; the upstream one is `README.upstream.md` |

New files: `apps/portal/Landing.tsx`, `apps/portal/Bundle.tsx`, `packages/ui/utils/customSource.ts` (+ test), everything under `custom/`.
