// @io-wall-ok environment
import { serveBrowserProcess } from '@pkgs/ui-testing-bun-webview-server-ts/browser-process-server';
import { openBrowserTab } from './live-browser-tab';

const viewport = process.env['JOURNEY_CAPTURE_VIEWPORT'];

function liveTargetOrigins(value: unknown): {
  webOrigin: string;
  apiOrigin: string;
} {
  if (typeof value !== 'object' || value === null)
    throw new Error('The browser target must be an object');
  const webOrigin: unknown = Reflect.get(value, 'webOrigin');
  const apiOrigin: unknown = Reflect.get(value, 'apiOrigin');
  if (typeof webOrigin !== 'string' || typeof apiOrigin !== 'string')
    throw new Error('The browser target needs a webOrigin and an apiOrigin');
  return { webOrigin, apiOrigin };
}

serveBrowserProcess((target: unknown) =>
  openBrowserTab(
    liveTargetOrigins(target),
    undefined,
    viewport === 'phone' || viewport === 'desktop' ? viewport : undefined
  )
);
