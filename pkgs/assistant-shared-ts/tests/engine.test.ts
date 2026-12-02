import { describe, expect, test } from 'bun:test';
import type { GameAdapter } from '@pkgs/assistant-shared-ts/adapter';
import type { AssistantCandidate } from '@pkgs/assistant-shared-ts/candidates';
import { defineCandidate } from '@pkgs/assistant-shared-ts/candidates';
import { createAssistant } from '@pkgs/assistant-shared-ts/engine';
import { INTENT } from '@pkgs/assistant-shared-ts/intents';
import type { AssistantRenderer } from '@pkgs/assistant-shared-ts/renderer';
import { defineSignal } from '@pkgs/assistant-shared-ts/signals';
import { createTestClock } from './test-clock';

const noopRenderer: AssistantRenderer = { render(): void {} };

type StepPayload = { readonly step: number };

type Assistant = ReturnType<typeof createAssistant<StepPayload>>;

function praiseCandidate(
  payloadRef: string,
  weight: number,
  cost: number
): AssistantCandidate {
  return defineCandidate({
    intent: INTENT.praise,
    weight,
    cost,
    cooldownMs: 0,
    payloadRef,
    tags: [],
  });
}

function fixedAdapter(
  candidates: readonly AssistantCandidate[]
): GameAdapter<StepPayload> {
  return {
    proposeCandidates() {
      return candidates;
    },
  };
}

function observeProgressSteps(
  assistant: Assistant,
  count: number,
  advanceClock: (step: number) => void
): string[] {
  const speakRefs: string[] = [];
  for (let i = 0; i < count; i += 1) {
    advanceClock(i);
    const r = assistant.observe(
      defineSignal({
        kind: 'test.step',
        tags: ['progress'],
        payload: { step: i },
      })
    );
    if (r.kind === 'speak') speakRefs.push(r.payloadRef);
  }
  return speakRefs;
}

function sameSeedYieldsSameSpeakRefs(): void {
  let now = 1_000_000;
  const clock = createTestClock(() => now);
  const adapter = fixedAdapter([
    praiseCandidate('x', 2, 5),
    praiseCandidate('y', 1, 5),
  ]);
  const run = (): string[] => {
    const assistant = createAssistant({
      adapter,
      clock,
      seed: 'fixture-seed-deterministic',
      renderer: noopRenderer,
    });
    return observeProgressSteps(assistant, 12, () => {
      now += 8000;
    });
  };
  expect(run()).toEqual(run());
}

function snapshotRestoreContinuesIdenticalPicks(): void {
  let now = 5_000_000;
  const clock = createTestClock(() => now);
  const adapter = fixedAdapter([
    praiseCandidate('p1', 1, 4),
    praiseCandidate('p2', 1, 4),
  ]);
  const mk = (): Assistant =>
    createAssistant({
      adapter,
      clock,
      seed: 'snap-restore',
      renderer: noopRenderer,
    });
  const first = mk();
  now += 10_000;
  const r0 = first.observe(
    defineSignal({ kind: 'a', tags: ['start'], payload: { step: 0 } })
  );
  now += 10_000;
  const r1a = first.observe(
    defineSignal({ kind: 'a', tags: ['progress'], payload: { step: 1 } })
  );
  const snap = first.snapshot();
  const second = createAssistant({
    adapter,
    clock,
    seed: 'snap-restore',
    renderer: noopRenderer,
    restoreFrom: snap,
  });
  now += 10_000;
  const r1b = second.observe(
    defineSignal({ kind: 'a', tags: ['progress'], payload: { step: 1 } })
  );
  expect(
    r0.kind === 'speak' && r1a.kind === 'speak' && r1b.kind === 'speak'
  ).toBe(true);
  if (r1a.kind === 'speak' && r1b.kind === 'speak') {
    expect(r1b.payloadRef).toBe(r1a.payloadRef);
  }
}

describe('createAssistant', () => {
  test(
    'same seed + same signals → identical speak refs',
    sameSeedYieldsSameSpeakRefs
  );
  test(
    'snapshot restore continues identical picks',
    snapshotRestoreContinuesIdenticalPicks
  );
});
