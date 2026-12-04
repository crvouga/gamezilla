import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import type { SyncArgs } from './args';
import { exampleSystem, faultProfileRuntime } from './example-app-system';
import type { FaultAdversary, FaultMove } from './fault-adversary';
import { createFaultAdversary } from './fault-adversary';
import type { FaultProfile } from './fault-profiles';
import { liveNotes } from './reads';
import type { SyncHarness } from './scenario-system';
import { clientIds, inSync } from './sync-observations';
import type { LedgerWrite } from './write-ledger';
import { ledgerViolations, statusViolations } from './write-ledger';

export const HEAL_BUDGET_MS = 10 * 60_000;
const HEAL_STEP_MS = 1_000;
const HEAL_STEPS = HEAL_BUDGET_MS / HEAL_STEP_MS;

export type FaultScenario = {
  readonly s: Run<SyncHarness>;
  readonly adversary: FaultAdversary;
  readonly chaos: () => Promise<readonly FaultMove[]>;
  readonly ledger: LedgerWrite[];
  readonly statusSeen: string[];
};

export type FaultSweepOutcome = {
  readonly profile: string;
  readonly seed: number;
  readonly moves: readonly FaultMove[];
  readonly writes: number;
  readonly violations: readonly string[];
  readonly convergedAfterMs: number | null;
  readonly notes: Readonly<Record<string, Readonly<Record<string, string>>>>;
};

async function notesByNode(
  s: Run<SyncHarness>
): Promise<Record<string, Record<string, string>>> {
  const out: Record<string, Record<string, string>> = {};
  for (const node of ['server', ...(await s.read(clientIds))]) {
    const rows = await s.read(liveNotes, node);
    out[node] = Object.fromEntries(rows.map((row) => [row.id, row.body]));
  }
  return out;
}

type SettledCheck = {
  readonly agreed: boolean;
  readonly ledger: readonly string[];
};

type SettledOutcome = {
  readonly violations: string[];
  readonly after: number | null;
};

async function checkSettled(scenario: FaultScenario): Promise<SettledCheck> {
  const agreed = await scenario.s.read(inSync);
  const ledger = await ledgerViolations(scenario.s, scenario.ledger);
  return { agreed, ledger };
}

function settledAfter(
  check: SettledCheck,
  waited: number
): SettledOutcome | null {
  if (!check.agreed || check.ledger.length > 0) return null;
  return { violations: [], after: waited };
}

function unsettled(check: SettledCheck): SettledOutcome {
  return {
    violations: [
      ...(check.agreed
        ? []
        : ['devices never agreed after the network healed']),
      ...check.ledger,
    ],
    after: null,
  };
}

async function settledViolations(
  scenario: FaultScenario
): Promise<SettledOutcome> {
  for (let step = 0; step < HEAL_STEPS; step += 1) {
    const settled = settledAfter(
      await checkSettled(scenario),
      step * HEAL_STEP_MS
    );
    if (settled !== null) return settled;
    await scenario.s.advanceTime(HEAL_STEP_MS);
  }
  const last = await checkSettled(scenario);
  return settledAfter(last, HEAL_STEPS * HEAL_STEP_MS) ?? unsettled(last);
}

export async function runUnderFaultProfile(args: {
  readonly profile: FaultProfile;
  readonly seed: number;
  readonly args?: Partial<SyncArgs>;
  readonly body: (scenario: FaultScenario) => Promise<void>;
}): Promise<FaultSweepOutcome> {
  await using s = await exampleSystem.run({
    seed: args.seed,
    runtime: faultProfileRuntime(args.profile.name),
    args: { clientCount: 0, ...args.args },
  });
  const adversary = createFaultAdversary(args.profile, args.seed);
  const statusSeen: string[] = [];
  const scenario: FaultScenario = {
    s,
    adversary,
    ledger: [],
    statusSeen,
    chaos: async () => {
      statusSeen.push(...(await statusViolations(s)));
      return adversary.turn(s);
    },
  };
  await args.body(scenario);
  await adversary.heal(s);
  const settled = await settledViolations(scenario);
  return {
    profile: args.profile.name,
    seed: args.seed,
    moves: adversary.applied(),
    writes: scenario.ledger.length,
    violations: [
      ...new Set([...statusSeen, ...(await statusViolations(s))]),
      ...settled.violations,
    ],
    convergedAfterMs: settled.after,
    notes: await notesByNode(s),
  };
}
