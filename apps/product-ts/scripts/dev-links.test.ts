import { describe, expect, test } from 'bun:test';
import { appLink, devLinks, devLogPath, storybookLink } from './dev-links';

describe('bun dev links', () => {
  test('the app link waits for this boot to publish its web origin', () => {
    const manifest = { webOrigin: 'http://127.0.0.1:5484', startedAtMs: 20 };
    expect(appLink(null, 10)).toBeNull();
    expect(appLink({ ...manifest, startedAtMs: 5 }, 10)).toBeNull();
    expect(appLink({ ...manifest, webOrigin: null }, 10)).toBeNull();
    expect(appLink(manifest, 10)).toBe('http://127.0.0.1:5484/');
  });

  test('the Storybook link waits for a live, ready launcher', () => {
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
  });

  // regression: localhost-hidden-terminal-urls
  test('prints only labeled, copyable URLs without status or terminal escape codes', () => {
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
  });
});
