// Modified from upstream Plannotator (see custom/CHANGES.md): start page and a way back to it.
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@plannotator/editor';
import '@plannotator/editor/styles';
import { onCaughtRenderError, RegionBoundary } from '@plannotator/ui/components/RegionBoundary';
import { docKindFor, parseBundle, portalBase, sourceUrlFromLocation } from '@plannotator/ui/utils/customSource';
import { Bundle } from './Bundle';
import { Landing, shouldShowLanding } from './Landing';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement, { onCaughtError: onCaughtRenderError });

const renderEditor = () =>
  root.render(
    <React.StrictMode>
      {/* The last resort: a draw that throws past every region's own boundary never leaves the page blank. */}
      <RegionBoundary name="Plan review" page>
        <App />
      </RegionBoundary>
      {/* Custom: a way back to the start page. */}
      <a
        href={portalBase()}
        style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 40, fontSize: 12, opacity: 0.6, color: 'inherit' }}
      >
        Open another
      </a>
    </React.StrictMode>
  );

if (shouldShowLanding()) {
  // Custom: nothing to open yet, so show the start page instead of an empty editor.
  root.render(<Landing />);
} else {
  // Custom: a source link may be a bundle (several documents); anything else opens in the editor.
  const sourceUrl = sourceUrlFromLocation(window.location);
  const fileName = sourceUrl ? decodeURIComponent(new URL(sourceUrl).pathname.split('/').pop() || sourceUrl) : '';
  const fileKind = sourceUrl ? docKindFor(fileName) : null;
  if (sourceUrl && (fileKind === 'pdf' || fileKind === 'image')) {
    // A link straight to a PDF or an image: show it, read-only, like a one-file bundle.
    root.render(<Bundle bundle={{ title: fileName, docs: [{ name: fileName, url: sourceUrl, kind: fileKind }] }} bundleUrl={sourceUrl} />);
  } else if (sourceUrl && /\.json(\?|$)/i.test(sourceUrl)) {
    fetch(sourceUrl)
      .then((r) => (r.ok ? r.text() : ''))
      .then((body) => {
        const bundle = parseBundle(body, sourceUrl);
        if (bundle) root.render(<Bundle bundle={bundle} bundleUrl={sourceUrl} />);
        else renderEditor();
      })
      .catch(renderEditor);
  } else {
    renderEditor();
  }
}
