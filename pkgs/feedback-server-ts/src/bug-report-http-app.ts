import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  BUG_REPORT_ID,
  DAILY_BUG_REPORT_LIMIT,
  type DailyBugReportLimit,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_SCREENSHOT_BYTES,
  MAX_SCREENSHOTS,
  UNKNOWN_ATTACHMENT_TYPE,
} from '@pkgs/feedback-shared-ts/bug-report';
import type { BugReportStore } from '@pkgs/feedback-shared-ts/types';
import { boundedBodyStream } from './bounded-body';
import { createBugReportIntake } from './bug-report-intake';

export const BUG_REPORT_PATH = '/api/bug-reports';
export const MAX_REQUEST_BYTES =
  MAX_SCREENSHOTS * MAX_SCREENSHOT_BYTES +
  MAX_ATTACHMENTS * MAX_ATTACHMENT_BYTES +
  1_000_000;

type Options = {
  readonly store: BugReportStore;
  readonly clock: Clock;
  readonly allowedOrigins: readonly string[];
  readonly basePath?: string;
  readonly onFailure?: (error: unknown) => void;
  readonly dailyLimitFor?: (request: Request) => Promise<DailyBugReportLimit>;
};

async function dailyLimitOf(
  options: Options,
  request: Request
): Promise<DailyBugReportLimit> {
  if (!options.dailyLimitFor) return DAILY_BUG_REPORT_LIMIT;
  try {
    return await options.dailyLimitFor(request);
  } catch (error) {
    options.onFailure?.(error);
    return 'unknown';
  }
}

function validBasePath(value: string): string {
  const path = value.length > 1 ? value.replace(/\/$/, '') : value;
  if (!/^\/[a-zA-Z0-9/_-]*[a-zA-Z0-9_-]$/.test(path))
    throw new Error('Invalid bug report base path');
  return path;
}

async function readForm(request: Request): Promise<FormData | null> {
  const contentType = request.headers.get('Content-Type') ?? '';
  if (!contentType.startsWith('multipart/form-data')) return null;
  try {
    const stream = boundedBodyStream(request, MAX_REQUEST_BYTES);
    return await new Response(stream, {
      headers: { 'Content-Type': contentType },
    }).formData();
  } catch {
    return null;
  }
}

const CREDENTIAL_HEADERS = 'Authorization, x-anon-id';

const ARCHIVED_FILE_KINDS = ['screenshots', 'attachments'];

async function downloadName(
  store: BugReportStore,
  id: string,
  index: string
): Promise<string> {
  const report = await store.attachments.get(id, 'report.json');
  if (!report) return 'file';
  const kept: unknown = JSON.parse(await new Response(report.body).text());
  const attachments: unknown = Reflect.get(Object(kept), 'attachments');
  const entry: unknown = Array.isArray(attachments)
    ? attachments[Number(index) - 1]
    : undefined;
  const name: unknown = Reflect.get(Object(entry), 'name');
  return encodeURIComponent(typeof name === 'string' ? name : 'file');
}

async function readArchive(
  store: BugReportStore,
  path: string,
  headers: Record<string, string>
): Promise<Response> {
  const [id = '', kind, index = ''] = path.split('/');
  const known =
    BUG_REPORT_ID.test(id) &&
    (kind === undefined ||
      (ARCHIVED_FILE_KINDS.includes(kind) && /^[1-9]$/.test(index)));
  const name = kind === undefined ? 'report.json' : `${kind}/${index}`;
  const object = known ? await store.attachments.get(id, name) : null;
  if (!object) return new Response('Not found', { status: 404, headers });
  const download =
    kind === 'attachments'
      ? {
          'Content-Type': UNKNOWN_ATTACHMENT_TYPE,
          'Content-Disposition': `attachment; filename*=UTF-8''${await downloadName(store, id, index)}`,
        }
      : { 'Content-Type': object.contentType };
  return new Response(object.body, {
    headers: { ...headers, ...download, 'Content-Length': String(object.size) },
  });
}

function admit(
  origin: string | null,
  allowedOrigins: readonly string[]
): { readonly allowed: boolean; readonly answerTo: string } {
  const fallback = allowedOrigins[0] ?? 'null';
  if (origin === null) return { allowed: true, answerTo: fallback };
  return allowedOrigins.includes(origin)
    ? { allowed: true, answerTo: origin }
    : { allowed: false, answerTo: fallback };
}

async function ready(
  options: Options,
  part: () => Promise<void>,
  reason: string
): Promise<string | null> {
  try {
    await part();
    return null;
  } catch (error) {
    options.onFailure?.(error);
    return reason;
  }
}

async function health(
  options: Options,
  headers: Record<string, string>
): Promise<Response> {
  const { records, attachments } = options.store;
  const reasons = (
    await Promise.all([
      ready(options, () => records.check(), 'the issue destination refused'),
      ready(
        options,
        () => attachments.check(),
        'the attachment store is unreachable'
      ),
    ])
  ).filter((reason) => reason !== null);
  if (reasons.length === 0)
    return Response.json({ receiving: true }, { headers });
  return Response.json(
    { receiving: false, reason: reasons.join('; ') },
    { status: 503, headers }
  );
}

export function createBugReportHttpApp(options: Options) {
  const basePath = validBasePath(options.basePath ?? BUG_REPORT_PATH);
  const intakes = new Map<string, ReturnType<typeof createBugReportIntake>>();
  const intakeFor = (origin: string) => {
    const existing = intakes.get(origin);
    if (existing) return existing;
    const created = createBugReportIntake({
      ...options,
      reportsUrl: `${origin}${basePath}/reports`,
    });
    intakes.set(origin, created);
    return created;
  };
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const { allowed, answerTo } = admit(
      request.headers.get('Origin'),
      options.allowedOrigins
    );
    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Access-Control-Allow-Origin': answerTo,
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': CREDENTIAL_HEADERS,
    };
    if (url.pathname === `${basePath}/health`) return health(options, headers);
    if (url.pathname.startsWith(`${basePath}/reports/`))
      return request.method === 'GET'
        ? readArchive(
            options.store,
            url.pathname.slice(`${basePath}/reports/`.length),
            headers
          )
        : Response.json({ error: 'Use GET' }, { status: 405, headers });
    if (url.pathname !== basePath)
      return Response.json({ error: 'Not found' }, { status: 404, headers });
    if (!allowed)
      return Response.json(
        { error: 'Origin refused' },
        { status: 403, headers }
      );
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers });
    if (request.method !== 'POST')
      return Response.json({ error: 'Use POST' }, { status: 405, headers });
    const [form, dailyLimit] = await Promise.all([
      readForm(request),
      dailyLimitOf(options, request),
    ]);
    if (!form)
      return Response.json(
        { error: 'Invalid or oversized bug report' },
        { status: 400, headers }
      );
    const outcome = await intakeFor(url.origin)(form, dailyLimit);
    return Response.json(outcome, { status: outcome.status, headers });
  };
}
