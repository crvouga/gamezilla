import { expect, test } from 'bun:test';
import {
  goLive,
  type ReleasePorts,
  type WranglerResult,
} from '@libs/infra-server-ts/worker-release';

const PREVIOUS = '228f6e90-36b0-4e69-994e-c4e3e95309a4';
const NEXT = '5ed62ede-8b9b-4ee4-8919-e0dcec244e49';
const OLDER = '33333333-3333-4333-8333-333333333333';
const FAILURE = {
  exitCode: 1,
  stdout: 'Fetching latest deployment',
  stderr: `A request to the Cloudflare API (/accounts/account/workers/scripts/gamezilla-prod/versions/${PREVIOUS}) failed.\nInternal authentication error: internal server error [code: 10500]`,
  output: [],
} satisfies WranglerResult;
const REQUEST = {
  workerName: 'gamezilla-prod',
  config: '/app/.cache/wrangler.json',
  message: 'abc123',
  healthUrls: ['https://app.test/api/health'],
};

function world(results: readonly WranglerResult[]) {
  let live = PREVIOUS;
  let deployments = 0;
  let probes = 0;
  const sleeps: number[] = [];
  const logs: string[] = [];
  const ports: ReleasePorts = {
    wrangler: async (args) => {
      if (args[0] === 'deployments') {
        return {
          exitCode: 0,
          stdout: JSON.stringify({
            versions: [{ version_id: live, percentage: 100 }],
          }),
          stderr: '',
          output: [],
        };
      }
      if (args[0] === 'versions' && args[1] === 'deploy') {
        const result = results[deployments++];
        if (result) return result;
        live = NEXT;
      }
      return { exitCode: 0, stdout: '', stderr: '', output: [] };
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    log: (line) => {
      logs.push(line);
    },
    probe: async () => {
      probes++;
      return true;
    },
  };
  return {
    ports,
    sleeps,
    logs,
    deployments: () => deployments,
    probes: () => probes,
    rollback: () => {
      live = OLDER;
    },
  };
}

function release(ports: ReleasePorts) {
  return goLive(ports, REQUEST, { mode: 'version', versionId: NEXT }, PREVIOUS);
}

// regression: release-cloudflare-version-read-10500
test('a transient version read recovers and still smoke-checks the release', async () => {
  const w = world([FAILURE]);
  await expect(release(w.ports)).resolves.toMatchObject({ versionId: NEXT });
  expect(w.deployments()).toBe(2);
  expect(w.sleeps).toEqual([2000]);
  expect(w.probes()).toBe(1);
  expect(w.logs.join('\n')).toContain('10500');
});

test('persistent version read failure exhausts a bounded recovery budget', async () => {
  const w = world([FAILURE, FAILURE, FAILURE]);
  await expect(release(w.ports)).rejects.toThrow('versions deploy failed');
  expect(w.deployments()).toBe(3);
  expect(w.sleeps).toEqual([2000, 4000]);
  expect(w.probes()).toBe(0);
});

test('a rollback during the recovery delay prevents another deployment', async () => {
  const w = world([FAILURE]);
  await expect(
    release({
      ...w.ports,
      sleep: async (ms) => {
        await w.ports.sleep(ms);
        w.rollback();
      },
    })
  ).rejects.toThrow('moved');
  expect(w.deployments()).toBe(1);
  expect(w.probes()).toBe(0);
});

test.each([
  { ...FAILURE, stderr: 'Authentication error [code: 10000]' },
  { ...FAILURE, stderr: 'internal server error [code: 10500]' },
  {
    ...FAILURE,
    stdout:
      'Fetching latest deployment\nYour current deployment has 1 version(s):',
  },
  {
    ...FAILURE,
    stderr: FAILURE.stderr.replace(`/versions/${PREVIOUS}`, '/deployments'),
  },
])('other failures stop without replaying a write: %j', async (result) => {
  const w = world([result]);
  await expect(release(w.ports)).rejects.toThrow('versions deploy failed');
  expect(w.deployments()).toBe(1);
  expect(w.sleeps).toEqual([]);
});

test('a failed live-version recheck stops recovery before another write', async () => {
  const w = world([FAILURE]);
  let reads = 0;
  await expect(
    release({
      ...w.ports,
      wrangler: async (args) => {
        if (args[0] === 'deployments' && ++reads > 1) {
          return { ...FAILURE, stderr: 'Authentication error [code: 10000]' };
        }
        return w.ports.wrangler(args);
      },
    })
  ).rejects.toThrow('deployments status failed');
  expect(w.deployments()).toBe(1);
});
