import { describe, expect, test } from 'bun:test';
import {
  appLink,
  devLinks,
  devLogPath,
  formatBootTiming,
  formatDurationMs,
  storybookLink,
} from './dev-links';

function checksAppLink(): void {
  const manifest = { webOrigin: 'http://127.0.0.1:5484', startedAtMs: 20 };
  expect(appLink(null, 10)).toBeNull();
  expect(appLink({ ...manifest, startedAtMs: 5 }, 10)).toBeNull();
  expect(appLink({ ...manifest, webOrigin: null }, 10)).toBeNull();
  expect(appLink(manifest, 10)).toBe('http://127.0.0.1:5484/');
}

function checksStorybookLink(): void {
  const record = {
    status: 'ready',
    pid: 7,
    localUrl: 'http://127.0.0.1:6006',
  };
  expect(storybookLink(null, () => true)).toBeNull();
  expect(
    storybookLink({ ...record, status: 'starting' }, () => true)
  ).toBeNull();
  expect(storybookLink(record, () => false)).toBeNull();
  expect(storybookLink(record, (pid) => pid === 7)).toBe(
    'http://127.0.0.1:6006/'
  );
}

function checksPlainCopyableLinks(): void {
  const args = {
    logPath: devLogPath('/a checkout/.cache/localhost-stack'),
    storybook: 'http://127.0.0.1:5802/',
    product: 'http://127.0.0.1:5800/',
  };
  expect(devLinks(args)).toEqual([
    'Logs: file:///a%20checkout/.cache/localhost-stack/dev.log',
    'Storybook: http://127.0.0.1:5802/',
    'Product: http://127.0.0.1:5800/',
  ]);
  expect(devLinks({ ...args, storybook: null, product: null })).toEqual([
    'Logs: file:///a%20checkout/.cache/localhost-stack/dev.log',
  ]);
}

function checksBootDurationFormatting(): void {
  expect(formatDurationMs(420)).toBe('420ms');
  expect(formatDurationMs(2430)).toBe('2.4s');
  expect(formatDurationMs(63_200)).toBe('1m 3.2s');
  const timing = formatBootTiming(4_800, [
    { label: 'install', ms: 0 },
    { label: 'prep', ms: 180 },
    { label: 'api', ms: 1_100 },
    { label: 'web', ms: 1_900 },
  ]);
  expect(timing).toBe('(4.8s — prep 180ms, api 1.1s, web 1.9s)');
  expect(
    devLinks({
      logPath: devLogPath('/a checkout/.cache/localhost-stack'),
      storybook: 'http://127.0.0.1:5802/',
      product: 'http://127.0.0.1:5800/',
      storybookTiming: formatBootTiming(9_700),
      productTiming: timing,
    })
  ).toEqual([
    'Logs: file:///a%20checkout/.cache/localhost-stack/dev.log',
    'Storybook: http://127.0.0.1:5802/ (9.7s)',
    'Product: http://127.0.0.1:5800/ (4.8s — prep 180ms, api 1.1s, web 1.9s)',
  ]);
}

describe('bun dev links', () => {
  test(
    'the app link waits for this boot to publish its web origin',
    checksAppLink
  );

  test(
    'the Storybook link waits for a live, ready launcher',
    checksStorybookLink
  );

  // regression: localhost-hidden-terminal-urls
  test(
    'prints only labeled, copyable URLs without status or terminal escape codes',
    checksPlainCopyableLinks
  );

  test(
    'formats boot durations and optional link timing suffixes without ANSI escapes',
    checksBootDurationFormatting
  );
});
