import { describe, expect, test } from 'bun:test';
import { fontPreloadTags } from '@pkgs/vite-workspace-resolver-server-ts/preload-font';

describe('fontPreloadTags', () => {
  const bundle = {
    a: {
      type: 'asset',
      fileName: 'assets/fredoka-latin-wght-normal-AbC1.woff2',
    },
    b: {
      type: 'asset',
      fileName: 'assets/fredoka-latin-ext-wght-normal-x.woff2',
    },
    c: {
      type: 'asset',
      fileName: 'assets/nunito-sans-latin-wght-normal-y.woff2',
    },
    d: { type: 'chunk', fileName: 'assets/fredoka-latin-wght-normal.js' },
  } as const;

  test('preloads only the matching woff2 assets', () => {
    expect(
      fontPreloadTags({
        bundle,
        pattern: /fredoka-latin-wght-normal/,
        base: '/',
      })
    ).toEqual([
      {
        tag: 'link',
        attrs: {
          rel: 'preload',
          as: 'font',
          type: 'font/woff2',
          crossorigin: true,
          href: '/assets/fredoka-latin-wght-normal-AbC1.woff2',
        },
        injectTo: 'head',
      },
    ]);
  });
});
