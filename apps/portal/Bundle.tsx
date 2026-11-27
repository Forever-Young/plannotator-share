/**
 * Custom (not upstream): a bundle is several documents sent for one review.
 * Text, Markdown and HTML open in the editor one at a time; PDFs and images are shown read-only.
 * The address bar keeps the bundle link, so it can be forwarded as it is.
 */
import React, { useEffect, useMemo, useState } from 'react';
import App from '@plannotator/editor';
import { RegionBoundary } from '@plannotator/ui/components/RegionBoundary';
import { copyTextToClipboard } from '@plannotator/ui/utils/clipboard';
import {
  bundleAnswer, libraryList, libraryRemove, libraryUpsert, loadDraft, portalBase, setBundleParent, setSourceOverride,
  type Bundle as BundleData,
} from '@plannotator/ui/utils/customSource';

const BAR = 44;

export function Bundle({ bundle, bundleUrl }: { bundle: BundleData; bundleUrl: string }): React.ReactElement {
  const key = `bundle:${bundleUrl}`;
  const storeKey = `plannotator-share:bundle-tab:${bundleUrl}`;
  const [active, setActive] = useState(() => {
    try {
      const n = Number(sessionStorage.getItem(storeKey));
      return Number.isInteger(n) && n >= 0 && n < bundle.docs.length ? n : 0;
    } catch {
      return 0;
    }
  });
  const [exporting, setExporting] = useState(false);
  const doc = bundle.docs[active];

  useEffect(() => {
    libraryUpsert({
      key,
      kind: 'bundle',
      source: bundleUrl,
      title: bundle.title,
      children: bundle.docs.map((d) => d.url),
      updatedAt: Date.now(),
    });
  }, [key, bundle, bundleUrl]);

  const choose = (i: number) => {
    setActive(i);
    try {
      sessionStorage.setItem(storeKey, String(i));
    } catch {
      /* fine */
    }
  };

  // Set before the editor mounts: its effects run before this component's.
  setBundleParent(key);
  setSourceOverride(doc.kind === 'pdf' || doc.kind === 'image' ? null : doc.url);

  const clearAll = () => {
    for (const d of bundle.docs) libraryRemove(d.url);
    libraryRemove(key);
    window.location.href = portalBase();
  };

  const counts = useMemo(() => bundle.docs.map((d) => (loadDraft(d.url)?.a.length ?? 0)), [bundle, active, exporting]);

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--background)', color: 'var(--foreground)' }}>
      <div
        style={{ height: BAR, flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px', borderBottom: '1px solid var(--border)', font: '13px system-ui, sans-serif' }}
      >
        <strong style={{ flex: '0 1 auto', minWidth: 0, maxWidth: '28vw', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={bundle.title}>
          {bundle.title}
        </strong>
        {/* Only the list of files scrolls; the buttons on the right stay on screen. */}
        <div
          role="tablist"
          aria-label={bundle.title}
          style={{ flex: '1 1 0', minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'thin', height: '100%' }}
        >
          {bundle.docs.map((d, i) => (
            <button
              key={d.url}
              role="tab"
              aria-selected={i === active}
              onClick={() => choose(i)}
              style={{
                flex: '0 0 auto', padding: '5px 10px', borderRadius: 6, whiteSpace: 'nowrap', cursor: 'pointer', color: 'inherit', font: 'inherit',
                border: '1px solid var(--border)', background: i === active ? 'color-mix(in srgb, var(--primary) 18%, transparent)' : 'transparent',
              }}
            >
              {d.name}
              {d.kind === 'pdf' || d.kind === 'image' ? ' (view only)' : counts[i] ? ` (${counts[i]})` : ''}
            </button>
          ))}
        </div>
        <div style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <button onClick={() => setExporting(true)} style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer', color: 'inherit', font: 'inherit', border: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
            Export all
          </button>
          <a href={portalBase()} style={{ opacity: 0.6, color: 'inherit', whiteSpace: 'nowrap' }}>Open another</a>
        </div>
      </div>
      <div style={{ flex: '1 1 auto', minHeight: 0, ['--pn-viewport-height' as string]: `calc(100dvh - ${BAR}px)` }}>
        {doc.kind === 'pdf' ? (
          <>
            <iframe key={doc.url} title={doc.name} src={doc.url} style={{ width: '100%', height: '100%', border: 0 }} />
          </>
        ) : doc.kind === 'image' ? (
          <div style={{ height: '100%', overflow: 'auto', textAlign: 'center', padding: 12 }}>
            <img key={doc.url} src={doc.url} alt={doc.name} style={{ maxWidth: '100%' }} />
          </div>
        ) : (
          <RegionBoundary name="Document" page>
            <App key={doc.url} />
          </RegionBoundary>
        )}
      </div>
      {exporting && (
        <ExportAll
          text={bundleAnswer(bundle, loadDraft)}
          count={bundle.docs.length}
          onCopied={() => {
            const entry = libraryList().find((e) => e.key === key);
            if (entry && !entry.exportedAt) libraryUpsert({ key, exportedAt: Date.now() });
          }}
          onClear={clearAll}
          onClose={() => setExporting(false)}
        />
      )}
      {(doc.kind === 'pdf' || doc.kind === 'image') && (
        <div style={{ position: 'fixed', right: 12, bottom: 12, font: '12px system-ui', opacity: 0.8 }}>
          <a href={doc.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>Open in a new tab</a> · read-only, cannot be annotated here
        </div>
      )}
    </div>
  );
}

const PANEL: React.CSSProperties = {
  background: 'var(--card, var(--background))', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 12,
  width: 'min(680px, calc(100vw - 24px))', maxHeight: 'calc(100dvh - 24px)', display: 'flex', flexDirection: 'column', gap: 12, padding: 16,
  font: '13px system-ui, sans-serif', boxShadow: '0 12px 40px rgba(0,0,0,.35)',
};
const BTN: React.CSSProperties = {
  padding: '6px 12px', borderRadius: 6, cursor: 'pointer', color: 'inherit', font: 'inherit', border: '1px solid var(--border)', background: 'transparent',
};
const DANGER: React.CSSProperties = { ...BTN, background: '#dc2626', borderColor: '#dc2626', color: '#fff' };

/** The text of every document's notes in a field, a Copy icon in its corner, and a separate, clearly marked Clear. */
function ExportAll(props: { text: string; count: number; onCopied: () => void; onClear: () => void; onClose: () => void }): React.ReactElement {
  const { text, count, onCopied, onClear, onClose } = props;
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async () => {
    const ok = await copyTextToClipboard(text);
    setFailed(!ok);
    setCopied(ok);
    if (ok) {
      onCopied();
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <div role="dialog" aria-modal="true" aria-label="Export all" style={PANEL}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: 15 }}>Export all</strong>
          <button onClick={onClose} aria-label="Close" style={{ ...BTN, border: 0, padding: 4, fontSize: 16 }}>✕</button>
        </div>
        <p style={{ margin: 0, opacity: 0.75 }}>The notes on every document, as text. Copy it and send it back.</p>
        <div style={{ position: 'relative', minHeight: 0, display: 'flex' }}>
          <textarea
            readOnly
            value={text}
            aria-label="Notes on all documents"
            onClick={(e) => (e.target as HTMLTextAreaElement).select()}
            style={{ width: '100%', height: 280, boxSizing: 'border-box', padding: '12px 44px 12px 12px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--muted, transparent)', color: 'inherit', font: '12px/1.5 ui-monospace, monospace', resize: 'vertical' }}
          />
          <button
            onClick={copy}
            aria-label={copied ? 'Copied' : 'Copy'}
            title={copied ? 'Copied' : 'Copy'}
            style={{ ...BTN, position: 'absolute', top: 8, right: 8, padding: 6, lineHeight: 0, background: 'var(--background)' }}
          >
            {copied ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
            )}
          </button>
        </div>
        {failed && <p role="status" style={{ margin: 0, color: '#ea580c' }}>The browser blocked copying. Select the text and copy it.</p>}
        {confirming ? (
          <div role="group" aria-label="Confirm clearing" style={{ border: '1px solid #dc2626', borderRadius: 8, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span>Remove the saved copies of {count} document{count === 1 ? '' : 's'} and all their notes from this browser? This cannot be undone.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setConfirming(false)} style={BTN}>Cancel</button>
              <button onClick={onClear} style={DANGER}>Clear</button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <button onClick={() => setConfirming(true)} style={{ ...BTN, borderColor: '#dc2626', color: '#dc2626' }}>Clear saved copies…</button>
            <button onClick={onClose} style={BTN}>Close</button>
          </div>
        )}
      </div>
    </div>
  );
}
