/**
 * Hook for URL-based state sharing in Plannotator
 *
 * Handles:
 * - Loading shared state from URL hash on mount
 * - Loading from paste-service short URLs (/p/<id>)
 * - Generating shareable URLs (hash-based and short)
 * - Tracking whether current session is from a shared link
 */

// Modified from upstream Plannotator (see custom/CHANGES.md): source-URL loading, autosave and a document library.
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Annotation, type DocumentRenderAs, type ImageAttachment } from '../types';
import {
  type SharePayload,
  parseShareHash,
  generateShareUrl,
  decompress,
  fromShareable,
  toShareable,
  toShareableImages,
  type ShareableAnnotation,
  parseShareableImages,
  formatUrlSize,
  createShortShareUrl,
  loadFromPasteId,
  compress,
} from '../utils/sharing';
import {
  documentTitle, getBundleParent, notesOnlyDocument, hashKey, isRemoved, libraryList, libraryUpsert, loadDocBody, loadDraft, payloadFromBody,
  portalBase, saveDocBody, saveDraft, setCurrentDocument, sourceUrlFromLocation, stripBase, type LibraryEntry,
} from '../utils/customSource';

export interface ImportResult {
  success: boolean;
  count: number;
  planTitle: string;
  error?: string;
}

interface UseSharingResult {
  /** Whether the current session was loaded from a shared URL */
  isSharedSession: boolean;

  /** Whether we're currently loading from a shared URL */
  isLoadingShared: boolean;

  /** The current shareable URL (updates when annotations change) */
  shareUrl: string;

  /** Human-readable size of the share URL */
  shareUrlSize: string;
  /** Custom: a short link with the notes only (and the source address, when there is one). */
  answersUrl: string;

  /** Short share URL backed by the paste service (empty string when unavailable) */
  shortShareUrl: string;

  /** Whether the short URL is currently being generated */
  isGeneratingShortUrl: boolean;

  /** Error message from the last short URL generation attempt, or empty string */
  shortUrlError: string;

  /** Annotations loaded from share that need to be applied to DOM */
  pendingSharedAnnotations: Annotation[] | null;

  /** Global attachments loaded from share */
  sharedGlobalAttachments: ImageAttachment[] | null;

  /** Call after applying shared annotations to clear the pending state */
  clearPendingSharedAnnotations: () => void;

  /** Manually trigger share URL generation */
  refreshShareUrl: () => Promise<void>;

  /** Generate a short URL via the paste service (user must explicitly trigger this) */
  generateShortUrl: () => Promise<string | null>;

  /** Import annotations from a teammate's share URL */
  importFromShareUrl: (url: string) => Promise<ImportResult>;

  /** Error message when a shared URL failed to load on mount */
  shareLoadError: string;

  /** Clear the share load error */
  clearShareLoadError: () => void;
}

type ShortShareUrlLifecycle =
  | { readonly _tag: 'none' }
  | { readonly _tag: 'incoming-hydration' }
  | { readonly _tag: 'generating'; readonly requestContext: object }
  | { readonly _tag: 'associated'; readonly requestContext: object }
  | { readonly _tag: 'failed'; readonly requestContext: object };

// Share payloads are base64url-encoded deflate output: charset [A-Za-z0-9_-],
// realistically >=30 chars, and virtually always mixed-case because deflate
// output has high entropy. Plain heading anchors — whether the lowercase
// ASCII slugs from `slugifyHeading` ("section-overview"), Unicode slugs
// ("café", "中文-notes"), or raw HTML ids ("MySection") — miss at least one
// of those signals. So: run share parsing only when the hash looks like a
// share payload. Everything else is left for Viewer to scroll to (or ignore).
function looksLikeSharePayload(rawHash: string): boolean {
  const hash = rawHash.replace(/^#/, '').split('?')[0];
  return hash.length >= 30 && /^[A-Za-z0-9_-]+$/.test(hash) && /[A-Z]/.test(hash);
}

export function useSharing(
  markdown: string,
  annotations: Annotation[],
  globalAttachments: ImageAttachment[],
  setMarkdown: (m: string) => void,
  setAnnotations: React.Dispatch<React.SetStateAction<Annotation[]>>,
  setGlobalAttachments: React.Dispatch<React.SetStateAction<ImageAttachment[]>>,
  onSharedLoad?: () => void,
  shareBaseUrl?: string,
  pasteApiUrl?: string,
  rawHtml?: string,
  resolveRawHtmlForShare?: () => Promise<string | null>,
  setRawHtml?: (h: string) => void,
  setShareHtml?: (h: string) => void,
  setRenderAs?: (m: DocumentRenderAs) => void,
  contentRevision = 0,
  /** Render kind of the shared document; `asciidoc` travels as `r: 'asciidoc'`. */
  renderAs?: DocumentRenderAs,
): UseSharingResult {
  // Custom: links made here open on this site, not on the upstream portal.
  shareBaseUrl = shareBaseUrl ?? (typeof window !== 'undefined' ? window.location.origin + portalBase().replace(/\/$/, '') : undefined);
  const [isSharedSession, setIsSharedSession] = useState(false);
  const [isLoadingShared, setIsLoadingShared] = useState(true);
  const [shareUrl, setShareUrl] = useState('');
  const [shareUrlSize, setShareUrlSize] = useState('');
  const [answersUrl, setAnswersUrl] = useState('');
  const [answersSource, setAnswersSource] = useState<string | null>(null);
  const [shortShareUrl, setShortShareUrl] = useState('');
  const [isGeneratingShortUrl, setIsGeneratingShortUrl] = useState(false);
  const [shortUrlError, setShortUrlError] = useState('');
  const [pendingSharedAnnotations, setPendingSharedAnnotations] = useState<Annotation[] | null>(null);
  const [sharedGlobalAttachments, setSharedGlobalAttachments] = useState<ImageAttachment[] | null>(null);
  const [shareLoadError, setShareLoadError] = useState('');
  // Custom: key of the document whose annotations are autosaved to localStorage.
  const [autosaveKey, setAutosaveKey] = useState<string | null>(null);
  const keepOpenKeyRef = useRef<string | null>(null);
  // Identity token for in-flight share requests: a new token invalidates any
  // response still on the wire. Content inputs only — resolveRawHtmlForShare
  // is deliberately NOT a dependency: its identity changes when it caches the
  // portable HTML mid-request (App memoizes it on shareHtml), and listing it
  // would make the first short-link generation on an HTML session discard its
  // own result. HTML refreshes invalidate through contentRevision instead.
  const shareRequestContext = useMemo(() => ({}), [
    markdown,
    annotations,
    globalAttachments,
    shareBaseUrl,
    pasteApiUrl,
    rawHtml,
    contentRevision,
    renderAs,
  ]);
  const latestShareRequestContextRef = useRef(shareRequestContext);
  latestShareRequestContextRef.current = shareRequestContext;
  const shortShareUrlLifecycleRef = useRef<ShortShareUrlLifecycle>({ _tag: 'none' });

  const clearPendingSharedAnnotations = useCallback(() => {
    setPendingSharedAnnotations(null);
    setSharedGlobalAttachments(null);
  }, []);

  const clearShareLoadError = useCallback(() => setShareLoadError(''), []);

  // Load shared state from URL hash (or paste-service short URL)
  const loadFromHash = useCallback(async () => {
    try {
      // Custom: show a document and restore its autosaved annotations. The
      // browser's own copy wins over the annotations the source carries.
      const applyCustomPayload = (payload: SharePayload, key: string, meta: Pick<LibraryEntry, 'kind' | 'source'>) => {
        const draft = loadDraft(key);
        const annotationsIn = draft ? draft.a : payload.a;
        const globalsIn = draft ? draft.g : payload.g;
        if (payload.h && payload.r === 'html') {
          setRawHtml?.(payload.h);
          setShareHtml?.(payload.h);
          setRenderAs?.('html');
          setMarkdown('');
        } else {
          setMarkdown(payload.p);
          setRenderAs?.(payload.r === 'asciidoc' ? 'asciidoc' : 'markdown');
          setRawHtml?.('');
          setShareHtml?.('');
        }
        const restored = fromShareable(annotationsIn, payload.d, payload.s);
        setAnnotations(restored);
        const parsedGlobals = parseShareableImages(globalsIn) ?? [];
        setGlobalAttachments(parsedGlobals);
        setSharedGlobalAttachments(parsedGlobals.length ? parsedGlobals : null);
        setPendingSharedAnnotations(restored);
        setIsSharedSession(true);
        setAutosaveKey(key);
        libraryUpsert({
          key,
          kind: meta.kind,
          source: meta.source,
          parent: getBundleParent() ?? undefined,
          title: documentTitle(payload, meta.source ?? key),
          updatedAt: Date.now(),
          annotationCount: restored.length + (parsedGlobals.length ? 1 : 0),
        });
        setCurrentDocument(key);
        setAnswersSource(meta.kind === 'url' ? meta.source ?? null : null);
        onSharedLoad?.();
      };

      // Custom: /<host>/<path> loads that URL.
      const sourceUrl = sourceUrlFromLocation(window.location);
      if (sourceUrl) {
        let response: Response;
        try {
          response = await fetch(sourceUrl, { headers: { Accept: 'application/json, text/markdown, text/html, text/plain, */*' } });
        } catch {
          setShareLoadError(`Could not fetch ${sourceUrl}. The host may be down or may not allow this page to read it (CORS).`);
          return false;
        }
        if (!response.ok) {
          setShareLoadError(`Could not load ${sourceUrl}: the host answered ${response.status}.`);
          return false;
        }
        const body = await response.text();
        const payload = payloadFromBody(body, sourceUrl, response.headers.get('content-type') ?? '');
        applyCustomPayload(payload, sourceUrl, { kind: 'url', source: sourceUrl });
        return true;
      }

      // Check for short URL path pattern: /p/<id>
      const pathMatch = window.location.pathname.match(/^\/p\/([A-Za-z0-9]{6,16})$/);
      if (pathMatch) {
        const pasteId = pathMatch[1];
        // Capture before the async fetch. Concurrent loads (including the
        // development Strict Mode replay) can complete after an earlier load
        // removes /p/<id> from history; every completion must preserve the
        // original short URL.
        const incomingShortUrl = window.location.href;

        // Extract key and optional paste origin from fragment: #key=<k>&paste=<base64url>
        const fragment = window.location.hash.slice(1);
        const params = new URLSearchParams(fragment);
        const encryptionKey = params.get('key') ?? undefined;
        const pasteFromFragment = params.get('paste')
          ? atob(params.get('paste')!.replace(/-/g, '+').replace(/_/g, '/'))
          : undefined;

        const payload = await loadFromPasteId(pasteId, pasteFromFragment ?? pasteApiUrl, encryptionKey);
        if (payload) {
          if (payload.h && payload.r === 'html') {
            setRawHtml?.(payload.h);
            setShareHtml?.(payload.h);
            setRenderAs?.('html');
            setMarkdown('');
          } else {
            setMarkdown(payload.p);
            setRenderAs?.(payload.r === 'asciidoc' ? 'asciidoc' : 'markdown');
            setRawHtml?.('');
            setShareHtml?.('');
          }

          const restoredAnnotations = fromShareable(payload.a, payload.d, payload.s);
          setAnnotations(restoredAnnotations);

          const parsedGlobalAttachments = parseShareableImages(payload.g) ?? [];
          setGlobalAttachments(parsedGlobalAttachments);
          setSharedGlobalAttachments(parsedGlobalAttachments.length ? parsedGlobalAttachments : null);

          setPendingSharedAnnotations(restoredAnnotations);
          setIsSharedSession(true);
          shortShareUrlLifecycleRef.current = { _tag: 'incoming-hydration' };
          setShortShareUrl(incomingShortUrl);
          onSharedLoad?.();

          // Remove the /p/<id> path from browser history so a refresh doesn't
          // attempt a network fetch. The plan is now held in memory.
          const basePath = window.location.pathname.replace(/\/p\/[A-Za-z0-9]+$/, '') || '/';
          window.history.replaceState({}, '', basePath);

          return true;
        }
        // Paste fetch failed — short URL path can't fall back to hash parsing
        // (the hash contains #key=, not plan data).
        setShareLoadError('Failed to load shared plan — the link may be expired or incomplete.');
        return false;
      }

      const hash = window.location.hash.slice(1);

      // Not a share payload — leave it for Viewer to scroll to (or ignore).
      if (!looksLikeSharePayload(hash)) {
        // Custom: `?open=<key>` reopens a document from this browser's library.
        if (stripBase(window.location.pathname) === '/' && !hash) {
          const openKey = new URLSearchParams(window.location.search).get('open');
          const body = openKey ? loadDocBody(openKey) : null;
          if (openKey && body) {
            const entry = libraryList().find((e) => e.key === openKey);
            applyCustomPayload(body, openKey, { kind: entry?.kind ?? 'paste', source: entry?.source });
            return true;
          }
          if (openKey) setShareLoadError('That document is no longer saved in this browser.');
        }
        return false;
      }

      let payload = await parseShareHash();

      // Custom: a notes-only link ({n:1, u?, a}) is the answers without the document. With a source
      // address the document is fetched and the notes laid over it; without one there is nothing to show.
      if (payload && (payload as { n?: number }).n) {
        const notes = payload as unknown as { u?: string; a: SharePayload['a']; g?: SharePayload['g'] };
        if (!notes.u) {
          setShareLoadError('This link holds review notes only, with no document to show them on. Give it to an agent that has the plannotator-share skill, or ask the sender for the document link.');
          return false;
        }
        const result = await notesOnlyDocument(notes.u, notes.a, notes.g);
        if (typeof result === 'string') {
          setShareLoadError(result);
          return false;
        }
        payload = result;
      }

      if (payload) {
        if (payload.h && payload.r === 'html') {
          setRawHtml?.(payload.h);
          setShareHtml?.(payload.h);
          setRenderAs?.('html');
          setMarkdown('');
        } else {
          setMarkdown(payload.p);
          setRenderAs?.(payload.r === 'asciidoc' ? 'asciidoc' : 'markdown');
          setRawHtml?.('');
          setShareHtml?.('');
        }

        // Convert shareable annotations to full annotations
        const restoredAnnotations = fromShareable(payload.a, payload.d, payload.s);
        setAnnotations(restoredAnnotations);

        const parsedGlobalAttachments = parseShareableImages(payload.g) ?? [];
        setGlobalAttachments(parsedGlobalAttachments);
        setSharedGlobalAttachments(parsedGlobalAttachments.length ? parsedGlobalAttachments : null);

        // Store for later application to DOM
        setPendingSharedAnnotations(restoredAnnotations);

        setIsSharedSession(true);

        // Notify parent that we loaded from a share
        onSharedLoad?.();

        // Custom: autosave under a key of this link and remember the document,
        // because the hash is cleared below and a reload would lose it.
        const customKey = hashKey(hash);
        const draft = loadDraft(customKey);
        if (draft) {
          const fromDraft = fromShareable(draft.a, payload.d, payload.s);
          setAnnotations(fromDraft);
          setPendingSharedAnnotations(fromDraft);
          const draftGlobals = parseShareableImages(draft.g) ?? [];
          setGlobalAttachments(draftGlobals);
          setSharedGlobalAttachments(draftGlobals.length ? draftGlobals : null);
        }
        saveDocBody(customKey, { ...payload, a: [], g: undefined });
        libraryUpsert({
          key: customKey,
          kind: 'hash',
          title: documentTitle(payload, 'Shared document'),
          updatedAt: Date.now(),
          annotationCount: payload.a.length + (payload.g?.length ? 1 : 0),
        });
        setCurrentDocument(customKey);
        setAutosaveKey(customKey);
        keepOpenKeyRef.current = customKey;

        // Clear the hash from URL to prevent re-loading on refresh
        // but keep the state in memory
        window.history.replaceState(
          {},
          '',
          keepOpenKeyRef.current
            ? `${portalBase()}?open=${encodeURIComponent(keepOpenKeyRef.current)}` // Custom: a reload reopens it from the library
            : window.location.pathname,
        );
        keepOpenKeyRef.current = null;

        return true;
      }

      // Hash was present but failed to decompress (likely truncated by browser)
      if (hash) {
        setShareLoadError('Failed to load shared plan — the URL may have been truncated by your browser.');
      }
      return false;
    } catch (e) {
      console.error('Failed to load from share hash:', e);
      setShareLoadError('Failed to load shared plan — an unexpected error occurred.');
      return false;
    }
  }, [setMarkdown, setAnnotations, setGlobalAttachments, onSharedLoad, pasteApiUrl, setRawHtml, setShareHtml, setRenderAs]);

  // Custom: autosave annotations to the browser as they change.
  const latestDraftRef = useRef<{ key: string; a: ShareableAnnotation[]; g?: ReturnType<typeof toShareableImages> } | null>(null);
  useEffect(() => {
    if (!autosaveKey || isRemoved(autosaveKey)) return;
    const snapshot = { key: autosaveKey, a: toShareable(annotations), g: toShareableImages(globalAttachments) };
    latestDraftRef.current = snapshot;
    const timer = window.setTimeout(() => {
      if (isRemoved(snapshot.key)) return;
      saveDraft(snapshot.key, { a: snapshot.a, g: snapshot.g, t: Date.now() });
      libraryUpsert({ key: snapshot.key, updatedAt: Date.now(), annotationCount: snapshot.a.length + (snapshot.g?.length ? 1 : 0) });
      latestDraftRef.current = null;
    }, 400);
    return () => window.clearTimeout(timer);
  }, [autosaveKey, annotations, globalAttachments]);
  useEffect(() => {
    const flush = () => {
      const pending = latestDraftRef.current;
      if (pending && !isRemoved(pending.key)) saveDraft(pending.key, { a: pending.a, g: pending.g, t: Date.now() });
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
      flush(); // switching documents in a bundle unmounts the editor: keep the last edit
    };
  }, []);

  // Load from hash on mount
  useEffect(() => {
    loadFromHash().finally(() => setIsLoadingShared(false));
  }, []); // Only run on mount

  // Listen for hash changes (when user pastes a new share URL)
  useEffect(() => {
    const handleHashChange = () => {
      if (!looksLikeSharePayload(window.location.hash)) return;
      loadFromHash();
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [loadFromHash]);

  // Generate share URL when markdown or annotations change
  const refreshShareUrl = useCallback(async () => {
    const requestContext = shareRequestContext;
    try {
      const url = await generateShareUrl(markdown, annotations, globalAttachments, shareBaseUrl, rawHtml, renderAs);
      if (latestShareRequestContextRef.current !== requestContext) return;
      setShareUrl(url ?? '');
      setShareUrlSize(url ? formatUrlSize(url) : '');
    } catch (e) {
      if (latestShareRequestContextRef.current !== requestContext) return;
      console.error('Failed to generate share URL:', e);
      setShareUrl('');
      setShareUrlSize('');
    }
  }, [markdown, annotations, globalAttachments, shareBaseUrl, rawHtml, renderAs, shareRequestContext]);

  // Custom: the notes-only link follows the annotations.
  useEffect(() => {
    let cancelled = false;
    if (!annotations.length && !globalAttachments.length) {
      setAnswersUrl('');
      return;
    }
    const notes = { n: 1, u: answersSource ?? undefined, a: toShareable(annotations), g: toShareableImages(globalAttachments) };
    compress(notes).then((hash) => {
      if (!cancelled && shareBaseUrl) setAnswersUrl(`${shareBaseUrl}/#${hash}`);
    });
    return () => {
      cancelled = true;
    };
  }, [annotations, globalAttachments, answersSource, shareBaseUrl]);

  // Auto-refresh share URL when dependencies change
  useEffect(() => {
    refreshShareUrl();
  }, [refreshShareUrl]);

  // An incoming short URL becomes associated with the fully hydrated share
  // context on its first committed render. From then on it follows the same
  // lifecycle as a locally generated URL: any shareable-content change makes
  // the immutable paste stale, so discard the URL without auto-uploading a
  // replacement. Markdown users can still use the fresh hash URL; creating a
  // new short link remains an explicit action.
  useEffect(() => {
    const lifecycle = shortShareUrlLifecycleRef.current;
    if (lifecycle._tag === 'incoming-hydration') {
      if (!shortShareUrl) return;
      // Hydration writes fresh annotation and attachment arrays, so this first
      // committed request context represents the loaded snapshot. If those
      // setters ever preserve identity, replace this consume-on-next-effect
      // handoff with an explicit post-hydration signal.
      shortShareUrlLifecycleRef.current = {
        _tag: 'associated',
        requestContext: shareRequestContext,
      };
      return;
    }
    if (
      (
        lifecycle._tag === 'generating'
        || lifecycle._tag === 'associated'
        || lifecycle._tag === 'failed'
      )
      && lifecycle.requestContext === shareRequestContext
    ) {
      return;
    }
    if (lifecycle._tag === 'none' && !shortShareUrl) return;

    shortShareUrlLifecycleRef.current = { _tag: 'none' };
    setIsGeneratingShortUrl(false);
    setShortShareUrl('');
    setShortUrlError('');
  }, [shareRequestContext, shortShareUrl]);

  /**
   * Generate a short URL via the paste service.
   * Only called when the user explicitly clicks "Create short link".
   * Clears the short URL if the service is unavailable — the full
   * hash-based URL remains usable as a fallback.
   */
  const generateShortUrl = useCallback(async (): Promise<string | null> => {
    if (!markdown && !rawHtml) return null;
    // Custom: this site never uploads to the hosted paste service; nothing leaves the browser.
    if (!pasteApiUrl) {
      setShortUrlError('Short links are not available on this site. Use the full link, or host the file and open its link.');
      return null;
    }

    setIsGeneratingShortUrl(true);
    setShortUrlError('');
    const requestContext = shareRequestContext;
    shortShareUrlLifecycleRef.current = {
      _tag: 'generating',
      requestContext,
    };

    try {
      const htmlForShare = rawHtml
        ? (await resolveRawHtmlForShare?.()) ?? rawHtml
        : undefined;
      const result = await createShortShareUrl(
        markdown,
        annotations,
        globalAttachments,
        { pasteApiUrl, shareBaseUrl },
        htmlForShare,
        renderAs,
      );

      if (latestShareRequestContextRef.current !== requestContext) return null;

      if (result) {
        shortShareUrlLifecycleRef.current = {
          _tag: 'associated',
          requestContext,
        };
        setShortShareUrl(result.shortUrl);
        return result.shortUrl;
      } else {
        shortShareUrlLifecycleRef.current = { _tag: 'failed', requestContext };
        setShortShareUrl('');
        setShortUrlError('Short URL service unavailable');
        return null;
      }
    } catch (e) {
      if (latestShareRequestContextRef.current !== requestContext) return null;
      shortShareUrlLifecycleRef.current = { _tag: 'failed', requestContext };
      setShortShareUrl('');
      setShortUrlError(e instanceof Error ? e.message : 'Failed to generate short URL');
      return null;
    } finally {
      if (latestShareRequestContextRef.current === requestContext) setIsGeneratingShortUrl(false);
    }
  }, [markdown, annotations, globalAttachments, shareBaseUrl, pasteApiUrl, rawHtml, resolveRawHtmlForShare, renderAs, shareRequestContext]);

  // Import annotations from a teammate's share URL (supports both hash-based and short /p/<id> URLs)
  const importFromShareUrl = useCallback(async (url: string): Promise<ImportResult> => {
    try {
      let payload: SharePayload | undefined;

      // Check for short URL pattern: /p/<id> with optional #key=<key> fragment
      const shortMatch = url.match(/\/p\/([A-Za-z0-9]{6,16})(?:#(.*))?(?:\?|$)/);
      if (shortMatch) {
        const pasteId = shortMatch[1];
        const fragParams = new URLSearchParams(shortMatch[2] ?? '');
        const encryptionKey = fragParams.get('key') ?? undefined;
        const pasteFromFragment = fragParams.get('paste')
          ? atob(fragParams.get('paste')!.replace(/-/g, '+').replace(/_/g, '/'))
          : undefined;
        const loaded = await loadFromPasteId(pasteId, pasteFromFragment ?? pasteApiUrl, encryptionKey);
        if (!loaded) {
          return { success: false, count: 0, planTitle: '', error: 'Failed to load from short URL — paste may have expired' };
        }
        payload = loaded;
      } else {
        // Fall back to hash-based URL
        const hashIndex = url.indexOf('#');
        if (hashIndex === -1) {
          return { success: false, count: 0, planTitle: '', error: 'Invalid share URL: no hash fragment or short link found' };
        }
        const hash = url.slice(hashIndex + 1);
        if (!hash) {
          return { success: false, count: 0, planTitle: '', error: 'Invalid share URL: empty hash' };
        }

        payload = (await decompress(hash)) as SharePayload;
      }

      // Extract plan title from embedded plan text (or HTML <title>)
      let planTitle = 'Unknown Plan';
      if (payload.p) {
        const titleLine = payload.p.trim().split('\n').find(l => l.startsWith('#'));
        if (titleLine) planTitle = titleLine.replace(/^#+\s*/, '').trim();
      } else if (payload.h) {
        const titleMatch = payload.h.match(/<title[^>]*>([^<]+)<\/title>/i);
        if (titleMatch) planTitle = titleMatch[1].trim();
      }

      // Convert to full annotations
      const importedAnnotations = fromShareable(payload.a, payload.d, payload.s);

      if (importedAnnotations.length === 0) {
        return { success: true, count: 0, planTitle, error: 'No annotations found in share link' };
      }

      // Estimate count from current closure (may be slightly stale, but
      // the actual merge below uses the latest state via functional updater)
      const estimatedNew = importedAnnotations.filter(imp =>
        !annotations.some(existing =>
          existing.originalText === imp.originalText &&
          existing.type === imp.type &&
          existing.text === imp.text
        )
      );

      if (estimatedNew.length > 0) {
        // Merge using functional updater to avoid stale closure
        setAnnotations(prev => {
          const newAnnotations = importedAnnotations.filter(imp =>
            !prev.some(existing =>
              existing.originalText === imp.originalText &&
              existing.type === imp.type &&
              existing.text === imp.text
            )
          );
          if (newAnnotations.length === 0) return prev;
          const merged = [...prev, ...newAnnotations];
          // Set ALL annotations as pending so DOM highlights include originals
          setPendingSharedAnnotations(merged);
          return merged;
        });

        // Handle global attachments (deduplicate by path)
        if (payload.g?.length) {
          const parsed = parseShareableImages(payload.g) ?? [];
          setGlobalAttachments(prev => {
            const existingPaths = new Set(prev.map(g => g.path));
            const newAttachments = parsed.filter(p => !existingPaths.has(p.path));
            return newAttachments.length > 0 ? [...prev, ...newAttachments] : prev;
          });
          setSharedGlobalAttachments(parsed);
        }
      }

      return { success: true, count: estimatedNew.length, planTitle };
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'Failed to decompress share URL';
      return { success: false, count: 0, planTitle: '', error: errorMessage };
    }
  }, [annotations, globalAttachments, setAnnotations, setGlobalAttachments, pasteApiUrl]);

  return {
    isSharedSession,
    isLoadingShared,
    shareUrl,
    shareUrlSize,
    answersUrl,
    shortShareUrl,
    isGeneratingShortUrl,
    shortUrlError,
    pendingSharedAnnotations,
    sharedGlobalAttachments,
    clearPendingSharedAnnotations,
    refreshShareUrl,
    generateShortUrl,
    importFromShareUrl,
    shareLoadError,
    clearShareLoadError,
  };
}
