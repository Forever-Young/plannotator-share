/**
 * Custom additions for a self-hosted share portal (not part of upstream Plannotator).
 *
 * 1. Source URLs: opening `https://<portal>/<host>/<path>` makes the page fetch
 *    `https://<host>/<path>` and show it. The body may be a share payload
 *    (`{ p, a, g?, h?, r? }`), a JSON object with a `markdown` string, an HTML
 *    file (by extension or content type) or plain Markdown/text.
 * 2. Browser autosave: annotations are kept in localStorage per source, so a
 *    reload or a closed tab loses nothing, and the last opened document can be
 *    reopened from the bare portal address.
 */
import type { SharePayload, ShareableAnnotation } from './sharing';

const DRAFT_PREFIX = 'plannotator-share:draft:';
const LAST_KEY = 'plannotator-share:last';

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
  if (path === '/' || /^\/p\/[A-Za-z0-9]{6,16}$/.test(path) || path.startsWith('/assets/')) return null;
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

export interface LastSession {
  key: string;
  payload: SharePayload;
}

export function saveLastSession(session: LastSession): void {
  try {
    storage()?.setItem(LAST_KEY, JSON.stringify(session));
  } catch {
    /* too large to keep: fine */
  }
}

export function loadLastSession(): LastSession | null {
  try {
    const raw = storage()?.getItem(LAST_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as LastSession;
    return data && typeof data.key === 'string' && data.payload ? data : null;
  } catch {
    return null;
  }
}
