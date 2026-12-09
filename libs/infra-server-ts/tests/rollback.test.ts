import { expect, test } from 'bun:test';
import type { Deployment } from '@libs/infra-server-ts/cloudflare-wire';
import {
  type CloudflareCall,
  productTargets,
  rollback,
  rollbackTarget,
} from '@libs/infra-server-ts/rollback';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const D = '44444444-4444-4444-8444-444444444444';

function minuteStamps(prefix: string): () => string {
  let minute = 0;
  return () => {
    minute += 1;
    return `${prefix}${String(minute).padStart(2, '0')}:00Z`;
  };
}

const nextCreatedOn = minuteStamps('2026-11-30T08:');
function deployed(versionId: string, message = 'abc123'): Deployment {
  return {
    created_on: nextCreatedOn(),
    versions: [{ version_id: versionId, percentage: 100 }],
    annotations: { 'workers/message': message },
  };
}

test('rollback picks the version live before the current one', () => {
  expect(rollbackTarget([deployed(A), deployed(B), deployed(C)])).toBe(B);
});

test('the listing order does not matter', () => {
  const history = [deployed(A), deployed(B), deployed(C)];
  expect(rollbackTarget([...history].reverse())).toBe(B);
});

// regression: rollback-returns-to-a-failed-version
test('a version a rollback moved away from is never picked again', () => {
  const history = [
    deployed(A),
    deployed(B),
    deployed(C),
    deployed(B, 'rollback from C to B'),
  ];
  expect(rollbackTarget(history)).toBe(A);
});

test('a failed smoke check counts as a rollback', () => {
  const history = [
    deployed(A),
    deployed(B),
    deployed(C),
    deployed(B, 'rollback: abc123 failed its smoke check'),
    deployed(D),
  ];
  expect(rollbackTarget(history)).toBe(B);
});

test('a rolled-back canary abandons only the failing candidate version', () => {
  const split: Deployment = {
    created_on: nextCreatedOn(),
    versions: [
      { version_id: B, percentage: 90 },
      { version_id: C, percentage: 10 },
    ],
    annotations: { 'workers/message': 'canary 10%: abc123' },
  };
  const history = [
    deployed(A),
    deployed(B),
    split,
    deployed(B, 'rollback: abc123 failed canary'),
    deployed(D),
  ];
  expect(rollbackTarget(history)).toBe(B);
});

test('a Worker with no earlier good version has no target', () => {
  expect(rollbackTarget([deployed(A)])).toBeUndefined();
  expect(
    rollbackTarget([deployed(A), deployed(B), deployed(A, 'rollback to A')])
  ).toBeUndefined();
});

function cloudflare(deployments: readonly Deployment[]): {
  readonly call: CloudflareCall;
  readonly posts: unknown[];
  readonly paths: string[];
} {
  const posts: unknown[] = [];
  const paths: string[] = [];
  return {
    posts,
    paths,
    call: async (method, path, body) => {
      if (method === 'GET') return { deployments };
      paths.push(path);
      posts.push(body);
      return {};
    },
  };
}

test('rolling back sends all traffic to the target in one deployment', async () => {
  const { call, posts, paths } = cloudflare([deployed(A), deployed(B)]);
  const result = await rollback({ call, accountId: 'acct', workerName: 'w' });
  expect(result).toEqual({ from: B, to: A });
  expect(paths).toEqual([
    '/accounts/acct/workers/scripts/w/deployments?force=true',
  ]);
  expect(posts).toEqual([
    {
      strategy: 'percentage',
      versions: [{ version_id: A, percentage: 100 }],
      annotations: { 'workers/message': `rollback from ${B} to ${A}` },
    },
  ]);
});

test('a named version wins, and must be a version id', async () => {
  const { call, posts } = cloudflare([deployed(A), deployed(B), deployed(C)]);
  await expect(
    rollback({ call, accountId: 'acct', workerName: 'w', versionId: A })
  ).resolves.toEqual({ from: C, to: A });
  await expect(
    rollback({ call, accountId: 'acct', workerName: 'w', versionId: 'nope' })
  ).rejects.toThrow('not a Worker version id');
  expect(posts).toHaveLength(1);
});

test('rolling back to the live version or to nothing changes nothing', async () => {
  const { call, posts } = cloudflare([deployed(A)]);
  await expect(
    rollback({ call, accountId: 'acct', workerName: 'w' })
  ).rejects.toThrow('no earlier healthy version');
  await expect(
    rollback({ call, accountId: 'acct', workerName: 'w', versionId: A })
  ).rejects.toThrow('already live');
  expect(posts).toHaveLength(0);
});

test('rollback checks the apex and API hosts used by forward deployment', () => {
  const targets = productTargets(
    JSON.stringify({
      worker: { name: '{namespace}-prod' },
      hosts: { apex: '{domain}', api: 'api.{domain}' },
    }),
    JSON.stringify({
      brand: { domain: 'example.app' },
      technical: { namespace: 'example' },
    })
  );
  expect(targets).toEqual({
    workerName: 'example-prod',
    healthUrls: [
      'https://example.app/api/health/ready',
      'https://api.example.app/api/health/ready',
    ],
  });
});
