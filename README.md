# plannotator-share

A small public web page for **annotating a document you were sent, and sending the notes back** — no account, no install.

**Live at https://plan.f-y.name/**

It is a self-hosted build of the share portal of [Plannotator](https://github.com/backnotprop/plannotator)
(the same annotation editor: comments on selected text, deletions, global comments), with a few additions:

- **Open anything.** Paste a link, a share link, JSON or plain text, or drop a file. A document that lives at
  `https://host/path` opens at `https://plan.f-y.name/host/path` (or `https://plan.f-y.name/?url=<encoded link>`);
  the host must allow cross-origin reads (CORS).
- **Autosave.** Your annotations are saved in your browser as you type, nothing is sent to a server.
- **Your documents.** Every document you open is listed on the start page; reopen or remove any of them. After you
  copy your result from **Export**, the page offers to clear the saved copy.
- **Several documents at once.** A link to a `bundle.json` opens a set of files as tabs. Markdown, text and HTML can be
  annotated; PDFs and images are shown read-only. **Export all** copies every document's notes in one block.
- **Copy the result back.** Use **Export → Annotations** (readable text) or **Export → Share**: a short **notes-only link** (just your notes, plus the document's address when it came from a link, so it reopens the document with your notes on it), or a full link that holds the document too (offered only while it is about 2 KB or less); otherwise copy the text and send it to
  whoever asked for the review.
- **Works with any AI agent.** The start page has a prompt that teaches an agent to build a link from a Markdown file
  and to read your answer; short documents fit in the link itself (`https://plan.f-y.name/#…`).

The page runs entirely in your browser. It does not upload your document or notes anywhere: a share link keeps them in the address itself, and the hosted short-link service of the original is switched off. It only fetches a document when you open a link to one.

This is an independent project and is not affiliated with or endorsed by the Plannotator authors.
Everything outside `custom/` and the marked `Custom:` changes is upstream code; see `README.upstream.md`.

## What changed from upstream

See [`custom/README.md`](custom/README.md) and [`custom/CHANGES.md`](custom/CHANGES.md). In short: a start page
(`apps/portal/Landing.tsx`), source-URL loading, autosave and the document library (`packages/ui/utils/customSource.ts`,
`packages/ui/hooks/useSharing.ts`), one hook in the Export dialog, and sub-path/static-host build support.
`custom/skill/plannotator-share/` is an optional agent skill (Python, standard library only) that exports a file as a
link and reads an annotated answer back.

## Run it yourself

    bun install --frozen-lockfile
    custom/build-pages.sh /         # static site in custom/site/

Deploying: `.github/workflows/pages.yml` builds and publishes to GitHub Pages on every push to `main` (set the
repository's Pages source to "GitHub Actions"; the workflow writes the custom domain `plan.f-y.name`). Fork it and
change that line for your own domain. Any static host works if unknown paths return `index.html`.

## License

Same as upstream: dual-licensed under [Apache 2.0](LICENSE-APACHE) or [MIT](LICENSE-MIT) at your option. Some packages
keep their own license file (`packages/*/LICENSE`, all Apache-2.0 or MIT). Upstream copyright: 2025-2026 backnotprop.
Changes to upstream files are listed in `custom/CHANGES.md`, as the Apache License requires.
