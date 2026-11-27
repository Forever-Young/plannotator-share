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
  const [note, setNote] = useState('');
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
    setNote('');
    try {
      sessionStorage.setItem(storeKey, String(i));
    } catch {
      /* fine */
    }
  };

  // Set before the editor mounts: its effects run before this component's.
  setBundleParent(key);
  setSourceOverride(doc.kind === 'pdf' || doc.kind === 'image' ? null : doc.url);

  const exportAll = async () => {
    const text = bundleAnswer(bundle, loadDraft);
    if (!(await copyTextToClipboard(text))) return setNote('Copy was blocked by the browser.');
    setNote('Copied the annotations of every document.');
    const entry = libraryList().find((e) => e.key === key);
    if (entry && !entry.exportedAt) {
      libraryUpsert({ key, exportedAt: Date.now() });
      if (window.confirm('Copied. These documents and their annotations are also saved in this browser.\n\nOK = remove the saved copies now.\nCancel = keep them (you can remove them later from the start page).')) {
        for (const d of bundle.docs) libraryRemove(d.url);
        libraryRemove(key);
        window.location.href = portalBase();
      }
    }
  };

  const counts = useMemo(() => bundle.docs.map((d) => (loadDraft(d.url)?.a.length ?? 0)), [bundle, active, note]);

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--background)', color: 'var(--foreground)' }}>
      <div
        role="tablist"
        aria-label={bundle.title}
        style={{ height: BAR, flex: '0 0 auto', display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px', overflowX: 'auto', borderBottom: '1px solid var(--border)', font: '13px system-ui, sans-serif' }}
      >
        <strong style={{ marginRight: 8, whiteSpace: 'nowrap' }}>{bundle.title}</strong>
        {bundle.docs.map((d, i) => (
          <button
            key={d.url}
            role="tab"
            aria-selected={i === active}
            onClick={() => choose(i)}
            style={{
              padding: '5px 10px', borderRadius: 6, whiteSpace: 'nowrap', cursor: 'pointer', color: 'inherit', font: 'inherit',
              border: '1px solid var(--border)', background: i === active ? 'color-mix(in srgb, var(--primary) 18%, transparent)' : 'transparent',
            }}
          >
            {d.name}
            {d.kind === 'pdf' || d.kind === 'image' ? ' (view only)' : counts[i] ? ` (${counts[i]})` : ''}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        {note && <span style={{ opacity: 0.7, whiteSpace: 'nowrap' }}>{note}</span>}
        <button onClick={exportAll} style={{ padding: '5px 10px', borderRadius: 6, cursor: 'pointer', color: 'inherit', font: 'inherit', border: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
          Export all
        </button>
        <a href={portalBase()} style={{ opacity: 0.6, color: 'inherit', whiteSpace: 'nowrap' }}>Open another</a>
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
      {(doc.kind === 'pdf' || doc.kind === 'image') && (
        <div style={{ position: 'fixed', right: 12, bottom: 12, font: '12px system-ui', opacity: 0.8 }}>
          <a href={doc.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>Open in a new tab</a> · read-only, cannot be annotated here
        </div>
      )}
    </div>
  );
}
