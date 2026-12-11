import { expect, test } from 'bun:test';
import { type PromotePorts, promote } from '@libs/infra-server-ts/promote';
import type { CommitRelation } from '@libs/infra-server-ts/promotion';
import { recover } from '@libs/infra-server-ts/recover';
import type { CloudflareCall } from '@libs/infra-server-ts/rollback';
import {
  dict,
  type Infer,
  list,
  num,
  parseShape,
  shape,
  text,
} from '@libs/infra-server-ts/wire-shape';

const OLD_VERSION = '11111111-1111-4111-8111-111111111111';
const NEW_VERSION = '22222222-2222-4222-8222-222222222222';
const OLD_COMMIT = 'a'.repeat(40);
const NEW_COMMIT = 'b'.repeat(40);
const URLS = [
  'https://app.test/api/health/ready',
  'https://api.app.test/api/health/ready',
];
const REQUEST = {
  accountId: 'acct',
  workerName: 'app-prod',
  healthUrls: URLS,
  versionId: NEW_VERSION,
  commit: NEW_COMMIT,
  crons: ['* * * * *'],
  canary: {
    canaryPercentage: 10,
    baselineSamples: 2,
    canarySamples: 2,
    sampleIntervalMs: 0,
    probeTimeoutMs: 5000,
    maxErrorRate: 0,
    maxLatencyMultiplier: 3,
    minLatencyHeadroomMs: 1000,
    absoluteLatencyCeilingMs: 4000,
    toleratedSlowProbes: 1,
  },
};

const postedShape = shape({
  versions: list(shape({ version_id: text, percentage: num })),
  annotations: dict(text),
});

type Posted = Infer<typeof postedShape>;

type WorldOptions = {
  readonly relation: CommitRelation;
  readonly noInitialDeployment?: boolean;
  readonly liveCommit?: string | undefined;
  readonly healthy?: (
    version: string,
    versions: readonly {
      readonly version_id: string;
      readonly percentage: number;
    }[]
  ) => boolean;
  readonly probeLatencyMs?: (
    versions: readonly {
      readonly version_id: string;
      readonly percentage: number;
    }[]
  ) => number;
  readonly moveAfterFirstRead?: boolean;
  readonly schedules?: readonly string[];
};

function liveAnnotations(options: WorldOptions): Record<string, string> {
  if (!('liveCommit' in options)) return { 'workers/message': OLD_COMMIT };
  return options.liveCommit === undefined
    ? {}
    : { 'workers/message': options.liveCommit };
}

function initialDeployments(options: WorldOptions) {
  if (options.noInitialDeployment) return [];
  return [
    {
      created_on: '2026-12-01T00:00:00Z',
      versions: [{ version_id: OLD_VERSION, percentage: 100 }],
      annotations: liveAnnotations(options),
    },
  ];
}

function deploymentsFor(
  options: WorldOptions,
  posts: readonly Posted[],
  moved: boolean
) {
  return [
    ...initialDeployments(options),
    ...posts.map((posted, index) => ({
      created_on: `2026-12-01T00:0${String(index + 1)}:00Z`,
      versions: posted.versions,
      annotations: posted.annotations,
    })),
    ...(moved
      ? [
          {
            created_on: '2026-12-01T00:30:00Z',
            versions: [{ version_id: NEW_VERSION, percentage: 100 }],
            annotations: { 'workers/message': NEW_COMMIT },
          },
        ]
      : []),
  ];
}

function world(options: WorldOptions) {
  let live = options.noInitialDeployment ? '' : OLD_VERSION;
  let clockMs = 1_000;
  let activeVersions: readonly { version_id: string; percentage: number }[] =
    options.noInitialDeployment
      ? []
      : [{ version_id: OLD_VERSION, percentage: 100 }];
  const posts: Posted[] = [];
  const postPaths: string[] = [];
  const puts: unknown[] = [];
  let reads = 0;
  const call: CloudflareCall = async (method, path, body) => {
    if (method === 'PUT') {
      puts.push(body);
      return {};
    }
    if (method === 'POST') {
      const posted = parseShape(postedShape, body, 'posted deployment');
      postPaths.push(path);
      posts.push(posted);
      activeVersions = posted.versions;
      live =
        [...posted.versions].sort((a, b) => b.percentage - a.percentage)[0]
          ?.version_id ?? '';
      return {};
    }
    if (path.endsWith('/schedules')) {
      return {
        schedules: (options.schedules ?? ['* * * * *']).map((cron) => ({
          cron,
        })),
      };
    }
    reads += 1;
    const moved = options.moveAfterFirstRead === true && reads > 1;
    return { deployments: deploymentsFor(options, posts, moved) };
  };
  const ports: PromotePorts = {
    call,
    relation: async () => options.relation,
    probe: async () => {
      clockMs += options.probeLatencyMs?.(activeVersions) ?? 10;
      return (options.healthy ?? (() => true))(live, activeVersions);
    },
    sleep: async () => undefined,
    log: () => undefined,
    now: () => clockMs,
  };
  return { ports, posts, postPaths, puts, live: () => live };
}

test('a newer commit runs a 10% canary comparison before switching 100% traffic', async () => {
  const w = world({ relation: 'ahead' });
  const outcome = await promote(w.ports, REQUEST);
  expect(outcome).toEqual({ kind: 'promoted', from: OLD_VERSION });
  expect(w.posts).toHaveLength(2);
  expect(w.posts[0]?.versions).toEqual([
    { version_id: OLD_VERSION, percentage: 90 },
    { version_id: NEW_VERSION, percentage: 10 },
  ]);
  expect(w.posts[0]?.annotations['workers/message']).toBe(
    `canary 10%: ${NEW_COMMIT}`
  );
  expect(w.posts[1]?.versions).toEqual([
    { version_id: NEW_VERSION, percentage: 100 },
  ]);
  expect(w.posts[1]?.annotations['workers/message']).toBe(NEW_COMMIT);
});

test('first release with no prior version switches directly to 100%', async () => {
  const w = world({ relation: 'ahead', noInitialDeployment: true });
  const outcome = await promote(w.ports, REQUEST);
  expect(outcome).toEqual({ kind: 'promoted', from: undefined });
  expect(w.posts).toHaveLength(1);
  expect(w.posts[0]?.versions).toEqual([
    { version_id: NEW_VERSION, percentage: 100 },
  ]);
});

test('an older or identical commit changes nothing', async () => {
  for (const relation of ['behind', 'identical'] as const) {
    const w = world({ relation });
    const outcome = await promote(w.ports, REQUEST);
    expect(outcome.kind).toBe('skipped');
    expect(w.posts).toHaveLength(0);
    expect(w.live()).toBe(OLD_VERSION);
  }
});

test('a diverged or unordered candidate deploys nothing and fails', async () => {
  const diverged = world({ relation: 'diverged' });
  await expect(promote(diverged.ports, REQUEST)).rejects.toThrow('diverged');
  expect(diverged.posts).toHaveLength(0);
});

test('production moving between the decision and the switch deploys nothing', async () => {
  const w = world({ relation: 'ahead', moveAfterFirstRead: true });
  await expect(promote(w.ports, REQUEST)).rejects.toThrow('production moved');
  expect(w.posts).toHaveLength(0);
});

test('a candidate that is already live is a no-op', async () => {
  const w = world({ relation: 'ahead' });
  const outcome = await promote(w.ports, {
    ...REQUEST,
    versionId: OLD_VERSION,
  });
  expect(outcome).toEqual({ kind: 'skipped', reason: 'already live' });
  expect(w.posts).toHaveLength(0);
});

test('production with no recorded commit accepts the first promotion', async () => {
  const w = world({ relation: 'diverged', liveCommit: undefined });
  await expect(
    promote(w.ports, { ...REQUEST, canary: false })
  ).resolves.toMatchObject({
    kind: 'promoted',
  });
  expect(w.posts).toHaveLength(1);
});

test('a failed smoke check rolls back to the previous version and fails', async () => {
  const w = world({
    relation: 'ahead',
    healthy: (version) => version !== NEW_VERSION,
  });
  await expect(promote(w.ports, { ...REQUEST, canary: false })).rejects.toThrow(
    `rolled back to ${OLD_VERSION}; recovery health checks passed`
  );
  expect(w.posts).toHaveLength(2);
  expect(w.postPaths).toEqual([
    '/accounts/acct/workers/scripts/app-prod/deployments',
    '/accounts/acct/workers/scripts/app-prod/deployments?force=true',
  ]);
  expect(w.posts[1]?.versions[0]?.version_id).toBe(OLD_VERSION);
  expect(w.posts[1]?.annotations['workers/message']).toMatch(/^rollback\b/);
  expect(w.live()).toBe(OLD_VERSION);
});

test('a canary error regression rolls back without switching to 100% traffic', async () => {
  const w = world({
    relation: 'ahead',
    healthy: (_version, versions) =>
      !versions.some((v) => v.version_id === NEW_VERSION),
  });
  await expect(promote(w.ports, REQUEST)).rejects.toThrow(
    `rolled back to ${OLD_VERSION}; recovery health checks passed`
  );
  expect(w.posts).toHaveLength(2);
  expect(w.postPaths).toEqual([
    '/accounts/acct/workers/scripts/app-prod/deployments',
    '/accounts/acct/workers/scripts/app-prod/deployments?force=true',
  ]);
  expect(w.posts[0]?.versions).toEqual([
    { version_id: OLD_VERSION, percentage: 90 },
    { version_id: NEW_VERSION, percentage: 10 },
  ]);
  expect(w.posts[1]?.annotations['workers/message']).toMatch(
    /^rollback: .* failed canary/
  );
  expect(w.live()).toBe(OLD_VERSION);
  expect(w.puts).toEqual([]);
});

test('a canary latency regression triggers automatic rollback', async () => {
  const w = world({
    relation: 'ahead',
    probeLatencyMs: (versions) =>
      versions.some((v) => v.version_id === NEW_VERSION) ? 2000 : 50,
  });
  await expect(promote(w.ports, REQUEST)).rejects.toThrow('failed canary');
  expect(w.posts).toHaveLength(2);
  expect(w.live()).toBe(OLD_VERSION);
});

test('malformed identifiers deploy nothing', async () => {
  const w = world({ relation: 'ahead' });
  await expect(
    promote(w.ports, { ...REQUEST, versionId: 'latest' })
  ).rejects.toThrow('not a Worker version id');
  await expect(
    promote(w.ports, { ...REQUEST, commit: 'main' })
  ).rejects.toThrow('not a commit SHA');
  expect(w.posts).toHaveLength(0);
});

function recovery(healthy: boolean) {
  const history = [
    {
      created_on: '2026-12-01T00:00:00Z',
      versions: [{ version_id: OLD_VERSION, percentage: 100 }],
      annotations: { 'workers/message': OLD_COMMIT },
    },
    {
      created_on: '2026-12-01T00:01:00Z',
      versions: [{ version_id: NEW_VERSION, percentage: 100 }],
      annotations: { 'workers/message': NEW_COMMIT },
    },
  ];
  const posts: unknown[] = [];
  let live = NEW_VERSION;
  return {
    posts,
    options: {
      accountId: 'acct',
      workerName: 'app-prod',
      healthUrls: URLS,
      call: async (method: string, _path: string, body?: unknown) => {
        if (method === 'POST') {
          posts.push(body);
          live = OLD_VERSION;
          return {};
        }
        return { deployments: history };
      },
      ports: {
        probe: async () => healthy || live === OLD_VERSION,
        sleep: async () => undefined,
      },
    },
  };
}

test('recovery leaves a healthy production alone', async () => {
  const r = recovery(true);
  await expect(recover(r.options)).resolves.toEqual({ action: 'none' });
  expect(r.posts).toHaveLength(0);
});

test('recovery rolls an unhealthy production back to the earlier version', async () => {
  const r = recovery(false);
  await expect(recover(r.options)).resolves.toEqual({
    action: 'rolled-back',
    from: NEW_VERSION,
    to: OLD_VERSION,
  });
  expect(r.posts).toHaveLength(1);
});

test('a changed cron schedule is applied exactly once after the switch is verified', async () => {
  const w = world({ relation: 'ahead', schedules: ['* * * * *'] });
  await promote(w.ports, { ...REQUEST, crons: ['*/5 * * * *', '0 * * * *'] });
  expect(w.puts).toEqual([[{ cron: '*/5 * * * *' }, { cron: '0 * * * *' }]]);
});

test('an unchanged cron schedule issues no write, whatever its order', async () => {
  const w = world({ relation: 'ahead', schedules: ['0 * * * *', '* * * * *'] });
  await promote(w.ports, { ...REQUEST, crons: ['* * * * *', '0 * * * *'] });
  expect(w.puts).toEqual([]);
});

test('removing every cron clears the schedule', async () => {
  const w = world({ relation: 'ahead' });
  await promote(w.ports, { ...REQUEST, crons: [] });
  expect(w.puts).toEqual([[]]);
});

test('a rolled-back promotion never touches the schedule', async () => {
  const w = world({
    relation: 'ahead',
    healthy: (_version, versions) =>
      !versions.some((v) => v.version_id === NEW_VERSION),
    schedules: [],
  });
  await expect(promote(w.ports, REQUEST)).rejects.toThrow('rolled back');
  expect(w.puts).toEqual([]);
});

test('a superseded commit leaves the schedule alone', async () => {
  const w = world({ relation: 'behind', schedules: [] });
  await promote(w.ports, REQUEST);
  expect(w.puts).toEqual([]);
});

test('re-running a promotion that is already live still converges the schedule', async () => {
  const w = world({ relation: 'ahead', schedules: [] });
  await promote(w.ports, { ...REQUEST, versionId: OLD_VERSION });
  expect(w.posts).toHaveLength(0);
  expect(w.puts).toEqual([[{ cron: '* * * * *' }]]);
});

// regression: promote-read-timeout-fails-release
test('a transient timeout reading production or comparing commits does not fail the release', async () => {
  const w = world({ relation: 'ahead' });
  let readFailures = 1;
  let relationFailures = 2;
  const waits: number[] = [];
  const ports: PromotePorts = {
    ...w.ports,
    call: async (method, path, body) => {
      if (method === 'GET' && readFailures > 0) {
        readFailures -= 1;
        throw new DOMException('timeout', 'TimeoutError');
      }
      return w.ports.call(method, path, body);
    },
    relation: async (live, candidate) => {
      if (relationFailures > 0) {
        relationFailures -= 1;
        throw new DOMException('timeout', 'TimeoutError');
      }
      return w.ports.relation(live, candidate);
    },
    sleep: async (ms) => {
      waits.push(ms);
    },
  };
  const outcome = await promote(ports, REQUEST);
  expect(outcome).toEqual({ kind: 'promoted', from: OLD_VERSION });
  expect(w.posts).toHaveLength(2);
  expect(waits).toEqual([500, 500, 1000]);
});

test('reads that keep failing still fail the promotion without switching traffic', async () => {
  const w = world({ relation: 'ahead' });
  let attempts = 0;
  const ports: PromotePorts = {
    ...w.ports,
    relation: async () => {
      attempts += 1;
      throw new DOMException('timeout', 'TimeoutError');
    },
  };
  await expect(promote(ports, REQUEST)).rejects.toThrow('timeout');
  expect(attempts).toBe(3);
  expect(w.posts).toHaveLength(0);
});

test('the traffic switch is never retried', async () => {
  const w = world({ relation: 'ahead' });
  let posts = 0;
  const ports: PromotePorts = {
    ...w.ports,
    call: async (method, path, body) => {
      if (method === 'POST') {
        posts += 1;
        throw new DOMException('timeout', 'TimeoutError');
      }
      return w.ports.call(method, path, body);
    },
  };
  await expect(promote(ports, REQUEST)).rejects.toThrow('timeout');
  expect(posts).toBe(1);
});

test('a timed out full switch proceeds only when the full deployment is live', async () => {
  for (const applied of [true, false]) {
    const w = world({ relation: 'ahead', schedules: [] });
    let writes = 0;
    const ports: PromotePorts = {
      ...w.ports,
      call: async (method, path, body) => {
        if (method === 'POST' && ++writes === 2) {
          if (applied) await w.ports.call(method, path, body);
          throw new DOMException('timeout', 'TimeoutError');
        }
        return w.ports.call(method, path, body);
      },
    };
    const outcome = promote(ports, REQUEST);
    if (applied) {
      expect(await outcome).toEqual({ kind: 'promoted', from: OLD_VERSION });
      expect(w.puts).toHaveLength(1);
    } else {
      await expect(outcome).rejects.toThrow('timeout');
      expect(w.puts).toHaveLength(0);
    }
    expect(writes).toBe(2);
  }
});
