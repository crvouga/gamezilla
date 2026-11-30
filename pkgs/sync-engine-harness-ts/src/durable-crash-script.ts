import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { SCHEMA_EPOCH } from '@pkgs/sync-engine-client-ts/local-schema';
import {
  clientAlive,
  diedAtBoundary,
  durableAppend,
  type StoredWork,
  storedWork,
} from './durable-crash-actions';
import { setNote } from './mutations';
import { addClient, clearLocalData, mutate } from './regression-actions';
import {
  partition,
  restart,
  resumeNetwork,
} from './regression-random-faults-actions';
import type { SyncHarness } from './scenario-system';

export const LEDGER = 'ledger';
export const ALICE = 'alice';
export const BOB = 'bob';
const SETTLE_MS = 20_000;

async function aliceStep(
  s: Run<SyncHarness>,
  step: () => Promise<void>
): Promise<void> {
  if (!(await s.read(clientAlive, ALICE))) return;
  try {
    await step();
  } catch (error) {
    if (await s.read(diedAtBoundary, ALICE)) return;
    throw error;
  }
}

async function aliceSees(
  s: Run<SyncHarness>,
  pred: (work: StoredWork) => boolean
): Promise<void> {
  await aliceStep(s, async () => {
    await s.until(
      async (h) => ({
        alive: clientAlive(h, ALICE),
        work: await storedWork(h, ALICE, LEDGER),
      }),
      {
        maxMs: SETTLE_MS,
        pred: (v) => !v.alive || pred(v.work),
      }
    );
  });
}

const settledWith =
  (...tokens: string[]) =>
  (work: StoredWork) =>
    work.present &&
    work.queued.length === 0 &&
    tokens.every((t) => work.shown.includes(t));

export type ScriptEnd = {
  readonly schemaEpoch: number;
};

export async function runDurableCrashScript(
  s: Run<SyncHarness>
): Promise<ScriptEnd> {
  let schemaEpoch = SCHEMA_EPOCH;
  try {
    await s.apply(addClient, ALICE);
  } catch (error) {
    if (!(await s.read(diedAtBoundary, ALICE))) throw error;
  }
  await s.apply(addClient, BOB);
  await s.apply(mutate, BOB, setNote, { id: LEDGER, body: 'seed' });
  await aliceSees(s, settledWith());

  await aliceStep(s, () => s.apply(partition, ALICE, 'all'));
  await s.apply(durableAppend, ALICE, LEDGER, 'a1');
  await s.apply(durableAppend, ALICE, LEDGER, 'a2');
  await s.apply(durableAppend, BOB, LEDGER, 'b1');

  await aliceStep(s, () => s.apply(resumeNetwork, ALICE, 'all'));
  await aliceSees(s, settledWith('a1', 'a2', 'b1'));

  await aliceStep(s, () => s.apply(partition, ALICE, 'all'));
  await s.apply(durableAppend, ALICE, LEDGER, 'a3');
  await aliceStep(s, () => s.apply(clearLocalData, ALICE, 'cache'));

  await s.apply(durableAppend, ALICE, LEDGER, 'a4');
  if (await s.read(clientAlive, ALICE)) schemaEpoch = SCHEMA_EPOCH + 1;
  await aliceStep(s, () =>
    s.apply(restart, ALICE, {
      preserveLocalDb: true,
      schemaEpoch,
    })
  );
  await aliceStep(s, () => s.apply(resumeNetwork, ALICE, 'all'));
  await s.apply(durableAppend, ALICE, LEDGER, 'a5');
  await s.apply(durableAppend, BOB, LEDGER, 'b2');
  await aliceSees(s, settledWith('a3', 'a4', 'a5', 'b2'));
  return { schemaEpoch };
}
