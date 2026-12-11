// @io-wall-ok network
import { describe, expect, test } from 'bun:test';
import type { AppWorkerEnv } from '@apps/product-ts/worker';
import worker, {
  RoomServer,
  RoomStorageArchive,
} from '@apps/product-ts/worker';
import { createServer as createGitHubServer } from '@crvouga/mockingbird-service-github/server';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import {
  S3_ACCESS_KEY_ID,
  S3_BUCKET,
  S3_REGION,
  S3_SECRET_ACCESS_KEY,
  startS3Server,
} from '@pkgs/s3-server-ts/s3-server';
import { retainedAssetStore } from '../src/retained-asset-store';

const context = {
  waitUntil: (_promise: Promise<unknown>) => undefined,
  passThroughOnException: () => undefined,
};

const APP_ORIGIN = 'https://app.example.test';
const BUG_REPORT_API = 'https://api-dev.example.test/api/bug-reports';
const WEB_APP = 'https://www-dev.example.test';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function documentResponse(): Response {
  return new Response('<!doctype html>', {
    headers: { 'content-type': 'text/html' },
  });
}

function missingAssetBinding(): { env: AppWorkerEnv; requested: string[] } {
  const requested: string[] = [];
  return {
    requested,
    env: {
      ASSETS: {
        fetch: async (request) => {
          const { pathname } = new URL(request.url);
          requested.push(pathname);
          return pathname === '/'
            ? documentResponse()
            : new Response(null, { status: 404 });
        },
      },
    },
  };
}

function requestWithMissingAsset(
  path: string,
  headers: Record<string, string>
) {
  const { env, requested } = missingAssetBinding();
  return {
    requested,
    response: worker.fetch(
      new Request(`${APP_ORIGIN}${path}`, { headers }),
      env,
      context
    ),
  };
}

describe('application Worker dispatch', () => {
  test('a previous release asset is served from the same S3 archive used during deployment', async () => {
    const s3 = await startS3Server();
    try {
      const env: AppWorkerEnv = {
        ...missingAssetBinding().env,
        S3_ACCESS_KEY_ID,
        S3_SECRET_ACCESS_KEY,
        S3_BUCKET,
        S3_REGION,
        S3_ENDPOINT: s3.endpoint,
      };
      const archive = await retainedAssetStore(env, createGlobalHttpClient());
      if (archive === null) throw new Error('Archive was not configured');
      await archive.put(
        'board-12345678.js',
        new TextEncoder().encode('export const board = "old";'),
        'text/javascript'
      );
      const response = await worker.fetch(
        new Request(`${APP_ORIGIN}/assets/board-12345678.js`),
        env,
        context
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('text/javascript');
      expect(await response.text()).toBe('export const board = "old";');
      const missing = await worker.fetch(
        new Request(`${APP_ORIGIN}/assets/board-87654321.js`),
        env,
        context
      );
      expect(missing.status).toBe(404);
      expect(missing.headers.get('cache-control')).toBe('no-store');
    } finally {
      await s3.stop();
    }
  });

  test('retained room storage rejects requests and finishes alarms without accessing storage', () => {
    const archive = new RoomStorageArchive();
    expect(archive.fetch().status).toBe(410);
    expect(archive.alarm()).toBeUndefined();
  });
  test('serves a shipped asset exactly as the asset binding returns it', async () => {
    const response = new Response('export {}', {
      headers: { 'content-type': 'text/javascript' },
    });
    const env: AppWorkerEnv = { ASSETS: { fetch: async () => response } };
    const request = new Request(`${APP_ORIGIN}/assets/app-1.js`);
    expect(await worker.fetch(request, env, context)).toBe(response);
  });

  test('API navigation reaches the API handler instead of the SPA fallback', async () => {
    const env: AppWorkerEnv = {
      ASSETS: {
        fetch: async () => {
          throw new Error('API request reached the SPA');
        },
      },
    };
    const response = await worker.fetch(
      new Request(BUG_REPORT_API, {
        headers: { 'Sec-Fetch-Mode': 'navigate' },
      }),
      env,
      context
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'Bug reports cannot be received right now',
      reason: 'storage is unavailable',
    });
  });

  // regression: room-server-stale-game-registry-export
  test('exports the room class and scheduled handler in the application entrypoint', () => {
    expect(typeof RoomServer).toBe('function');
    expect(typeof worker.scheduled).toBe('function');
  });
});

test('ads.txt serves the declared publisher with ad serving disabled', async () => {
  const request = new Request(`${APP_ORIGIN}/ads.txt`);
  const env: AppWorkerEnv = {
    ASSETS: {
      fetch: async () => {
        throw new Error('ads.txt reached the SPA');
      },
    },
    ADS_ENABLED: 'false',
  };
  expect((await worker.fetch(request, env, context)).status).toBe(404);
  const response = await worker.fetch(
    request,
    {
      ...env,
      ADSENSE_CLIENT_ID: 'ca-pub-1234567890123456',
    },
    context
  );
  expect(response.status).toBe(200);
  expect(await response.text()).toBe(
    'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n'
  );
});

test('robots.txt is a crawler policy, not the application document', async () => {
  const env: AppWorkerEnv = {
    ASSETS: {
      fetch: async () => {
        throw new Error('robots.txt reached the SPA');
      },
    },
  };
  const response = await worker.fetch(
    new Request(`${APP_ORIGIN}/robots.txt`),
    env,
    context
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe(
    'text/plain; charset=utf-8'
  );
  expect(await response.text()).toBe('User-agent: *\nAllow: /\n');
});

// regression: missing-asset-served-as-immutable-html
describe('when the asset binding has no such file', () => {
  test('a missing script is a 404 that is never HTML and never cached', async () => {
    for (const path of ['/assets/space-classes-DzzuQ2xS.js', '/other.js']) {
      const response = await requestWithMissingAsset(path, {
        Accept: '*/*',
        'Sec-Fetch-Dest': 'script',
        'Sec-Fetch-Mode': 'cors',
      }).response;
      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toBe(
        'text/plain; charset=utf-8'
      );
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
  });

  test('a missing module preload without fetch metadata is still a 404', async () => {
    const response = await requestWithMissingAsset(
      '/assets/element-targets-Drog8A--.js',
      { Accept: '*/*' }
    ).response;
    expect(response.status).toBe(404);
  });

  test('a page typed into the address bar under /assets/ is a 404', async () => {
    const response = await requestWithMissingAsset('/assets/gone.js', {
      Accept: 'text/html,application/xhtml+xml',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
    }).response;
    expect(response.status).toBe(404);
  });
});

describe('when the asset binding serves client routes', () => {
  test('a client route navigation gets the application document', async () => {
    for (const headers of [
      { Accept: 'text/html', 'Sec-Fetch-Dest': 'document' },
      { Accept: 'text/html,application/xhtml+xml' },
    ]) {
      const { response, requested } = requestWithMissingAsset(
        '/space/example',
        headers
      );
      const served = await response;
      expect(served.status).toBe(200);
      expect(served.headers.get('content-type')).toBe('text/html');
      expect(await served.text()).toBe('<!doctype html>');
      expect(requested).toEqual(['/space/example', '/']);
    }
  });

  test('the sign-in callback document keeps its popup-compatible opener policy', async () => {
    const served = await requestWithMissingAsset('/sso-callback', {
      Accept: 'text/html',
      'Sec-Fetch-Dest': 'document',
    }).response;
    expect(served.status).toBe(200);
    expect(served.headers.get('Cross-Origin-Opener-Policy')).toBe(
      'same-origin-allow-popups'
    );
  });

  test('a non-page request to a client route is a 404, not the document', async () => {
    const response = await worker.fetch(
      new Request(`${APP_ORIGIN}/space/example`, {
        method: 'POST',
        headers: { Accept: 'text/html' },
      }),
      missingAssetBinding().env,
      context
    );
    expect(response.status).toBe(404);
  });
});

function bugReportEnv(s3Endpoint: string, gitHubUrl: string): AppWorkerEnv {
  return {
    ASSETS: {
      fetch: async () => {
        throw new Error('API request reached the SPA');
      },
    },
    S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY,
    S3_BUCKET,
    S3_REGION,
    S3_ENDPOINT: s3Endpoint,
    GITHUB_ADMIN_TOKEN: 'secret-token',
    DEPLOYMENT_ENVIRONMENT: 'dev',
    FEEDBACK_GITHUB_REPOSITORY: 'team/app',
    FEEDBACK_GITHUB_API_ORIGIN: gitHubUrl,
    API_URL: 'https://api-dev.example.test',
    WEB_CLIENT_ORIGIN: WEB_APP,
  };
}

function askBugReports(
  env: AppWorkerEnv,
  path: string,
  init?: RequestInit
): Promise<Response> {
  return worker.fetch(
    new Request(`${BUG_REPORT_API}${path}`, init),
    env,
    context
  );
}

function bugReportForm(): FormData {
  const form = new FormData();
  form.set(
    'report',
    JSON.stringify({
      schema: 'bug-report/v1',
      id: '11111111-1111-4111-8111-000000000001',
      reporterId: '22222222-2222-4222-8222-222222222222',
      description: 'The board froze',
      createdAt: '2026-03-02T10:00:00.000Z',
      debugInfo: { events: [], details: [] },
    })
  );
  form.append('screenshot', new Blob([PNG], { type: 'image/png' }), 'shot');
  return form;
}

function sendBugReport(
  env: AppWorkerEnv,
  form: FormData,
  from: string
): Promise<Response> {
  return askBugReports(env, '', {
    method: 'POST',
    body: form,
    headers: { Origin: from },
  });
}

type BugReportIssue = {
  readonly title: string;
  readonly body: string;
  readonly labels: readonly { readonly name: string }[];
};

function isBugReportIssueList(value: unknown): value is BugReportIssue[] {
  return (
    Array.isArray(value) &&
    value.every(
      (issue: unknown) =>
        typeof issue === 'object' &&
        issue !== null &&
        'title' in issue &&
        typeof issue.title === 'string' &&
        'body' in issue &&
        typeof issue.body === 'string' &&
        'labels' in issue &&
        Array.isArray(issue.labels)
    )
  );
}

async function listBugReportIssues(
  gitHubUrl: string
): Promise<BugReportIssue[]> {
  const listed = await fetch(
    `${gitHubUrl}/repos/team/app/issues?labels=bug-report&state=open`,
    { headers: { Authorization: 'Bearer secret-token' } }
  );
  const issues: unknown = await listed.json();
  if (!isBugReportIssueList(issues))
    throw new Error('GitHub returned no bug report issue list');
  return issues;
}

async function expectBugReportIssue(
  env: AppWorkerEnv,
  gitHubUrl: string
): Promise<void> {
  const issues = await listBugReportIssues(gitHubUrl);
  expect(issues.map((issue) => issue.title)).toEqual([
    'Feedback: The board froze',
  ]);
  expect(issues[0]?.labels.map((label) => label.name).sort()).toEqual([
    'bug',
    'bug-report',
    'env:dev',
  ]);
  const screenshot = /!\[Screenshot 1\]\(([^)]+)\)/.exec(issues[0]?.body ?? '');
  const read = await worker.fetch(
    new Request(screenshot?.[1] ?? ''),
    env,
    context
  );
  expect(new Uint8Array(await read.arrayBuffer())).toEqual(PNG);
}

test('a bug report sent to the Worker is a labelled GitHub issue with its screenshot kept', async () => {
  const gitHub = await createGitHubServer();
  const s3 = await startS3Server();
  try {
    await fetch(`${gitHub.url}/__admin/github/repositories`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ owner: 'team', name: 'app' }),
    });
    const env = bugReportEnv(s3.endpoint, gitHub.url);
    const health = await askBugReports(env, '/health');
    expect(await health.json()).toEqual({ receiving: true });
    const form = bugReportForm();
    const elsewhere = await sendBugReport(
      env,
      form,
      'https://elsewhere.example.test'
    );
    expect(elsewhere.status).toBe(403);
    const sent = await sendBugReport(env, form, WEB_APP);
    expect(sent.status).toBe(201);
    expect(sent.headers.get('Access-Control-Allow-Origin')).toBe(WEB_APP);
    await expectBugReportIssue(env, gitHub.url);
  } finally {
    await gitHub.close();
    await s3.stop();
  }
});
