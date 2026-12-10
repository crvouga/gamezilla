import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  BUG_REPORT_PATH,
  createBugReportHttpApp,
  MAX_REQUEST_BYTES,
} from '@pkgs/feedback-server-ts/bug-report-http-app';
import { GitHubBugReportRecords } from '@pkgs/feedback-server-ts/github-bug-report-records';
import { isRecord } from '@pkgs/feedback-server-ts/json-records';
import {
  objectStoreBugReportAttachments,
  objectStoreBugReportStore,
} from '@pkgs/feedback-server-ts/object-store-bug-reports';
import type {
  BugReport,
  BugReportRecords,
} from '@pkgs/feedback-shared-ts/types';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';

const ORIGIN = 'https://app.example';
const ALICE = '22222222-2222-4222-8222-222222222222';
const BOB = '33333333-3333-4333-8333-333333333333';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DAY_MS = 24 * 60 * 60_000;

function reportId(index: number): string {
  return `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`;
}

type App = ReturnType<typeof createBugReportHttpApp>;
type SendOptions = {
  reporterId?: string;
  pictures?: readonly Blob[];
  attachments?: readonly File[];
  origin?: string;
  signedInAs?: 'member' | 'developer' | 'stranger';
};

function reportForm(
  index: number,
  options: SendOptions,
  clock: Clock
): FormData {
  const form = new FormData();
  form.set(
    'report',
    JSON.stringify({
      schema: 'bug-report/v1',
      id: reportId(index),
      reporterId: options.reporterId ?? ALICE,
      description: `Bug number ${index}`,
      createdAt: new Date(clock.now()).toISOString(),
      debugInfo: { events: [], details: [] },
    })
  );
  for (const picture of options.pictures ?? [])
    form.append('screenshot', picture, 'screenshot');
  for (const attachment of options.attachments ?? [])
    form.append('attachment', attachment);
  return form;
}

function sendFor(app: App, clock: Clock) {
  return (index: number, options: SendOptions = {}): Promise<Response> =>
    app(
      new Request(`${ORIGIN}${BUG_REPORT_PATH}`, {
        method: 'POST',
        body: reportForm(index, options, clock),
        headers: {
          Origin: options.origin ?? ORIGIN,
          ...(options.signedInAs
            ? { Authorization: `Bearer ${options.signedInAs}` }
            : {}),
        },
      })
    );
}

function failableRecords(
  records: BugReportRecords,
  issues: BugReport[],
  failing: () => boolean
): BugReportRecords {
  return {
    ...records,
    record(report) {
      if (failing()) return Promise.reject(new Error('down'));
      issues.push(report);
      return records.record(report);
    },
  };
}

function backend() {
  const { clock } = createHarnessClock({
    startMs: Date.parse('2026-03-02T10:00:00.000Z'),
  });
  const issues: BugReport[] = [];
  let failing = false;
  const { records, attachments } = objectStoreBugReportStore(
    new ObjectStoreImplInMemory(),
    clock
  );
  const app = createBugReportHttpApp({
    store: {
      records: failableRecords(records, issues, () => failing),
      attachments,
    },
    clock,
    allowedOrigins: [ORIGIN],
    dailyLimitFor: (request) => {
      const bearer = request.headers.get('Authorization');
      if (bearer === 'Bearer stranger')
        return Promise.reject(new Error('session check failed'));
      if (bearer === 'Bearer member') return Promise.resolve(100);
      if (bearer === 'Bearer developer') return Promise.resolve(null);
      return Promise.resolve(20);
    },
  });
  return {
    app,
    clock,
    issues,
    send: sendFor(app, clock),
    fail(next: boolean): void {
      failing = next;
    },
  };
}

function issueBodyOf(json: string): string {
  const payload: unknown = JSON.parse(json);
  const body = isRecord(payload) ? payload['body'] : undefined;
  if (typeof body !== 'string')
    throw new Error('The issue request has no body');
  return body;
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const picture = (bytes: Uint8Array<ArrayBuffer> | string = PNG): Blob =>
  new Blob([bytes], { type: 'image/png' });

test('a bug report sent again, or twice at once, is still one issue', async () => {
  const { issues, send } = backend();
  const [first, second] = await Promise.all([send(1), send(1)]);
  expect([first.status, second.status]).toEqual([201, 201]);
  expect((await send(1)).status).toBe(200);
  expect(issues).toHaveLength(1);
});

test('a bug report the issue tracker refused is taken again later, once', async () => {
  const { issues, send, fail } = backend();
  fail(true);
  expect((await send(1)).status).toBe(503);
  fail(false);
  expect((await send(1)).status).toBe(201);
  expect(issues).toHaveLength(1);
});

test("another device cannot send under a bug report's id", async () => {
  const { issues, send } = backend();
  await send(1);
  expect((await send(1, { reporterId: BOB })).status).toBe(409);
  expect(issues).toHaveLength(1);
});

test('a guest device sends twenty bug reports a day, and again the next day', async () => {
  const { clock, issues, send } = backend();
  for (let index = 1; index <= 20; index++)
    expect((await send(index)).status).toBe(201);
  expect((await send(21)).status).toBe(429);
  expect((await send(22, { reporterId: BOB })).status).toBe(201);
  expect((await send(3)).status).toBe(200);
  clock.advance(DAY_MS);
  expect((await send(21)).status).toBe(201);
  expect(issues).toHaveLength(22);
});

test('a signed-in person sends a hundred bug reports a day from one device', async () => {
  const { send } = backend();
  for (let index = 1; index <= 100; index++)
    expect((await send(index, { signedInAs: 'member' })).status).toBe(201);
  expect((await send(101, { signedInAs: 'member' })).status).toBe(429);
});

test('a developer is never held back by a daily bug report limit', async () => {
  const { issues, send } = backend();
  for (let index = 1; index <= 120; index++)
    expect((await send(index, { signedInAs: 'developer' })).status).toBe(201);
  expect(issues).toHaveLength(120);
});

test('a sender whose sign-in cannot be checked past the guest limit is asked to send later', async () => {
  const { send } = backend();
  for (let index = 1; index <= 20; index++)
    expect((await send(index, { signedInAs: 'stranger' })).status).toBe(201);
  expect((await send(21, { signedInAs: 'stranger' })).status).toBe(503);
});

test('a browser may send its sign-in with a bug report', async () => {
  const { app } = backend();
  const preflight = await app(
    new Request(`${ORIGIN}${BUG_REPORT_PATH}`, {
      method: 'OPTIONS',
      headers: { Origin: ORIGIN },
    })
  );
  expect(preflight.headers.get('Access-Control-Allow-Headers')).toBe(
    'Authorization, x-anon-id'
  );
});

test('pictures are kept and read back at the address the issue shows', async () => {
  const { app, issues, send } = backend();
  expect((await send(1, { pictures: [picture(), picture(JPEG)] })).status).toBe(
    201
  );
  const [first, second] = issues[0]?.screenshots ?? [];
  expect(first?.url).toBe(
    `${ORIGIN}${BUG_REPORT_PATH}/reports/${reportId(1)}/screenshots/1`
  );
  expect(second?.contentType).toBe('image/jpeg');
  const read = await app(new Request(first?.url ?? ''));
  expect(read.headers.get('Content-Type')).toBe('image/png');
  expect(read.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(new Uint8Array(await read.arrayBuffer())).toEqual(PNG);
  const report = await app(
    new Request(`${ORIGIN}${BUG_REPORT_PATH}/reports/${reportId(1)}`)
  );
  expect(await report.json()).toMatchObject({ description: 'Bug number 1' });
});

test('any file is kept as an attachment, listed by name and served only as a download', async () => {
  const { app, issues, send } = backend();
  const page = new File(['<script>alert(1)</script>'], 'crash/../page.html', {
    type: 'text/html',
  });
  const video = new File([new Uint8Array([0, 0, 0, 24])], 'froze.mp4', {
    type: 'video/mp4',
  });
  const unknown = new File(['x'], 'notes', { type: 'not a media type' });
  expect((await send(1, { attachments: [page, video, unknown] })).status).toBe(
    201
  );
  const attachments = issues[0]?.attachments ?? [];
  expect(
    attachments.map(({ name, contentType, size }) => ({
      name,
      contentType,
      size,
    }))
  ).toEqual([
    { name: 'page.html', contentType: 'text/html', size: 25 },
    { name: 'froze.mp4', contentType: 'video/mp4', size: 4 },
    { name: 'notes', contentType: 'application/octet-stream', size: 1 },
  ]);
  expect(attachments[0]?.url).toBe(
    `${ORIGIN}${BUG_REPORT_PATH}/reports/${reportId(1)}/attachments/1`
  );
  const read = await app(new Request(attachments[0]?.url ?? ''));
  expect(read.headers.get('Content-Type')).toBe('application/octet-stream');
  expect(read.headers.get('Content-Disposition')).toBe(
    "attachment; filename*=UTF-8''page.html"
  );
  expect(read.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(await read.text()).toBe('<script>alert(1)</script>');
});

test.each([
  [
    'more than four attachments',
    Array.from({ length: 5 }, () => new File(['x'], 'a.txt')),
  ],
  [
    'an attachment over 25 MB',
    [new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'huge.mov')],
  ],
])('a bug report with %s is refused whole', async (_name, attachments) => {
  const { issues, send } = backend();
  expect((await send(1, { attachments })).status).toBe(400);
  expect(issues).toHaveLength(0);
});

test('a video attachment of 25 MB is kept', async () => {
  const { issues, send } = backend();
  const attachments = [
    new File([new Uint8Array(25 * 1024 * 1024)], 'screen.mp4', {
      type: 'video/mp4',
    }),
  ];
  expect((await send(1, { attachments })).status).toBe(201);
  expect(issues[0]?.attachments[0]?.size).toBe(25 * 1024 * 1024);
});

test('a request declaring a body over the request limit is refused before reading it', async () => {
  const { app, issues } = backend();
  let pulled = false;
  const body = new ReadableStream<Uint8Array>(
    {
      pull() {
        pulled = true;
      },
    },
    { highWaterMark: 0 }
  );
  const request = new Request(`${ORIGIN}${BUG_REPORT_PATH}`, {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'multipart/form-data; boundary=x',
      'Content-Length': String(MAX_REQUEST_BYTES + 1),
    },
    body,
  });
  const response = await app(request);
  expect(response.status).toBe(400);
  expect(pulled).toBe(false);
  expect(request.bodyUsed).toBe(false);
  expect(issues).toHaveLength(0);
});

test.each([
  ['a drawing that can run scripts', [picture('<svg xmlns="x"></svg>')]],
  ['a page dressed as a picture', [picture('<html><script>')]],
  ['an empty picture', [picture('')]],
  ['more than four pictures', Array.from({ length: 5 }, () => picture())],
])('a bug report with %s is refused whole', async (_name, pictures) => {
  const { issues, send } = backend();
  expect((await send(1, { pictures })).status).toBe(400);
  expect(issues).toHaveLength(0);
});

test('only the app itself may send, and only what the archive holds is read', async () => {
  const { app, issues, send } = backend();
  expect((await send(1, { origin: 'https://evil.example' })).status).toBe(403);
  expect(issues).toHaveLength(0);
  const paths = [
    `/reports/${reportId(9)}`,
    '/reports/..%2F..%2Flimits',
    `/reports/${reportId(1)}/screenshots/0`,
    `/reports/${reportId(1)}/attachments/0`,
    `/reports/${reportId(1)}/attachments/5`,
    `/reports/${reportId(1)}/receipt.json`,
  ];
  for (const path of paths) {
    const read = await app(new Request(`${ORIGIN}${BUG_REPORT_PATH}${path}`));
    expect(read.status).toBe(404);
  }
});

test('the GitHub issue is written with the token kept out of its text', async () => {
  const requests: { url: string; init: RequestInit }[] = [];
  const records = new GitHubBugReportRecords({
    http: {
      fetch(input, init) {
        requests.push({ url: String(input), init: init ?? {} });
        return Promise.resolve(
          Response.json(
            { number: 7, html_url: 'https://github.com/team/app/issues/7' },
            { status: 201 }
          )
        );
      },
    },
    token: 'secret-token',
    repository: 'team/app',
    environment: 'dev',
    reportBaseUrl: `${ORIGIN}${BUG_REPORT_PATH}/reports`,
  });
  const created = await records.record({
    schema: 'bug-report/v1',
    id: reportId(1),
    reporterId: ALICE,
    description: 'The board froze',
    createdAt: '2026-03-02T10:00:00.000Z',
    debugInfo: { events: [], details: [] },
    screenshots: [],
    attachments: [],
  });
  expect(created).toEqual({
    id: '7',
    url: 'https://github.com/team/app/issues/7',
  });
  const [request] = requests;
  expect(request?.url).toBe('https://api.github.com/repos/team/app/issues');
  expect(new Headers(request?.init.headers).get('Authorization')).toBe(
    'Bearer secret-token'
  );
  const body = String(request?.init.body);
  expect(body).not.toContain('secret-token');
  expect(JSON.parse(body)).toMatchObject({
    title: 'Bug report: The board froze',
    labels: ['bug', 'bug-report', 'env:dev'],
  });
  expect(body).toContain(`${BUG_REPORT_PATH}/reports/${reportId(1)}`);
  expect(issueBodyOf(body)).toStartWith(
    `<!-- bug-report id=${reportId(1)} reporter=${ALICE} -->`
  );
});

test('a repository that is not owner/name, or an environment that is no label, is refused before anything is sent', () => {
  const http = { fetch: () => Promise.reject(new Error('unused')) };
  expect(
    () =>
      new GitHubBugReportRecords({
        http,
        token: 't',
        repository: 'team/app/../../user',
        environment: 'prd',
      })
  ).toThrow();
  expect(
    () =>
      new GitHubBugReportRecords({
        http,
        token: 't',
        repository: 'team/app',
        environment: 'prd label:other',
      })
  ).toThrow();
});

test('the health address says whether a bug report sent now would become an issue', async () => {
  let listing = 422;
  const records = new GitHubBugReportRecords({
    http: {
      fetch: () => Promise.resolve(new Response('[]', { status: listing })),
    },
    token: 'secret-token',
    repository: 'team/app',
    environment: 'prd',
  });
  const app = createBugReportHttpApp({
    store: {
      records,
      attachments: objectStoreBugReportAttachments(
        new ObjectStoreImplInMemory()
      ),
    },
    clock: { now: () => 0 },
    allowedOrigins: [ORIGIN],
  });
  const health = () => app(new Request(`${ORIGIN}${BUG_REPORT_PATH}/health`));
  expect(await (await health()).json()).toEqual({ receiving: true });
  listing = 401;
  const refused = await health();
  expect(refused.status).toBe(503);
  expect(await refused.json()).toEqual({
    receiving: false,
    reason: 'the issue destination refused',
  });
});
