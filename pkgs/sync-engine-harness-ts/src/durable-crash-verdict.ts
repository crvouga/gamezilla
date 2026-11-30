import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { appendedTokens } from './append-note-mutation';
import {
  clientAlive,
  type DurableWriteOutcome,
  durableCrashes,
  durableWriteOutcomes,
  type StoredWork,
  storedWork,
} from './durable-crash-actions';
import type { CrashMoment, DurableBoundary } from './durable-crash-points';
import { ALICE, LEDGER, type ScriptEnd } from './durable-crash-script';
import { expectInSync } from './expect-in-sync';
import { liveNote } from './reads';
import { restart } from './regression-random-faults-actions';
import type { SyncHarness } from './scenario-system';

export type WriteVerdict = {
  readonly token: string;
  readonly told: DurableWriteOutcome;
  readonly kept: boolean;
  readonly applied: number;
};

export type CrashVerdict = {
  readonly crash: {
    readonly boundary: DurableBoundary;
    readonly when: CrashMoment;
  } | null;
  readonly leftBehind: StoredWork;
  readonly writes: readonly WriteVerdict[];
  readonly agrees: boolean;
};

function count(tokens: readonly string[], token: string): number {
  return tokens.filter((t) => t === token).length;
}

export async function restartAndSettle(
  s: Run<SyncHarness>,
  end: ScriptEnd
): Promise<CrashVerdict> {
  const crashed = !(await s.read(clientAlive, ALICE));
  const crash = (await s.read(durableCrashes)).find(
    (c) => c.clientId === ALICE
  );
  const leftBehind = await s.read(storedWork, ALICE, LEDGER);
  if (crashed) {
    await s.apply(restart, ALICE, {
      preserveLocalDb: true,
      schemaEpoch: end.schemaEpoch,
    });
  }
  await expectInSync(s);
  const server = await s.read(liveNote, 'server', LEDGER);
  const local = await s.read(liveNote, ALICE, LEDGER);
  const applied = appendedTokens(server?.body ?? '');
  const told = await s.read(durableWriteOutcomes);
  const kept = new Set([...leftBehind.shown, ...leftBehind.queued]);
  return {
    crash:
      crash === undefined
        ? null
        : { boundary: crash.boundary, when: crash.when },
    leftBehind,
    agrees: local !== null && local.body === server?.body,
    writes: Object.entries(told).map(([token, outcome]) => ({
      token,
      told: outcome,
      kept: kept.has(token),
      applied: count(applied, token),
    })),
  };
}

export function owedApplications(write: WriteVerdict): 0 | 1 | 'atMostOnce' {
  if (write.told === 'refused' || write.told === 'notMade') return 0;
  if (write.told === 'acknowledged' || write.kept) return 1;
  return 'atMostOnce';
}

export function workLostOrDoubled(verdict: CrashVerdict): string[] {
  const violations: string[] = [];
  if (!verdict.agrees) violations.push('device and server disagree after sync');
  for (const write of verdict.writes) {
    const owed = owedApplications(write);
    const ok =
      owed === 'atMostOnce' ? write.applied <= 1 : write.applied === owed;
    if (!ok) {
      violations.push(
        `${write.token}: told ${write.told}${write.kept ? ', kept on device' : ''}; applied ${String(write.applied)}x, owed ${String(owed)}`
      );
    }
  }
  return violations;
}
