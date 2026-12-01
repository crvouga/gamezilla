import { afterEach, expect, test } from 'bun:test';
import {
  MODULE_REFRESH_TIMEOUT_MS,
  refreshStartupModules,
  startupModuleUrls,
} from '@libs/app-root-client-ts/refresh-startup-modules';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

function addToDocument(markup: string): void {
  document.head.insertAdjacentHTML('beforeend', markup);
}

// regression: missing-asset-served-as-immutable-html
test('the modules and styles the page starts from are listed once, same origin only', () => {
  const origin = new URL(document.baseURI).origin;
  addToDocument(`
    <link rel="modulepreload" href="/assets/space-classes-DzzuQ2xS.js">
    <link rel="modulepreload" href="/assets/space-classes-DzzuQ2xS.js">
    <link rel="stylesheet" href="/assets/index-CvVCyPSu.css">
    <link rel="modulepreload" href="https://cdn.example.test/other.js">
    <link rel="icon" href="/favicon.ico">
    <script type="module" src="/assets/index-R5Mb9FxZ.js"></script>
    <script src="/classic.js"></script>
  `);
  expect(startupModuleUrls(document)).toEqual([
    `${origin}/assets/space-classes-DzzuQ2xS.js`,
    `${origin}/assets/index-CvVCyPSu.css`,
    `${origin}/assets/index-R5Mb9FxZ.js`,
  ]);
});

// regression: missing-asset-served-as-immutable-html
test('every startup module is re-fetched past the HTTP cache so a cached HTML copy is replaced', async () => {
  addToDocument(`
    <link rel="modulepreload" href="/assets/element-targets-Drog8A--.js">
    <script type="module" src="/assets/index-R5Mb9FxZ.js"></script>
  `);
  const requests: { url: string; cache: string }[] = [];
  await refreshStartupModules({
    document,
    timers: createHarnessClock().timers,
    fetch: async (url, init) => {
      requests.push({ url, cache: init.cache });
    },
  });
  expect(requests.map((request) => request.cache)).toEqual([
    'reload',
    'reload',
  ]);
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    '/assets/element-targets-Drog8A--.js',
    '/assets/index-R5Mb9FxZ.js',
  ]);
});

test('a failed or stalled re-fetch never blocks the reload', async () => {
  addToDocument(`
    <link rel="modulepreload" href="/assets/a.js">
    <link rel="modulepreload" href="/assets/b.js">
  `);
  const time = createHarnessClock();
  let aborted = false;
  const settled = refreshStartupModules({
    document,
    timers: time.timers,
    fetch: (url, init) => {
      if (url.endsWith('/a.js')) return Promise.reject(new Error('offline'));
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
      });
    },
  });
  time.clock.advance(MODULE_REFRESH_TIMEOUT_MS);
  await settled;
  expect(aborted).toBe(true);
});
