// @io-wall-ok network
import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  categoryScores,
  layoutShiftFailures,
  lighthouseFailures,
  performanceDiagnostics,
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

test('any layout shift fails, however high the performance score', () => {
  const report = (numericValue?: number) => ({
    audits: {
      'cumulative-layout-shift':
        numericValue === undefined ? {} : { score: 1, numericValue },
    },
  });
  expect(layoutShiftFailures(report(0))).toEqual([]);
  expect(layoutShiftFailures(report(0.01))).toEqual([
    'cumulative-layout-shift 0.01 must be 0',
  ]);
  expect(layoutShiftFailures(report())).toEqual([
    'Lighthouse report has no cumulative-layout-shift',
  ]);
});

test('a Lighthouse report with no score names why Lighthouse could not score it', () => {
  expect(() =>
    categoryScores({
      runtimeError: { code: 'NO_FCP', message: 'The page did not paint.' },
      categories: { performance: { score: null } },
    })
  ).toThrow('no performance score (NO_FCP: The page did not paint.)');
});

test('a report with no score names the audits that errored', () => {
  expect(() =>
    categoryScores({
      categories: { performance: { score: null } },
      audits: {
        'largest-contentful-paint': {
          scoreDisplayMode: 'error',
          errorMessage: 'NO_LCP',
        },
        'speed-index': { scoreDisplayMode: 'numeric', score: 1 },
      },
    })
  ).toThrow('no performance score (largest-contentful-paint: NO_LCP)');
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
    const health = await fetch(new URL('/api/health', site.url));
    expect(health.status).toBe(200);
    expect(health.headers.get('content-type')).toContain('application/json');
    expect(await health.json()).toEqual({ ok: true });
    expect(await (await fetch(new URL('/play', site.url))).text()).toContain(
      'Play.'
    );
  } finally {
    await site.close();
  }
});

const SLOW_REPORT: Parameters<typeof performanceDiagnostics>[0] = {
  audits: {
    'largest-contentful-paint': { score: 0.2, displayValue: '6.1 s' },
    'total-blocking-time': { score: 0.4, displayValue: '900 ms' },
    'unused-javascript': {
      score: 0,
      displayValue: 'Potential savings of 800 KiB',
      details: { overallSavingsMs: 1200.4 },
    },
    'bootup-time': {
      score: 1,
      details: {
        items: [
          { url: 'Unattributable', total: 12.6 },
          { url: 'http://127.0.0.1:1/assets/main-a.js?x=1', total: 800 },
        ],
      },
    },
    'network-requests': {
      score: 1,
      details: {
        items: [
          {
            url: 'http://127.0.0.1:1/api/query',
            statusCode: 200,
            transferSize: 512,
            networkRequestTime: 10.4,
            networkEndTime: 90.2,
          },
        ],
      },
    },
    'long-tasks': {
      score: 1,
      details: {
        items: [
          {
            url: 'http://127.0.0.1:1/assets/main-a.js',
            duration: 900.2,
            startTime: 3000,
          },
        ],
      },
    },
    metrics: {
      score: 1,
      details: { items: [{ observedLoad: 4200.4, observedLabel: 'x' }] },
    },
    'uses-text-compression': { score: 1, displayValue: 'fine' },
    'no-display-value': { score: 0 },
  },
};

test('a failing performance audit reports its metrics and what each slow audit costs', () => {
  expect(performanceDiagnostics(SLOW_REPORT)).toEqual([
    'largest-contentful-paint 6.1 s',
    'total-blocking-time 900 ms',
    'unused-javascript Potential savings of 800 KiB saves 1200 ms',
    'bootup-time Unattributable 13',
    'bootup-time /assets/main-a.js?x=1 800',
    'long-task /assets/main-a.js 900 ms at 3000 ms',
    'metrics observedLoad 4200',
    'requests 1 of which 0 hashed scripts totalling 0 B',
    'request 200 /api/query 512 B at 10-90 ms',
  ]);
});

test('a failing performance audit shows when the main thread was busy and what the console reported', () => {
  expect(
    performanceDiagnostics({
      audits: {
        'main-thread-tasks': {
          score: 1,
          details: {
            items: [
              { duration: 300, startTime: 100 },
              { duration: 200.4, startTime: 900 },
              { duration: 50, startTime: 12_400 },
              { duration: 900, startTime: -4_000 },
            ],
          },
        },
        'errors-in-console': {
          score: 0,
          details: {
            items: [
              {
                description: 'SharedWorker handshake timed out',
                sourceLocation: {
                  url: 'http://127.0.0.1:1/assets/main-a.js',
                  line: 7,
                },
              },
            ],
          },
        },
      },
    })
  ).toEqual([
    'main-thread task 900 ms at -4000 ms',
    'main-thread task 300 ms at 100 ms',
    'main-thread task 200 ms at 900 ms',
    'main-thread task 50 ms at 12400 ms',
    'busy 0-1 s 500 ms',
    'busy 12-13 s 50 ms',
    'console /assets/main-a.js:7 SharedWorker handshake timed out',
    'requests 0 of which 0 hashed scripts totalling 0 B',
  ]);
});
