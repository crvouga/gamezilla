import { expect, test } from 'bun:test';
import { SMOKE_ATTEMPTS } from '@libs/infra-server-ts/release-health';
import {
  currentVersionId,
  goLive,
  type ReleasePorts,
  releaseWorker,
  uploadVersion,
  type WranglerResult,
} from '@libs/infra-server-ts/worker-release';

const PREVIOUS = '11111111-1111-4111-8111-111111111111';
const NEXT = '22222222-2222-4222-8222-222222222222';
const OLDER = '33333333-3333-4333-8333-333333333333';
const WORKER = 'app-prod';
const URLS = ['https://app.test/api/health', 'https://api.app.test/api/health'];

type World = {
  readonly calls: string[][];
  readonly ports: ReleasePorts;
};

function ok(
  stdout = '',
  output: WranglerResult['output'] = []
): WranglerResult {
  return { exitCode: 0, stdout, stderr: '', output };
}

function failed(stderr: string): WranglerResult {
  return { exitCode: 1, stdout: '', stderr, output: [] };
}

function status(versionId: string): string {
  return JSON.stringify({
    versions: [{ version_id: versionId, percentage: 100 }],
  });
}

function world(options: {
  readonly live?: string;
  readonly upload?: WranglerResult;
  readonly healthy?: (url: string) => boolean;
}): World {
  const calls: string[][] = [];
  const ports: ReleasePorts = {
    wrangler: async (args) => {
      calls.push([...args]);
      const command = args.slice(0, 2).join(' ');
      if (command === 'deployments status') {
        return options.live === undefined
          ? failed(`The Worker ${WORKER} has no deployments.`)
          : ok(status(options.live));
      }
      if (command === 'versions upload') {
        return (
          options.upload ??
          ok('', [{ type: 'version-upload', version_id: NEXT }])
        );
      }
      if (args[0] === 'deploy') {
        return ok('', [{ type: 'deploy', version_id: NEXT }]);
      }
      return ok();
    },
    probe: async (url) => options.healthy?.(url) ?? true,
    sleep: async () => {},
    log: () => {},
  };
  return { calls, ports };
}

const REQUEST = {
  workerName: WORKER,
  config: '/app/.cache/wrangler.prd.json',
  secretsFile: '/app/.cache/secrets.json',
  message: 'abc123',
  healthUrls: URLS,
};

function commands(calls: readonly string[][]): string[] {
  return calls.map((args) =>
    args[0] === 'deploy' ? 'deploy' : args.slice(0, 2).join(' ')
  );
}

test('a release uploads one version and sends it all traffic', async () => {
  const { calls, ports } = world({ live: PREVIOUS });
  const result = await releaseWorker(ports, REQUEST);
  expect(result).toEqual({
    versionId: NEXT,
    previousVersionId: PREVIOUS,
    mode: 'version',
  });
  expect(commands(calls)).toEqual([
    'deployments status',
    'versions upload',
    'deployments status',
    'versions deploy',
    'triggers deploy',
  ]);
  expect(calls[1]).toContain('--secrets-file');
  expect(calls[3]).toContain(`${NEXT}@100%`);
  expect(calls[3]).toContain('--yes');
});

test('a failed smoke check redeploys the previous version and fails', async () => {
  const { calls, ports } = world({
    live: PREVIOUS,
    healthy: (url) => !url.includes('api.app'),
  });
  await expect(releaseWorker(ports, REQUEST)).rejects.toThrow(
    `rollback to ${PREVIOUS} did not restore health`
  );
  const deploys = calls.filter(
    (args) => args[0] === 'versions' && args[1] === 'deploy'
  );
  expect(deploys.map((args) => args[2])).toEqual([
    `${NEXT}@100%`,
    `${PREVIOUS}@100%`,
  ]);
});

// regression: cd-rollback-unverified-recovery
test('an unhealthy rollback is reported as failed recovery', async () => {
  let probes = 0;
  const { ports } = world({
    live: PREVIOUS,
    healthy: () => {
      probes += 1;
      return false;
    },
  });
  await expect(releaseWorker(ports, REQUEST)).rejects.toThrow(
    `rollback to ${PREVIOUS} did not restore health`
  );
  expect(probes).toBe(2 * SMOKE_ATTEMPTS * URLS.length);
});

// regression: cd-rollback-unverified-recovery
test('automatic rollback validates both hosts before reporting recovery', async () => {
  const probes: string[] = [];
  const { ports } = world({
    live: PREVIOUS,
    healthy: (url) => {
      probes.push(url);
      return probes.length > SMOKE_ATTEMPTS * URLS.length;
    },
  });
  await expect(releaseWorker(ports, REQUEST)).rejects.toThrow(
    `rolled back to ${PREVIOUS}; recovery health checks passed`
  );
  expect(probes.slice(-URLS.length)).toEqual(URLS);
});

test('the smoke check waits for a version that becomes healthy', async () => {
  let probes = 0;
  const { ports } = world({
    live: PREVIOUS,
    healthy: () => {
      probes += 1;
      return probes > 3;
    },
  });
  await expect(releaseWorker(ports, REQUEST)).resolves.toMatchObject({
    versionId: NEXT,
  });
});

test('a health URL that never answers is probed a bounded number of times', async () => {
  let probes = 0;
  const { ports } = world({
    live: PREVIOUS,
    healthy: () => {
      probes += 1;
      return false;
    },
  });
  await expect(releaseWorker(ports, REQUEST)).rejects.toThrow();
  expect(probes).toBe(2 * SMOKE_ATTEMPTS * URLS.length);
});

test('a first release with a failed smoke check says nothing was rolled back', async () => {
  const { calls, ports } = world({ healthy: () => false });
  await expect(releaseWorker(ports, REQUEST)).rejects.toThrow(
    'no earlier version to roll back to'
  );
  expect(
    calls.filter((args) => args[0] === 'versions' && args[1] === 'deploy')
  ).toHaveLength(1);
});

test('a pending Durable Object migration ships with wrangler deploy', async () => {
  const { calls, ports } = world({
    live: PREVIOUS,
    upload: failed(
      'This Worker has a pending Durable Object migration, which cannot be applied by `wrangler versions upload`.'
    ),
  });
  const result = await releaseWorker(ports, REQUEST);
  expect(result.mode).toBe('migration');
  expect(commands(calls)).toEqual([
    'deployments status',
    'versions upload',
    'deployments status',
    'deploy',
  ]);
});

test('any other upload failure stops the release before traffic moves', async () => {
  const { calls, ports } = world({
    live: PREVIOUS,
    upload: failed('Authentication error [code: 10000]'),
  });
  await expect(releaseWorker(ports, REQUEST)).rejects.toThrow(
    'versions upload failed'
  );
  expect(
    calls.some((args) => args[0] === 'versions' && args[1] === 'deploy')
  ).toBe(false);
});

test('the live version is the one with the most traffic', async () => {
  const ports: ReleasePorts = {
    ...world({}).ports,
    wrangler: async () =>
      ok(
        JSON.stringify({
          versions: [
            { version_id: PREVIOUS, percentage: 10 },
            { version_id: NEXT, percentage: 90 },
          ],
        })
      ),
  };
  expect(await currentVersionId(ports, WORKER)).toBe(NEXT);
});

test('a release does not overwrite a rollback made while it ran', async () => {
  const { calls, ports } = world({ live: OLDER });
  const upload = await uploadVersion(ports, REQUEST);
  await expect(goLive(ports, REQUEST, upload, PREVIOUS)).rejects.toThrow(
    `moved from ${PREVIOUS} to ${OLDER}`
  );
  expect(
    calls.some((args) => args[0] === 'versions' && args[1] === 'deploy')
  ).toBe(false);
});

test('the upload takes no traffic until go-live', async () => {
  const { calls, ports } = world({ live: PREVIOUS });
  const upload = await uploadVersion(ports, REQUEST);
  expect(upload).toEqual({ mode: 'version', versionId: NEXT });
  expect(commands(calls)).toEqual(['versions upload']);
  await goLive(ports, REQUEST, upload, PREVIOUS);
  expect(commands(calls)).toEqual([
    'versions upload',
    'deployments status',
    'versions deploy',
    'triggers deploy',
  ]);
});

test('a release to a renamed Worker checks the hostnames before it ships and moves them before its smoke check', async () => {
  const steps: string[] = [];
  const { calls, ports } = world({ healthy: () => steps.includes('point') });
  const result = await goLive(
    ports,
    {
      ...REQUEST,
      route: {
        check: async () => {
          steps.push(`check after ${commands(calls).join(',')}`);
        },
        point: async () => {
          steps.push('point');
        },
      },
    },
    { mode: 'migration' },
    undefined
  );
  expect(result.mode).toBe('migration');
  expect(steps).toEqual(['check after deployments status', 'point']);
  expect(commands(calls)).toEqual(['deployments status', 'deploy']);
});

test('a hostname that cannot be moved stops the release before anything ships', async () => {
  const { calls, ports } = world({});
  await expect(
    goLive(
      ports,
      {
        ...REQUEST,
        route: {
          check: async () => {
            throw new Error(
              'Cloudflare PUT workers/scripts/app-production/domains/records: HTTP 403'
            );
          },
          point: async () => {},
        },
      },
      { mode: 'migration' },
      undefined
    )
  ).rejects.toThrow('HTTP 403');
  expect(commands(calls)).toEqual(['deployments status']);
});
