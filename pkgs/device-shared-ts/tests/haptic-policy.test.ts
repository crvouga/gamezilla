import { expect, test } from 'bun:test';
import {
  createPolicedHaptics,
  OUTCOME_REPEAT_MS,
  SELECTION_QUIET_MS,
} from '@pkgs/device-shared-ts/haptic-policy';
import type { HapticKind } from '@pkgs/device-shared-ts/haptics';
import { createRecordingHaptics } from '@pkgs/device-shared-ts/haptics';

type Trigger = { readonly kind: HapticKind; readonly at: number };

function replay(triggers: readonly Trigger[]): readonly Trigger[] {
  const recording = createRecordingHaptics();
  let now = 0;
  const policed = createPolicedHaptics(recording, { now: () => now });
  const delivered: Trigger[] = [];
  for (const trigger of triggers) {
    now = trigger.at;
    const before = recording.calls.length;
    policed[trigger.kind]();
    if (recording.calls.length > before) delivered.push(trigger);
  }
  return delivered;
}

const KINDS: readonly HapticKind[] = ['selection', 'success', 'error'];
const GAPS = [
  0,
  SELECTION_QUIET_MS - 1,
  SELECTION_QUIET_MS,
  OUTCOME_REPEAT_MS - 1,
  OUTCOME_REPEAT_MS,
];

function extendScript(shorter: readonly Trigger[]): Trigger[][] {
  const last = shorter.at(-1)?.at ?? 0;
  return KINDS.flatMap((kind) =>
    GAPS.map((gap) => [...shorter, { kind, at: last + gap }])
  );
}

function* everyScript(length: number): Generator<readonly Trigger[]> {
  let scripts: Trigger[][] = [[]];
  for (const _step of Array.from({ length })) {
    scripts = scripts.flatMap(extendScript);
  }
  yield* scripts;
}

test('the first trigger of any kind is always delivered', () => {
  for (const kind of KINDS) {
    expect(replay([{ kind, at: 0 }])).toHaveLength(1);
  }
});

test('a burst of selections while dragging produces one tick per quiet window', () => {
  const burst = Array.from({ length: 10 }, (_, i) => ({
    kind: 'selection' as const,
    at: i * 10,
  }));
  expect(replay(burst).map((t) => t.at)).toEqual([0, 60]);
});

test('a repeated outcome inside the repeat window is dropped but a different outcome is kept', () => {
  expect(
    replay([
      { kind: 'success', at: 0 },
      { kind: 'success', at: 100 },
      { kind: 'error', at: 120 },
      { kind: 'success', at: OUTCOME_REPEAT_MS },
    ]).map((t) => `${t.kind}@${t.at}`)
  ).toEqual(['success@0', 'error@120', `success@${OUTCOME_REPEAT_MS}`]);
});

function selectionSpacingHolds(delivered: readonly Trigger[]): boolean {
  return delivered.every((trigger, index) => {
    const previous = delivered[index - 1];
    return (
      trigger.kind !== 'selection' ||
      previous === undefined ||
      trigger.at - previous.at >= SELECTION_QUIET_MS
    );
  });
}

function outcomeSpacingHolds(delivered: readonly Trigger[]): boolean {
  return delivered.every((trigger, index) => {
    if (trigger.kind === 'selection') return true;
    const sameKind = delivered
      .slice(0, index)
      .findLast((entry) => entry.kind === trigger.kind);
    return (
      sameKind === undefined || trigger.at - sameKind.at >= OUTCOME_REPEAT_MS
    );
  });
}

test('over every ordering of up to four triggers, delivery never repeats faster than the policy allows', () => {
  for (let length = 1; length <= 4; length++) {
    for (const script of everyScript(length)) {
      const delivered = replay(script);
      expect(selectionSpacingHolds(delivered)).toBe(true);
      expect(outcomeSpacingHolds(delivered)).toBe(true);
      expect(delivered[0]).toBe(script[0]);
    }
  }
});
