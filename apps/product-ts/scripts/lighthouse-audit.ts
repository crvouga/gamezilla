// @io-wall-ok filesystem process environment
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findChrome } from '@pkgs/ui-testing-bun-webview-server-ts/test-browser';
import { liveScreenPaths } from '../src/live-screen-paths';
import { startDistServer } from './lighthouse-dist-server';
import {
  type AuditRun,
  auditRuns,
  layoutShiftFailures,
} from './lighthouse-layout-shift';
import { routeShiftFailures } from './lighthouse-route-shift';

const CATEGORIES = [
  'performance',
  'accessibility',
  'best-practices',
  'seo',
] as const;

const FLOOR = 90;

type LighthouseReport = {
  readonly runtimeError?: {
    readonly code?: string;
    readonly message?: string;
  } | null;
  readonly categories?: Readonly<
    Record<string, { readonly score?: number | null }>
  >;
  readonly audits?: Readonly<Record<string, LighthouseAudit>>;
};

type LighthouseAudit = {
  readonly title?: string;
  readonly score?: number | null;
  readonly scoreDisplayMode?: string;
  readonly errorMessage?: string;
  readonly numericValue?: number;
  readonly numericUnit?: string;
  readonly displayValue?: string;
  readonly details?: {
    readonly overallSavingsMs?: number;
    readonly items?: readonly (LighthouseItem &
      Readonly<Record<string, unknown>>)[];
  };
};

type LighthouseItem = {
  readonly url?: string;
  readonly statusCode?: number;
  readonly transferSize?: number;
  readonly networkRequestTime?: number;
  readonly networkEndTime?: number;
  readonly total?: number;
  readonly scripting?: number;
  readonly scriptParseCompile?: number;
  readonly duration?: number;
  readonly startTime?: number;
  readonly group?: string;
  readonly groupLabel?: string;
  readonly wastedBytes?: number;
  readonly description?: string;
  readonly sourceLocation?: { readonly url?: string; readonly line?: number };
};

const METRIC_AUDITS = [
  'first-contentful-paint',
  'largest-contentful-paint',
  'total-blocking-time',
  'cumulative-layout-shift',
  'speed-index',
  'interactive',
] as const;

const DIAGNOSTIC_LIMIT = 12;
const REQUEST_LIMIT = 150;
const COST_LIMIT = 10;
const BUSY_WINDOW_MS = 1_000;

type Audits = Readonly<Record<string, LighthouseAudit>>;

function shortUrl(url: string | undefined): string {
  if (url === undefined || !URL.canParse(url)) return url ?? 'unknown';
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`.slice(0, 90);
}

function requestLine(item: LighthouseItem): string {
  const start = Math.round(item.networkRequestTime ?? 0);
  const end = Math.round(item.networkEndTime ?? 0);
  return `request ${String(item.statusCode)} ${shortUrl(item.url)} ${String(item.transferSize)} B at ${String(start)}-${String(end)} ms`;
}

function isHashedScript(item: LighthouseItem): boolean {
  return (
    item.statusCode === 200 && /^\/assets\/[^/]+\.js$/.test(shortUrl(item.url))
  );
}

function scriptLine(item: LighthouseItem): string {
  return `script ${shortUrl(item.url)} ${String(item.transferSize)} B`;
}

function taskLine(item: LighthouseItem): string {
  return `long-task ${shortUrl(item.url)} ${String(Math.round(item.duration ?? 0))} ms at ${String(Math.round(item.startTime ?? 0))} ms`;
}

function mainThreadLine(item: LighthouseItem): string {
  return `main-thread ${item.groupLabel ?? item.group ?? 'task'} ${String(Math.round(item.duration ?? 0))} ms at ${String(Math.round(item.startTime ?? 0))} ms`;
}

function mainThreadLines(audits: Audits): readonly string[] {
  return [...(audits['main-thread-tasks']?.details?.items ?? [])]
    .sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))
    .slice(0, COST_LIMIT * 2)
    .map(mainThreadLine);
}

function busyLines(audits: Audits): readonly string[] {
  const busy = new Map<number, number>();
  for (const task of audits['main-thread-tasks']?.details?.items ?? []) {
    const start = task.startTime ?? 0;
    if (start < 0) continue;
    const window = Math.floor(start / BUSY_WINDOW_MS);
    busy.set(window, (busy.get(window) ?? 0) + (task.duration ?? 0));
  }
  return [...busy]
    .sort(([a], [b]) => a - b)
    .map(
      ([window, ms]) =>
        `busy ${String(window)}-${String(window + 1)} s ${String(Math.round(ms))} ms`
    );
}

function consoleLines(audits: Audits): readonly string[] {
  return (audits['errors-in-console']?.details?.items ?? [])
    .slice(0, COST_LIMIT)
    .map(
      (item) =>
        `console ${shortUrl(item.sourceLocation?.url)}:${String(item.sourceLocation?.line ?? 0)} ${(item.description ?? '').slice(0, 160)}`
    );
}

function recordLines(audits: Audits, id: string): readonly string[] {
  const record = audits[id]?.details?.items?.[0] ?? {};
  return Object.entries(record)
    .filter(([, value]) => typeof value === 'number')
    .map(([key, value]) => `${id} ${key} ${String(Math.round(Number(value)))}`);
}

function requestLines(audits: Audits): readonly string[] {
  const requests = audits['network-requests']?.details?.items ?? [];
  const scripts = requests.filter(isHashedScript);
  const scriptBytes = scripts.reduce(
    (total, item) => total + (item.transferSize ?? 0),
    0
  );
  return [
    `requests ${String(requests.length)} of which ${String(scripts.length)} hashed scripts totalling ${String(scriptBytes)} B`,
    ...[...scripts]
      .sort((a, b) => (b.transferSize ?? 0) - (a.transferSize ?? 0))
      .slice(0, COST_LIMIT)
      .map(scriptLine),
    ...requests
      .filter((item) => !isHashedScript(item))
      .slice(0, REQUEST_LIMIT)
      .map(requestLine),
  ];
}

function costLines(
  audits: Audits,
  id: string,
  field: 'total' | 'wastedBytes'
): readonly string[] {
  return (audits[id]?.details?.items ?? [])
    .slice(0, COST_LIMIT)
    .map(
      (item) =>
        `${id} ${shortUrl(item.url)} ${String(Math.round(item[field] ?? 0))}`
    );
}

function erroredAudits(report: LighthouseReport): readonly string[] {
  return Object.entries(report.audits ?? {})
    .filter(([, audit]) => audit.scoreDisplayMode === 'error')
    .map(([id, audit]) => `${id}: ${audit.errorMessage ?? 'no message'}`);
}

function runtimeErrorSuffix(report: LighthouseReport): string {
  const error = report.runtimeError;
  const audits = erroredAudits(report);
  const reasons = [
    ...(error === undefined || error === null
      ? []
      : [`${error.code ?? 'RUNTIME_ERROR'}: ${error.message ?? 'no message'}`]),
    ...audits,
  ];
  return reasons.length === 0 ? '' : ` (${reasons.join('; ')})`;
}

type Category = (typeof CATEGORIES)[number];

export function categoryScores(
  report: LighthouseReport
): Record<Category, number> {
  const scoreOf = (category: Category): number => {
    const score = report.categories?.[category]?.score;
    if (typeof score !== 'number')
      throw new Error(
        `Lighthouse report has no ${category} score${runtimeErrorSuffix(report)}`
      );
    return Math.round(score * 100);
  };
  return {
    performance: scoreOf('performance'),
    accessibility: scoreOf('accessibility'),
    'best-practices': scoreOf('best-practices'),
    seo: scoreOf('seo'),
  };
}

export function lighthouseFailures(
  scores: Readonly<Record<string, number>>,
  floor = FLOOR
): readonly string[] {
  return CATEGORIES.filter((category) => (scores[category] ?? 0) < floor).map(
    (category) =>
      `${category} ${String(scores[category])} is below ${String(floor)}`
  );
}

function metricLine(id: string, audit: LighthouseAudit): string {
  return `${id} ${audit.displayValue ?? String(audit.numericValue)}`;
}

function failingAuditLine([id, audit]: readonly [
  string,
  LighthouseAudit,
]): string {
  const savings = audit.details?.overallSavingsMs;
  const saved =
    savings === undefined ? '' : ` saves ${String(Math.round(savings))} ms`;
  return `${id} ${audit.displayValue ?? ''}${saved}`.trimEnd();
}

function isSlowAudit([id, audit]: readonly [string, LighthouseAudit]): boolean {
  return (
    !METRIC_AUDITS.some((metric) => metric === id) &&
    typeof audit.score === 'number' &&
    audit.score < 0.9 &&
    audit.displayValue !== undefined
  );
}

export function performanceDiagnostics(
  report: LighthouseReport
): readonly string[] {
  const audits = report.audits ?? {};
  const metrics = METRIC_AUDITS.flatMap((id) => {
    const audit = audits[id];
    return audit === undefined ? [] : [metricLine(id, audit)];
  });
  const slow = Object.entries(audits)
    .filter(isSlowAudit)
    .slice(0, DIAGNOSTIC_LIMIT)
    .map(failingAuditLine);
  return [
    ...metrics,
    ...slow,
    ...costLines(audits, 'bootup-time', 'total'),
    ...costLines(audits, 'unused-javascript', 'wastedBytes'),
    ...(audits['long-tasks']?.details?.items ?? [])
      .slice(0, COST_LIMIT)
      .map(taskLine),
    ...recordLines(audits, 'metrics'),
    ...recordLines(audits, 'diagnostics'),
    ...mainThreadLines(audits),
    ...busyLines(audits),
    ...consoleLines(audits),
    ...requestLines(audits),
  ];
}

function chromePath(): string {
  const explicit = process.env['BUN_CHROME_PATH'];
  if (explicit !== undefined && explicit !== '') return explicit;
  const found = findChrome();
  if (found !== null) return found;
  const testing = process.env['CHROME_FOR_TESTING'];
  if (testing !== undefined && testing !== '') return testing;
  throw new Error(
    'Lighthouse needs Chrome. Set BUN_CHROME_PATH or install chrome-for-testing.'
  );
}

const FORM_FACTOR = {
  mobile: ['--preset=perf', '--form-factor=mobile', '--screenEmulation.mobile'],
  desktop: ['--preset=desktop'],
} as const satisfies Record<AuditRun['form'], readonly string[]>;

async function runLighthouse(
  url: string,
  form: AuditRun['form'],
  out: string
): Promise<void> {
  const chrome = chromePath();
  const args = [
    url,
    '--quiet',
    '--chrome-flags=--headless=new --no-sandbox --disable-gpu',
    `--output-path=${out}`,
    '--output=json',
    '--only-categories=performance,accessibility,best-practices,seo',
    ...FORM_FACTOR[form],
  ];
  await new Promise<void>((ready, reject) => {
    const child = spawn('bunx', ['lighthouse@13.7.0', ...args], {
      stdio: 'inherit',
      env: { ...process.env, CHROME_PATH: chrome },
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) ready();
      else reject(new Error(`lighthouse exited ${String(code)}`));
    });
  });
}

function isTable(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLighthouseReport(value: unknown): value is LighthouseReport {
  if (!isTable(value)) return false;
  const { runtimeError, categories, audits } = value;
  return (
    (runtimeError === undefined ||
      runtimeError === null ||
      isTable(runtimeError)) &&
    (categories === undefined || isTable(categories)) &&
    (audits === undefined || isTable(audits))
  );
}

function parseLighthouseReport(parsed: unknown): LighthouseReport {
  if (!isLighthouseReport(parsed))
    throw new Error('Lighthouse wrote a report that is not a JSON object');
  return parsed;
}

export async function auditDist(dist: string): Promise<{
  readonly scores: Record<(typeof CATEGORIES)[number], number>;
  readonly failures: readonly string[];
  readonly diagnostics: readonly string[];
}> {
  const site = await startDistServer(dist);
  let shifted: readonly string[] = [];
  const audited: {
    readonly name: string;
    readonly report: LighthouseReport;
  }[] = [];
  try {
    for (const run of auditRuns()) {
      const out = join(dist, run.file);
      await runLighthouse(new URL(run.path, site.url).href, run.form, out);
      audited.push({
        name: run.name,
        report: parseLighthouseReport(JSON.parse(readFileSync(out, 'utf8'))),
      });
    }
    process.env['BUN_CHROME_PATH'] = chromePath();
    shifted = await routeShiftFailures(site.url, await liveScreenPaths());
  } finally {
    await site.close();
  }
  const scored = audited[0]?.report ?? {};
  const diagnostics = performanceDiagnostics(scored);
  process.stdout.write(`${diagnostics.join('\n')}\n`);
  const scores = categoryScores(scored);
  return {
    scores,
    failures: [
      ...lighthouseFailures(scores),
      ...layoutShiftFailures(audited),
      ...shifted,
    ],
    diagnostics,
  };
}

if (import.meta.main) {
  const dist = resolve(import.meta.dirname, '../dist');
  const result = await auditDist(dist);
  for (const [category, score] of Object.entries(result.scores)) {
    process.stdout.write(`${category} ${String(score)}\n`);
  }
  if (result.failures.length > 0) {
    console.error(result.failures.join('\n'));
    process.exit(1);
  }
}
