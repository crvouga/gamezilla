import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { withDocumentPalette } from '@pkgs/ui-root-shared-ts/document-palette';
import { startupShellIssues } from '@pkgs/ui-root-shared-ts/startup-shell-check';
import { inlineDocumentFragments } from '@pkgs/vite-workspace-resolver-server-ts/inline-document-fragments';

const opening = inlineDocumentFragments(
  {
    'browser-opening.html': join(
      import.meta.dir,
      '../../../libs/app-root-client-ts/src/browser-opening.html'
    ),
    'browser-opening.css': join(
      import.meta.dir,
      '../../../pkgs/ui-root-client-ts/src/browser-opening.css'
    ),
  },
  withDocumentPalette
);

// regression: startup-shell-palette-drift
test('the opening document paints navigation in the product palette', async () => {
  const html = await Bun.file(join(import.meta.dir, '..', 'index.html')).text();
  expect(
    startupShellIssues(opening.transformIndexHtml.handler(html), 'product')
  ).toEqual([]);
});

// regression: boot-opening-layout-flash
// regression: startup-reset-and-action-shift
// regression: opening-spaces-action
// regression: opening-name-shifts-when-font-arrives
test('the opening document is one fixed overlay the app replaces in one frame, and keeps the app hidden until it reveals', async () => {
  const html = await Bun.file(join(import.meta.dir, '..', 'index.html')).text();
  const doc = new DOMParser().parseFromString(
    opening.transformIndexHtml.handler(html),
    'text/html'
  );
  const shell = doc.querySelector('[data-startup-shell]');
  expect(shell).not.toBeNull();
  expect([...(shell?.children ?? [])].map((child) => child.className)).toEqual([
    'startup-shell-logo',
    'startup-shell-name',
    'activity-socket',
  ]);
  expect(shell?.querySelector('h1.startup-shell-name')?.textContent).toBe(
    '%BRAND_NAME%'
  );
  expect(shell?.querySelector('.startup-shell-logo')?.textContent).toBe(
    '%BRAND_MARK%'
  );
  expect(doc.querySelectorAll('body script:not([type="module"])')).toHaveLength(
    0
  );
  expect(shell?.nextElementSibling?.id).toBe('root');
  expect(doc.head.textContent).toContain(
    '[data-startup-shell] ~ #root {\n  visibility: hidden;'
  );
  expect(doc.head.textContent).toContain('.startup-shell {');
  expect(doc.head.textContent).toMatch(
    /\.startup-shell \{[^}]*position: fixed;/
  );
  expect(doc.head.textContent).toMatch(
    /\.startup-shell \{[^}]*font-family: var\(--ui-font-system, system-ui, sans-serif\);/
  );
});

// regression: splash-spinner-shown-on-every-opening
test('the opening splash shows its activity indicator only once the startup is slow', async () => {
  const html = await Bun.file(join(import.meta.dir, '..', 'index.html')).text();
  const head =
    new DOMParser().parseFromString(
      opening.transformIndexHtml.handler(html),
      'text/html'
    ).head.textContent ?? '';
  expect(head).toMatch(
    /\.startup-shell \.activity-socket \{[^}]*visibility: hidden;/
  );
  expect(head).toMatch(
    /\.startup-shell-slow \.activity-socket \{[^}]*visibility: visible;/
  );
  expect(head.indexOf('.startup-shell .activity-socket {')).toBeLessThan(
    head.indexOf('.startup-shell-slow .activity-socket {')
  );
});

test('the opening reserves the indicator footprint before its SVG arrives', async () => {
  const html = await Bun.file(join(import.meta.dir, '..', 'index.html')).text();
  const doc = new DOMParser().parseFromString(
    opening.transformIndexHtml.handler(html),
    'text/html'
  );
  const socket = /\.startup-shell \.activity-socket\s*\{([^}]+)\}/.exec(
    doc.head.textContent ?? ''
  )?.[1];
  const indicator = doc.querySelector('.activity-socket svg');
  for (const dimension of ['width', 'height']) {
    const size = indicator?.getAttribute(dimension);
    expect(size).toBeTruthy();
    expect(socket).toContain(dimension + ': ' + size + 'px');
  }
});
