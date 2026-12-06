// @io-wall-ok build

import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { bootBrowserBugReports } from '@pkgs/feedback-client-ts/wall';
import '@pkgs/ui-root-client-ts/application.css';
import '@pkgs/ui-root-client-ts/fonts';
import { renderApplication } from '@pkgs/ui-root-client-ts/render-application';
import './polyfill-entry';
import './styles.css';

const root = document.getElementById('root');
assert.ok(root !== null, 'root element is missing');

bootBrowserBugReports({
  build: import.meta.env.VITE_COMMIT_HASH ?? 'unknown',
  endpoint: new URL('/api/bug-reports', location.origin).href,
  startApplication: async () => {
    root.replaceChildren();
    const { HarnessBoot } = await import('./harness-boot');
    const dispose = renderApplication(() => <HarnessBoot />, root);
    if (import.meta.hot) import.meta.hot.dispose(dispose);
  },
});
