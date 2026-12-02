import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  IndexTuning,
  Lookup,
} from '@pkgs/db-indexes-root-harness-ts/index-tuning-system';
import {
  daysPass,
  declare,
  indexTuningSystem,
  keepOwnIndex,
  LOOKUPS,
  lastTuningChanges,
  retiringLookups,
  TUNING_CONFIG,
  teamIndexKept,
  tune,
  tunedLookups,
  use,
  usesByLookup,
} from '@pkgs/db-indexes-root-harness-ts/index-tuning-system';
import type { Run } from '@pkgs/harness-root-shared-ts/run-types';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const RETIREMENT_WINDOW_DAYS = 1;
const DAYS = [1, 2, 40] as const;

type Command =
  | { readonly kind: 'declare'; readonly lookups: readonly Lookup[] }
  | { readonly kind: 'tune' }
  | { readonly kind: 'use'; readonly lookup: Lookup }
  | { readonly kind: 'daysPass'; readonly days: number }
  | { readonly kind: 'keepOwnIndex' };

type Model = {
  declared: Set<Lookup>;
  tuned: Set<Lookup>;
  retiring: Set<Lookup>;
  uses: Map<Lookup, number>;
  teamIndex: boolean;
  today: number;
  windowStart: Map<Lookup, number>;
  usesAtWindowStart: Map<Lookup, number>;
};

function initialModel(): Model {
  return {
    declared: new Set(),
    tuned: new Set(),
    retiring: new Set(),
    uses: new Map(),
    teamIndex: false,
    today: 0,
    windowStart: new Map(),
    usesAtWindowStart: new Map(),
  };
}

function sorted(set: Iterable<Lookup>): Lookup[] {
  return [...set].sort();
}

function modelTune(m: Model): boolean {
  const usesOf = (l: Lookup) => m.uses.get(l) ?? 0;
  const usedSince = sorted(m.retiring).filter(
    (l) => usesOf(l) > (m.usesAtWindowStart.get(l) ?? 0)
  );
  const added = sorted(m.declared).filter((l) => !m.tuned.has(l));
  const startsRetiring = sorted(m.tuned).filter(
    (l) => !(m.declared.has(l) || m.retiring.has(l))
  );
  const removed = sorted(m.retiring).filter(
    (l) =>
      !(m.declared.has(l) || usedSince.includes(l)) &&
      m.today - (m.windowStart.get(l) ?? 0) >= RETIREMENT_WINDOW_DAYS
  );
  const stillRetiring = new Set([
    ...sorted(m.retiring).filter(
      (l) => !(m.declared.has(l) || removed.includes(l))
    ),
    ...startsRetiring,
  ]);
  const restarts = new Set([...startsRetiring, ...usedSince]);
  const before = JSON.stringify(snapshotOf(m));
  const tuned = new Set([...m.tuned, ...added]);
  for (const l of removed) tuned.delete(l);
  const windowStart = new Map<Lookup, number>();
  const usesAtWindowStart = new Map<Lookup, number>();
  for (const l of stillRetiring) {
    const restart = restarts.has(l);
    windowStart.set(l, restart ? m.today : (m.windowStart.get(l) ?? 0));
    usesAtWindowStart.set(
      l,
      restart ? usesOf(l) : (m.usesAtWindowStart.get(l) ?? 0)
    );
  }
  m.tuned = tuned;
  m.retiring = stillRetiring;
  m.uses = new Map(
    sorted(tuned).map((l) => [l, added.includes(l) ? 0 : usesOf(l)])
  );
  m.windowStart = windowStart;
  m.usesAtWindowStart = usesAtWindowStart;
  return JSON.stringify(snapshotOf(m)) !== before;
}

function snapshotOf(m: Model) {
  return { tuned: sorted(m.tuned), retiring: sorted(m.retiring) };
}

function expectModelInvariants(m: Model): void {
  for (const l of m.retiring) expect(m.tuned.has(l)).toBe(true);
  expect(sorted(m.uses.keys())).toEqual(sorted(m.tuned));
  for (const l of m.retiring) {
    const start = m.windowStart.get(l);
    expect(start).toBeDefined();
    expect(present(start, 'start')).toBeLessThanOrEqual(m.today);
    expect(present(m.uses.get(l), 'm.uses.get(l)')).toBeGreaterThanOrEqual(
      m.usesAtWindowStart.get(l) ?? 0
    );
  }
}

async function retirementWindowsBegun(s: IndexTuning): Promise<boolean[]> {
  const now = s.tuner.clock.now();
  const metas = await s.tuner.db.readOwnedMeta();
  const usage = await s.tuner.db.readIndexUsage();
  return metas
    .filter((m) => m.deprecatedAt != null)
    .map(
      (m) =>
        present(m.deprecatedAt, 'm.deprecatedAt') <= now &&
        (usage.find((u) => u.name === m.name)?.scans ?? 0) >=
          (m.usageAtDeprecation ?? 0)
    );
}

function enabled(m: Model, c: Command): boolean {
  if (c.kind === 'use') return m.tuned.has(c.lookup);
  if (c.kind === 'keepOwnIndex') return !m.teamIndex;
  return true;
}

async function applyBoth(
  m: Model,
  h: Run<IndexTuning>,
  c: Command
): Promise<void> {
  switch (c.kind) {
    case 'declare':
      m.declared = new Set(c.lookups);
      await h.apply(declare, c.lookups);
      return;
    case 'tune': {
      const changed = modelTune(m);
      await h.apply(tune);
      expect((await h.read(lastTuningChanges)) > 0).toBe(changed);
      return;
    }
    case 'use':
      m.uses.set(c.lookup, (m.uses.get(c.lookup) ?? 0) + 1);
      await h.apply(use, c.lookup);
      return;
    case 'daysPass':
      m.today += c.days;
      await h.apply(daysPass, c.days);
      return;
    case 'keepOwnIndex':
      m.teamIndex = true;
      await h.apply(keepOwnIndex);
      return;
  }
}

async function expectAgreement(m: Model, h: Run<IndexTuning>): Promise<void> {
  expect(await h.read(tunedLookups)).toEqual(sorted(m.tuned));
  expect(await h.read(retiringLookups)).toEqual(sorted(m.retiring));
  expect(Object.fromEntries(await h.read(usesByLookup))).toEqual(
    Object.fromEntries(m.uses)
  );
  expect(await h.read(teamIndexKept)).toBe(m.teamIndex);
  expect(await h.read(retirementWindowsBegun)).toEqual(
    sorted(m.retiring).map(() => true)
  );
}

async function fingerprint(s: IndexTuning): Promise<string> {
  return JSON.stringify({
    indexes: await s.tuner.db.introspectIndexes(),
    metas: await s.tuner.db.readOwnedMeta(),
    usage: await s.tuner.db.readIndexUsage(),
    lastReport: s.tuner.lastReport,
  });
}

async function runCommands(
  commands: readonly Command[],
  seed: string
): Promise<string> {
  const m = initialModel();
  await using h = await indexTuningSystem.run({ seed });
  for (const c of commands) {
    if (!enabled(m, c)) continue;
    await applyBoth(m, h, c);
    await expectAgreement(m, h);
    expectModelInvariants(m);
  }
  return h.read(fingerprint);
}

const arbLookup = fc.constantFrom(...LOOKUPS);
const arbCommand: fc.Arbitrary<Command> = fc.oneof(
  {
    arbitrary: fc
      .subarray([...LOOKUPS])
      .map((lookups): Command => ({ kind: 'declare', lookups })),
    weight: 2,
  },
  { arbitrary: fc.constant<Command>({ kind: 'tune' }), weight: 3 },
  {
    arbitrary: arbLookup.map((lookup): Command => ({ kind: 'use', lookup })),
    weight: 2,
  },
  {
    arbitrary: fc
      .constantFrom(...DAYS)
      .map((days): Command => ({ kind: 'daysPass', days })),
    weight: 2,
  },
  { arbitrary: fc.constant<Command>({ kind: 'keepOwnIndex' }), weight: 1 }
);

describe('index tuning', () => {
  test('the tuning harness agrees with the model after every step, and replays identically', async () => {
    expect(TUNING_CONFIG.deprecationWindowDays).toBe(RETIREMENT_WINDOW_DAYS);
    await assertProperty(
      'index tuning = model',
      fc.asyncProperty(
        fc.array(arbCommand, { minLength: 10, maxLength: 40, size: 'max' }),
        async (commands) => {
          const first = await runCommands(commands, 'index-tuning');
          const again = await runCommands(commands, 'index-tuning');
          expect(again).toEqual(first);
        }
      ),
      { numRuns: 128 }
    );
  }, 60_000);
});
