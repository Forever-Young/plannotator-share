// Modified from upstream Plannotator (see custom/CHANGES.md): start page and a way back to it.
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from '@plannotator/editor';
import '@plannotator/editor/styles';
import { onCaughtRenderError, RegionBoundary } from '@plannotator/ui/components/RegionBoundary';
import { portalBase } from '@plannotator/ui/utils/customSource';
import { Landing, shouldShowLanding } from './Landing';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement, { onCaughtError: onCaughtRenderError });
if (shouldShowLanding()) {
  // Custom: nothing to open yet, so show the start page instead of an empty editor.
  root.render(<Landing />);
} else {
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
}
