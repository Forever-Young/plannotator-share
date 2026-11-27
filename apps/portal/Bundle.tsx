/**
 * Custom (not upstream): a bundle is several documents sent for one review.
 * Text, Markdown and HTML open in the editor one at a time; PDFs and images are shown read-only.
 * The address bar keeps the bundle link, so it can be forwarded as it is.
 */
import React, { useEffect, useMemo, useState } from 'react';
import App from '@plannotator/editor';
import { RegionBoundary } from '@plannotator/ui/components/RegionBoundary';
import { ImagePeek, type ImagePeekRow } from '@plannotator/ui/components/ImagePeek';
import { Icon } from '@plannotator/ui/components/inbox-thread/icons';
import './switcher.css';
import { copyTextToClipboard } from '@plannotator/ui/utils/clipboard';
import {
  bundleAnswer, libraryList, libraryRemove, libraryUpsert, loadDraft, portalBase, setBundleParent, setSourceOverride,
  type Bundle as BundleData,
} from '@plannotator/ui/utils/customSource';

const BAR = 44;
const KIND_LABEL: Record<string, string> = { markdown: 'MD', text: 'TXT', html: 'HTML', pdf: 'PDF', image: 'IMG' };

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
  const [menu, setMenu] = useState(false);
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
    setMenu(false);
    if (i < 0 || i >= bundle.docs.length || i === active) return;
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

  const [narrow, setNarrow] = useState(() => window.innerWidth < 640);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < 640);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const peekRows: ImagePeekRow[] = [
    {
      key: 'files',
      label: narrow ? bundle.title : 'Files', // a phone's bar has no room for the title
      items: bundle.docs.map((d, i) => ({
        key: d.url,
        name: d.name,
        thumb: d.kind === 'image' ? d.url : null,
        tile: (/\.([A-Za-z0-9]{1,5})$/.exec(d.name)?.[1] ?? KIND_LABEL[d.kind]).toUpperCase(),
        count: counts[i],
        attached: true,
      })),
    },
  ];

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--background)', color: 'var(--foreground)' }}>
      <div
        style={{ height: BAR, flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 10, padding: '0 8px', borderBottom: '1px solid var(--border)', font: '13px system-ui, sans-serif', position: 'relative', zIndex: menu ? 1000 : 'auto' }}
      >
        <strong style={{ flex: '0 100 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={bundle.title}>
          {bundle.title}
        </strong>
        {/* The stock Inbox stepper: ‹ 2 of 4 · name ⌄ ›, with its picture list as the dropdown. */}
        <nav className="ib-stepper" aria-label="Documents in this review" style={{ flex: '0 1 auto', minWidth: 0 }}>
          <span className="ib-stepbox">
            <button type="button" className="ib-stepbtn" aria-label="Previous document" aria-disabled={active === 0 ? 'true' : undefined} title={active > 0 ? `Previous: ${bundle.docs[active - 1].name}` : 'This is the first document'} onClick={() => choose(active - 1)}>
              <Icon name="chevL" size={15} />
            </button>
            <button
              type="button"
              className="ib-steppos"
              aria-haspopup="grid"
              aria-expanded={menu}
              aria-label="Documents"
              onClick={() => setMenu((m) => !m)}
              data-peek-opener=""
            >
              <span className="ib-stepn">{active + 1} of {bundle.docs.length}</span>
              <span className="ib-stepn" aria-hidden="true">·</span>
              <span className="ib-stepnm">{doc.name}</span>
              <span className={`ib-stepchev${menu ? ' ib-on' : ''}`} aria-hidden="true"><Icon name="chevD" size={13} /></span>
            </button>
            <button type="button" className="ib-stepbtn" aria-label="Next document" aria-disabled={active === bundle.docs.length - 1 ? 'true' : undefined} title={active < bundle.docs.length - 1 ? `Next: ${bundle.docs[active + 1].name}` : 'This is the last document'} onClick={() => choose(active + 1)}>
              <Icon name="chevR" size={15} />
            </button>
          </span>
          {menu && (
            <div className="ib-filepeek" data-step-list="">
              <ImagePeek
                rows={peekRows}
                current={doc.url}
                onPick={(k) => choose(bundle.docs.findIndex((d) => d.url === k))}
                onClose={() => setMenu(false)}
                variant={narrow ? 'sheet' : 'popover'}
                label="Documents"
              />
            </div>
          )}
        </nav>
        <span style={{ flex: 1 }} />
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
