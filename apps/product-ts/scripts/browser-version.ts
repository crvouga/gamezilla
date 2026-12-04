// @io-wall-ok process
import {
  chromeVersion,
  findChrome,
} from '@pkgs/ui-testing-bun-webview-server-ts/test-browser';

if (import.meta.main) {
  const path = findChrome();
  process.stdout.write(
    `${JSON.stringify({ chrome: path === null ? null : chromeVersion(path) })}\n`
  );
}
