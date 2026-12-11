// @io-wall-ok network filesystem process environment
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { findChrome } from '@pkgs/ui-testing-bun-webview-server-ts/test-browser';

const CATEGORIES = [
  'performance',
  'accessibility',
  'best-practices',
  'seo',
] as const;

const FLOOR = 90;

const MIME: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
};

const ROBOTS = 'User-agent: *\nAllow: /\n';

function contentType(path: string): string {
  return MIME[extname(path)] ?? 'application/octet-stream';
}

function acceptsGzip(request: IncomingMessage): boolean {
  return String(request.headers['accept-encoding'] ?? '').includes('gzip');
}

function compressible(type: string): boolean {
  return (
    type.startsWith('text/') ||
    type.includes('javascript') ||
    type.includes('json') ||
    type.includes('xml') ||
    type.includes('wasm')
  );
}

type Reply = {
  readonly status: number;
  readonly body: string | Buffer;
  readonly type: string;
  readonly extra?: Readonly<Record<string, string>>;
};

function send(response: ServerResponse, reply: Reply): void {
  const { status, body, type, extra = {} } = reply;
  response.writeHead(status, {
    'content-type': type,
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-embedder-policy': 'require-corp',
    ...extra,
  });
  response.end(body);
}

function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  file: string
): void {
  const type = contentType(file);
  const body = readFileSync(file);
  const hashed = file.includes(`${sep}assets${sep}`);
  const headers: Record<string, string> = {
    'cache-control': hashed
      ? 'public, max-age=31536000, immutable'
      : 'no-store',
  };
  if (compressible(type) && acceptsGzip(request)) {
    headers['content-encoding'] = 'gzip';
    headers['vary'] = 'accept-encoding';
    send(response, {
      status: 200,
      body: gzipSync(body),
      type,
      extra: headers,
    });
    return;
  }
  send(response, { status: 200, body, type, extra: headers });
}

function serveDistRequest(
  root: string,
  request: IncomingMessage,
  response: ServerResponse
): void {
  const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  if (path === '/robots.txt') {
    send(response, {
      status: 200,
      body: ROBOTS,
      type: 'text/plain; charset=utf-8',
    });
    return;
  }
  if (path === '/api/health') {
    send(response, {
      status: 200,
      body: '{"ok":true}',
      type: 'application/json; charset=utf-8',
    });
    return;
  }
  const relative = normalize(decodeURIComponent(path)).replace(
    /^(\.\.(\/|\\|$))+/,
    ''
  );
  const file = join(root, relative === '' ? 'index.html' : relative);
  const inside = (candidate: string): boolean =>
    candidate === root || candidate.startsWith(`${root}${sep}`);
  const target =
    inside(file) && existsSync(file) && statSync(file).isFile()
      ? file
      : join(root, 'index.html');
  if (!inside(target) || !existsSync(target)) {
    send(response, {
      status: 404,
      body: 'missing',
      type: 'text/plain; charset=utf-8',
    });
    return;
  }
  sendFile(request, response, target);
}

export function startDistServer(dist: string): Promise<{
  readonly url: string;
  readonly close: () => Promise<void>;
}> {
  const root = resolve(dist);
  const server = createServer((request, response) =>
    serveDistRequest(root, request, response)
  );
  return new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('dist server has no port'));
        return;
      }
      ready({
        url: `http://127.0.0.1:${String(address.port)}/`,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}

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

const LAYOUT_SHIFT_AUDIT = 'cumulative-layout-shift';

export function layoutShiftFailures(
  report: LighthouseReport
): readonly string[] {
  const shift = report.audits?.[LAYOUT_SHIFT_AUDIT]?.numericValue;
  if (shift === 0) return [];
  return [
    shift === undefined
      ? `Lighthouse report has no ${LAYOUT_SHIFT_AUDIT}`
      : `${LAYOUT_SHIFT_AUDIT} ${String(shift)} must be 0`,
  ];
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

async function runLighthouse(url: string, out: string): Promise<void> {
  const chrome = chromePath();
  const args = [
    url,
    '--quiet',
    '--chrome-flags=--headless=new --no-sandbox --disable-gpu',
    `--output-path=${out}`,
    '--output=json',
    '--only-categories=performance,accessibility,best-practices,seo',
    '--form-factor=mobile',
    '--screenEmulation.mobile',
    '--preset=perf',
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
  const out = join(dist, 'lighthouse.json');
  try {
    await runLighthouse(site.url, out);
  } finally {
    await site.close();
  }
  const report = parseLighthouseReport(JSON.parse(readFileSync(out, 'utf8')));
  const diagnostics = performanceDiagnostics(report);
  process.stdout.write(`${diagnostics.join('\n')}\n`);
  const scores = categoryScores(report);
  return {
    scores,
    failures: [...lighthouseFailures(scores), ...layoutShiftFailures(report)],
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
