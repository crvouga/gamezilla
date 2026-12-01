// @io-wall-ok network
import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  categoryScores,
  lighthouseFailures,
  startDistServer,
} from './lighthouse-audit';

test('a Lighthouse report fails any category under 90', () => {
  const scores = categoryScores({
    categories: {
      performance: { score: 0.91 },
      accessibility: { score: 1 },
      'best-practices': { score: 1 },
      seo: { score: 0.89 },
    },
  });
  expect(scores).toEqual({
    performance: 91,
    accessibility: 100,
    'best-practices': 100,
    seo: 89,
  });
  expect(lighthouseFailures(scores)).toEqual(['seo 89 is below 90']);
});

test('a Lighthouse report with no score names why Lighthouse could not score it', () => {
  expect(() =>
    categoryScores({
      runtimeError: { code: 'NO_FCP', message: 'The page did not paint.' },
      categories: { performance: { score: null } },
    })
  ).toThrow('no performance score (NO_FCP: The page did not paint.)');
});

test('the audit server serves robots.txt and the app document', async () => {
  const dist = mkdtempSync(join(tmpdir(), 'lighthouse-dist-'));
  writeFileSync(
    join(dist, 'index.html'),
    '<!doctype html><title>Game</title><meta name="description" content="Play.">'
  );
  const site = await startDistServer(dist);
  try {
    expect(await (await fetch(`${site.url}robots.txt`)).text()).toBe(
      'User-agent: *\nAllow: /\n'
    );
    expect(await (await fetch(new URL('/play', site.url))).text()).toContain(
      'Play.'
    );
  } finally {
    await site.close();
  }
});
