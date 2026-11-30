import { expect, test } from 'bun:test';
import type { PlanJson } from '@libs/infra-shared-ts/plan-policy';
import {
  hasRetiredRemoteForget,
  retiredRemoteArgs,
  retiredRemoteDenials,
} from '@libs/infra-shared-ts/retired-remote';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const PATHS = { tofuDir: 'infra', cacheDir: 'cache' };
const WORKER = 'module.population_service.railway_service_instance.worker';

function plan(address: string, actions: readonly string[]): PlanJson {
  return {
    resource_changes: [
      {
        address,
        mode: 'managed',
        type: 'railway_service_instance',
        change: { actions },
      },
    ],
  };
}

// regression: retired-railway-population-refresh
// Infra 46357145523: the deleted Railway project refused the refresh.
test('deleted population service is forgotten without refreshing it', () => {
  const input = plan(WORKER, ['forget']);
  expect(hasRetiredRemoteForget(input)).toBe(true);
  expect(retiredRemoteDenials(input)).toEqual([]);
  const args = retiredRemoteArgs(PATHS, { stack: 'foundation', env: 'prd' });
  expect(args).toContain('-refresh=false');
  expect(args).toContain('-target=module.population_service');
});

test('the forget never permits a remote mutation or an unrelated forget', () => {
  assertProperty(
    'retired remote forgetting cannot mutate remote infrastructure',
    fc.property(
      fc.constantFrom('create', 'update', 'delete', 'forget'),
      fc.string({ minLength: 1 }),
      (action, address) => {
        if (action !== 'forget') {
          expect(retiredRemoteDenials(plan(WORKER, [action]))).toHaveLength(1);
        }
        expect(
          retiredRemoteDenials(plan(`module.database.${address}`, [action]))
        ).toHaveLength(1);
      }
    )
  );
});

test('a forgotten scope needs nothing and other stacks are refused', () => {
  expect(hasRetiredRemoteForget(plan(WORKER, ['no-op']))).toBe(false);
  expect(hasRetiredRemoteForget({})).toBe(false);
  expect(() =>
    retiredRemoteArgs(PATHS, { stack: 'edge', env: 'prd' })
  ).toThrow();
});
