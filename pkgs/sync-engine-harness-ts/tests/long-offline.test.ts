import { expect, test } from 'bun:test';
import {
  abstractStepViolations,
  emptyAbstractMemory,
  observeAbstractState,
} from '@pkgs/sync-engine-harness-ts/abstract-state';
import { FAULT_PROFILES } from '@pkgs/sync-engine-harness-ts/fault-profiles';
import { runUnderFaultProfile } from '@pkgs/sync-engine-harness-ts/fault-sweep';
import { DAY_MS } from '@pkgs/sync-engine-harness-ts/long-offline-model';
import { openDevices } from '@pkgs/sync-engine-harness-ts/offline-sweep';
import { performWorkloadStep } from '@pkgs/sync-engine-harness-ts/offline-workload';
import { online } from '@pkgs/sync-engine-harness-ts/regression-actions';
import {
  auth,
  crash,
  netSet,
  restart,
  restartWithSchema,
  serverPrune,
} from '@pkgs/sync-engine-harness-ts/regression-random-faults-actions';
import { queuedEdits } from '@pkgs/sync-engine-harness-ts/sync-observations';

const DEVICES = ['phone', 'laptop'] as const;

async function writeNotes(
  scenario: Parameters<Parameters<typeof runUnderFaultProfile>[0]['body']>[0],
  device: number,
  count: number
): Promise<void> {
  for (let n = 0; n < count; n += 1) {
    await performWorkloadStep(
      scenario.s,
      DEVICES,
      { kind: 'append', device, note: n % 3 },
      { n: scenario.ledger.length, ledger: scenario.ledger }
    );
  }
}

async function expectNoAbstractViolation(
  scenario: Parameters<Parameters<typeof runUnderFaultProfile>[0]['body']>[0]
): Promise<void> {
  const state = await observeAbstractState(scenario.s, scenario.ledger);
  expect(
    abstractStepViolations(emptyAbstractMemory(), state, scenario.ledger)
  ).toEqual([]);
}

test('writes made offline survive six months away, an app update, a deploy and a prune, then reach everyone once', async () => {
  const outcome = await runUnderFaultProfile({
    profile: FAULT_PROFILES.reliable,
    seed: 11,
    body: async (scenario) => {
      const { s } = scenario;
      await openDevices(s);
      await s.apply(online, 'phone', false);
      await writeNotes(scenario, 0, 12);
      await writeNotes(scenario, 1, 4);
      await s.advanceTime(1_000);
      await s.apply(crash, 'phone');
      await s.apply(crash, 'laptop');
      await s.advanceTime(183 * DAY_MS);
      await s.apply(restart, 'server', { preserveLocalDb: true });
      await s.apply(serverPrune, 0);
      await s.apply(netSet, 'phone', 'all', 'down');
      await s.apply(restartWithSchema, 'phone', 'epochBump');
      expect((await s.read(queuedEdits, 'phone'))?.length).toBe(12);
      await expectNoAbstractViolation(scenario);
      await s.apply(restartWithSchema, 'laptop', 'extraColumn');
      await s.apply(netSet, 'phone', 'all', 'ok');
      await s.apply(online, 'phone', true);
    },
  });
  expect(outcome.violations).toEqual([]);
  expect(outcome.writes).toBe(16);
});

test.each(['refreshUnavailable', 'upgrade_required'] as const)(
  'a client whose credentials are %s keeps every pending write and uploads it once the problem is fixed',
  async (status) => {
    const outcome = await runUnderFaultProfile({
      profile: FAULT_PROFILES.reliable,
      seed: 12,
      body: async (scenario) => {
        const { s } = scenario;
        await openDevices(s);
        await s.apply(online, 'phone', false);
        await writeNotes(scenario, 0, 5);
        await s.apply(auth, 'phone', status);
        await s.apply(online, 'phone', true);
        await s.advanceTime(10 * 60_000);
        expect((await s.read(queuedEdits, 'phone'))?.length).toBe(5);
        await expectNoAbstractViolation(scenario);
        await s.advanceTime(60_000);
        await s.apply(auth, 'phone', 'valid');
      },
    });
    expect(outcome.violations).toEqual([]);
  }
);
