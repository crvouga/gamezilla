import { expect, test } from 'bun:test';
import { layoutGeometryViolations } from './layout-geometry';

function css(text: string): readonly string[] {
  return layoutGeometryViolations([
    { path: 'pkgs/x-client-ts/src/x.css', text },
  ]);
}

function tsx(
  text: string,
  path = 'libs/x-client-ts/src/x.tsx'
): readonly string[] {
  return layoutGeometryViolations([{ path, text }]);
}

const CHECK = 'pkgs/ui-root-harness-ts/tests/storybook/x/integration.checks.ts';

test.each([
  '.a { transition: width 200ms; }',
  '.a { transition: opacity 1s, height 1s; }',
  '.a { transition: all 1s; }',
  '.a { transition-property: margin-top; }',
  '.a {\n  transition:\n    color 1s,\n    grid-template-columns var(--d) cubic-bezier(0, 0, 1, 1);\n}',
])('a layout transition is refused: %s', (style) => {
  expect(css(style)).toHaveLength(1);
});

test.each([
  '.a { transition: transform 1s, opacity 1s, background-color 1s; }',
  '.a { transition: none; }',
  '.a { transition: stroke-width 1s; }',
  '.a { transition-duration: 1s; }',
  '/* transition: width 1s */ .a { color: red; }',
])('a paint-only transition is accepted: %s', (style) => {
  expect(css(style)).toEqual([]);
});

test('keyframes may only move by transform', () => {
  expect(
    css('@keyframes grow { from { height: 0; } to { height: 10px; } }')
  ).toHaveLength(2);
  expect(
    css('@keyframes rise { from { transform: translateY(1px); opacity: 0; } }')
  ).toEqual([]);
});

test('every font face is optional', () => {
  expect(css('@font-face { font-family: X; }')).toHaveLength(1);
  expect(
    css('@font-face { font-family: X; font-display: swap; }')
  ).toHaveLength(1);
  expect(css('@font-face { font-family: X; font-display: optional; }')).toEqual(
    []
  );
  expect(tsx("new FontFace('X', 'url(x)')")).toHaveLength(1);
});

test.each(['img', 'iframe', 'video', 'embed'])(
  'a raw <%s> must reserve its size',
  (tag) => {
    expect(tsx(`export const A = () => <${tag} src={s} />;`)).toHaveLength(1);
    expect(
      tsx(`export const A = () => <${tag} src={s} width={4} />;`)
    ).toHaveLength(1);
    expect(
      tsx(`export const A = () => <${tag} src={s} width={4} height={3} />;`)
    ).toEqual([]);
    expect(
      tsx(
        `export const A = () => <${tag} src={s} style={{ width: '4px', height: '3px' }} />;`
      )
    ).toEqual([]);
  }
);

test('layout motion is refused in classes and scripts', () => {
  expect(tsx("const c = 'box transition-all';")).toHaveLength(1);
  expect(tsx("const c = 'box hover:transition-[height]';")).toHaveLength(1);
  expect(tsx("const c = 'box transition-[opacity,transform]';")).toEqual([]);
  expect(tsx("const c = 'box transition-colors';")).toEqual([]);
  expect(tsx('e.animate([{ height: 0 }, { height: 9 }], 200);')).toHaveLength(
    1
  );
  expect(tsx('e.animate({ maxHeight: [0, 9] }, 200);')).toHaveLength(1);
  expect(tsx("e.animate([{ transform: 'none' }], 200);")).toEqual([]);
});

test.each([
  'window.PerformanceObserver = Fake;',
  "Object.defineProperty(window, 'PerformanceObserver', {});",
  "Reflect.set(window, 'PerformanceObserver', Fake);",
  "delete window['__layoutStability'];",
  "window['__reportLayoutStability'] = () => {};",
])('the monitor cannot be tampered with, even in a test: %s', (code) => {
  expect(tsx(code, CHECK)).toHaveLength(1);
  expect(tsx(code)).toHaveLength(1);
});

test('a browser check runs on the instrumented test runner', () => {
  expect(tsx("import { test } from '@playwright/test';", CHECK)).toHaveLength(
    1
  );
  expect(tsx("import { chromium } from 'playwright';", CHECK)).toHaveLength(1);
  expect(
    tsx("import * as runner from '@playwright/test';", CHECK)
  ).toHaveLength(1);
  expect(tsx("import type { Page } from '@playwright/test';", CHECK)).toEqual(
    []
  );
  expect(
    tsx("import { type Page, type Locator } from '@playwright/test';", CHECK)
  ).toEqual([]);
  expect(
    tsx("import { test } from '../../../storybook/browser-test';", CHECK)
  ).toEqual([]);
  expect(
    tsx('const mine = test.extend({ layoutStability: async () => {} });', CHECK)
  ).toHaveLength(1);
});
