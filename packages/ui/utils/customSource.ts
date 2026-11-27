/**
 * Custom additions for a self-hosted share portal (not part of upstream Plannotator).
 *
 * 1. Source URLs: opening `https://<portal>/<host>/<path>` makes the page fetch
 *    `https://<host>/<path>` and show it. The body may be a share payload
 *    (`{ p, a, g?, h?, r? }`), a JSON object with a `markdown` string, an HTML
 *    file (by extension or content type) or plain Markdown/text.
 * 2. Browser autosave and a small library: annotations are kept in localStorage per
 *    document, and every opened document is listed on the start page.
 */
import type { SharePayload, ShareableAnnotation } from './sharing';

const DRAFT_PREFIX = 'plannotator-share:draft:';
const DOC_PREFIX = 'plannotator-share:doc:';
const LIB_KEY = 'plannotator-share:lib:v1';

/** The portal's base path (`/` at a domain root, `/repo/` on GitHub project pages). */
export function portalBase(): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return base.endsWith('/') ? base : base + '/';
}

/** `/repo/example.com/a` with base `/repo/` -> `/example.com/a`. */
export function stripBase(pathname: string, base = portalBase()): string {
  if (base === '/') return pathname;
  if (pathname === base.slice(0, -1)) return '/';
  return pathname.startsWith(base) ? '/' + pathname.slice(base.length) : pathname;
}

/** `/example.com/a/b.json` or `/https://example.com/a` -> the URL to fetch, else null. */
export function sourceUrlFromLocation(loc: { pathname: string; search: string }, base = portalBase()): string | null {
  const path = stripBase(loc.pathname, base);
  if (path === '/') {
    // `/?url=https%3A%2F%2Fhost%2Fpath` is the same as `/host/path`.
    const param = new URLSearchParams(loc.search).get('url');
    return param && /^https?:\/\//i.test(param) ? param : null;
  }
  if ( /^\/p\/[A-Za-z0-9]{6,16}$/.test(path) || path.startsWith('/assets/')) return null;
  let rest = path.slice(1);
  let scheme = 'https';
  const withScheme = rest.match(/^(https?):\/{1,2}(.+)$/);
  if (withScheme) {
    scheme = withScheme[1];
    rest = withScheme[2];
  } else {
    const host = rest.split('/')[0];
    const hostOk = host.includes('.') || /^localhost(:\d+)?$/.test(host);
    if (!hostOk) return null;
    if (/^localhost(:\d+)?$/.test(host)) scheme = 'http';
  }
  let url: URL;
  try {
    url = new URL(`${scheme}://${rest}${loc.search}`);
  } catch {
    return null;
  }
  return url.toString();
}

/** Turn a fetched body into a share payload. Never throws. */
export function payloadFromBody(body: string, url: string, contentType = ''): SharePayload {
  const isHtml = /text\/html/i.test(contentType) || /\.html?(\?|$)/i.test(url);
  const trimmed = body.trimStart();
  if (trimmed.startsWith('{')) {
    try {
      const data = JSON.parse(body) as Record<string, unknown>;
      if (typeof data.h === 'string' && data.r === 'html') {
        return { p: '', h: data.h, r: 'html', a: Array.isArray(data.a) ? (data.a as ShareableAnnotation[]) : [], g: data.g as SharePayload['g'] };
      }
      const markdown = typeof data.p === 'string' ? data.p : typeof data.markdown === 'string' ? data.markdown : null;
      if (markdown !== null) {
        return {
          p: markdown,
          a: Array.isArray(data.a) ? (data.a as ShareableAnnotation[]) : [],
          g: data.g as SharePayload['g'],
          d: data.d as SharePayload['d'],
          s: data.s as SharePayload['s'],
          r: data.r === 'asciidoc' ? 'asciidoc' : undefined,
        };
      }
    } catch {
      /* not JSON: fall through to plain text */
    }
  }
  if (isHtml) return { p: '', h: body, r: 'html', a: [] };
  return { p: body, a: [] };
}

export interface AutosaveDraft {
  a: ShareableAnnotation[];
  g?: SharePayload['g'];
  t: number;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadDraft(key: string): AutosaveDraft | null {
  try {
    const raw = storage()?.getItem(DRAFT_PREFIX + key);
    if (!raw) return null;
    const data = JSON.parse(raw) as AutosaveDraft;
    return Array.isArray(data.a) ? data : null;
  } catch {
    return null;
  }
}

export function saveDraft(key: string, draft: AutosaveDraft): void {
  try {
    storage()?.setItem(DRAFT_PREFIX + key, JSON.stringify(draft));
  } catch {
    /* quota or blocked storage: autosave is best effort */
  }
}

/** Small stable key for a long share hash. */
export function hashKey(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `hash:${text.length}:${h.toString(16)}`;
}

/** The portal address that opens a source URL: `https://h/p?q` -> `<base>h/p?q`. */
export function portalPathForUrl(url: string, base = portalBase()): string {
  const u = new URL(url);
  return `${base}${u.protocol === 'http:' ? 'http://' : ''}${u.host}${u.pathname}${u.search}`;
}

// ---- library ---------------------------------------------------------------

export interface LibraryEntry {
  key: string;
  title: string;
  kind: 'url' | 'paste' | 'hash';
  source?: string; // the fetch URL for kind 'url'
  createdAt: number;
  updatedAt: number;
  annotationCount: number;
  exportedAt?: number;
}

export function documentTitle(payload: SharePayload, fallback: string): string {
  const text = payload.p || '';
  const heading = text.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/m);
  const line = heading ? heading[1] : text.split('\n').find((l) => l.trim()) || '';
  if (!line && payload.h) {
    const t = payload.h.match(/<title[^>]*>([^<]*)<\/title>/i);
    if (t && t[1].trim()) return t[1].trim().slice(0, 80);
  }
  return (line.trim() || fallback).slice(0, 80);
}

export function libraryList(): LibraryEntry[] {
  try {
    const raw = storage()?.getItem(LIB_KEY);
    const list = raw ? (JSON.parse(raw) as LibraryEntry[]) : [];
    return Array.isArray(list) ? [...list].sort((a, b) => b.updatedAt - a.updatedAt) : [];
  } catch {
    return [];
  }
}

function writeLibrary(list: LibraryEntry[]): void {
  try {
    storage()?.setItem(LIB_KEY, JSON.stringify(list));
  } catch {
    /* best effort */
  }
}

/** Add or update an entry; fields not given are kept. */
export function libraryUpsert(entry: Partial<LibraryEntry> & { key: string }): void {
  const list = libraryList();
  const at = list.findIndex((e) => e.key === entry.key);
  const now = Date.now();
  if (at >= 0) list[at] = { ...list[at], ...entry };
  else list.push({ title: entry.key, kind: 'paste', createdAt: now, updatedAt: now, annotationCount: 0, ...entry });
  writeLibrary(list);
}

export function saveDocBody(key: string, payload: SharePayload): boolean {
  const body = JSON.stringify({ ...payload, a: payload.a ?? [] });
  const trySave = () => {
    try {
      storage()?.setItem(DOC_PREFIX + key, body);
      return storage()?.getItem(DOC_PREFIX + key) === body;
    } catch {
      return false;
    }
  };
  if (trySave()) return true;
  // Out of room: drop the oldest documents that were already exported, one at a time.
  const exported = libraryList().filter((e) => e.exportedAt && e.kind !== 'url' && e.key !== key).reverse();
  for (const e of exported) {
    libraryRemove(e.key);
    if (trySave()) return true;
  }
  return false;
}

export function loadDocBody(key: string): SharePayload | null {
  try {
    const raw = storage()?.getItem(DOC_PREFIX + key);
    return raw ? (JSON.parse(raw) as SharePayload) : null;
  } catch {
    return null;
  }
}

export function libraryRemove(key: string): void {
  writeLibrary(libraryList().filter((e) => e.key !== key));
  try {
    storage()?.removeItem(DOC_PREFIX + key);
    storage()?.removeItem(DRAFT_PREFIX + key);
  } catch {
    /* ignore */
  }
  removedKeys.add(key);
}

// ---- the document that is open now ------------------------------------------

let currentKey: string | null = null;
const removedKeys = new Set<string>();

export function setCurrentDocument(key: string | null): void {
  currentKey = key;
}

/** Autosave must not bring back a document the person chose to clear. */
export function isRemoved(key: string): boolean {
  return removedKeys.has(key);
}

/**
 * Called by the Export modal after a successful copy. The first time for a document it marks
 * the entry as exported and asks whether to clear the saved copy; returns true when cleared.
 */
export function noteExported(): boolean {
  if (!currentKey) return false;
  const entry = libraryList().find((e) => e.key === currentKey);
  if (!entry || entry.exportedAt) return false;
  libraryUpsert({ key: currentKey, exportedAt: Date.now() });
  const clear = window.confirm(
    'Copied. This document and its annotations are also saved in this browser.\n\n' +
      'OK = remove the saved copy now.\nCancel = keep it (you can remove it later from the start page).',
  );
  if (clear) {
    libraryRemove(currentKey);
    window.location.href = portalBase();
  }
  return clear;
}
