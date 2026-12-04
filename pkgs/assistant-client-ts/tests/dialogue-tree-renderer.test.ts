import { describe, expect, it } from 'bun:test';
import type { AssistantSpeakingUpdate } from '@pkgs/assistant-client-ts/assistant-speaking-bridge';
import { subscribeAssistantSpeaking } from '@pkgs/assistant-client-ts/assistant-speaking-bridge';
import { createAssistantDialogueTreeRenderer } from '@pkgs/assistant-client-ts/create-dialogue-tree-renderer';
import type { AssistantClock } from '@pkgs/assistant-shared-ts/clock';
import { defineDialogueTree } from '@pkgs/assistant-shared-ts/define-dialogue-tree';
import type { Assistant } from '@pkgs/assistant-shared-ts/engine';
import { INTENT } from '@pkgs/assistant-shared-ts/intents';

const MAX_FIRED_TIMERS = 10_000;

type FakeTask = { readonly at: number; readonly fn: () => void };

function createFakeClock(): AssistantClock & {
  readonly advance: (ms: number) => void;
} {
  let now = 0;
  const tasks: FakeTask[] = [];

  function takeEarliestDue(target: number): FakeTask | undefined {
    const earliest = tasks.reduce<FakeTask | undefined>(
      (min, task) => (min === undefined || task.at < min.at ? task : min),
      undefined
    );
    if (earliest === undefined || earliest.at > target) return undefined;
    tasks.splice(tasks.indexOf(earliest), 1);
    return earliest;
  }

  return {
    now: () => now,
    setTimeout(fn, ms) {
      const task: FakeTask = { at: now + ms, fn };
      tasks.push(task);
      return {
        cancel() {
          const i = tasks.indexOf(task);
          if (i >= 0) tasks.splice(i, 1);
        },
      };
    },
    advance(ms: number) {
      const target = now + ms;
      for (let fired = 0; fired < MAX_FIRED_TIMERS; fired++) {
        const next = takeEarliestDue(target);
        if (next === undefined) {
          now = target;
          return;
        }
        now = next.at;
        next.fn();
      }
      throw new Error(`advance fired more than ${MAX_FIRED_TIMERS} timers`);
    },
  };
}

function createFakeAssistant(): Assistant<unknown> {
  const unused = (): never => {
    throw new Error('the dialogue renderer does not use the assistant engine');
  };
  return { observe: unused, clear: unused, snapshot: unused };
}

function emitsSingleLineForSingleNodeLookup(): void {
  const assistant = createFakeAssistant();
  const updates: AssistantSpeakingUpdate[] = [];
  subscribeAssistantSpeaking(assistant, (u) => {
    updates.push(u);
  });
  const tree = defineDialogueTree({
    start: {
      fork: ['Find the fork.'],
    },
  });
  const renderer = createAssistantDialogueTreeRenderer({
    getAssistant: () => assistant,
    tree,
    clock: createFakeClock(),
    contextFromAction: () => ({}),
  });
  renderer.render({
    kind: 'speak',
    intent: INTENT.nudge,
    payloadRef: 'ref',
    dialogueKey: { bucket: 'start', theme: 'fork' },
    tags: [],
    ttlMs: 1,
  });
  expect(updates).toEqual([
    { message: 'Find the fork.', bubbleResolving: false },
  ]);
}

function playsSequenceStepsWithHoldDelays(): void {
  const assistant = createFakeAssistant();
  const messages: (string | null)[] = [];
  subscribeAssistantSpeaking(assistant, (u) => {
    messages.push(u.message);
  });
  const clock = createFakeClock();
  const tree = defineDialogueTree({
    wrong: {
      fork: {
        kind: 'sequence',
        steps: [
          { text: 'Not quite.', holdMs: 1000 },
          { text: 'Look again.', holdMs: 500 },
        ],
      },
    },
  });
  const renderer = createAssistantDialogueTreeRenderer({
    getAssistant: () => assistant,
    tree,
    clock,
    contextFromAction: () => ({}),
  });
  renderer.render({
    kind: 'speak',
    intent: INTENT.encourage,
    payloadRef: 'ref',
    dialogueKey: { bucket: 'wrong', theme: 'fork' },
    tags: [],
    ttlMs: 1,
  });
  expect(messages).toEqual(['Not quite.']);
  clock.advance(1000);
  expect(messages).toEqual(['Not quite.', 'Look again.']);
}

function cancelsPendingSequenceWhenNewSpeakArrives(): void {
  const assistant = createFakeAssistant();
  const messages: (string | null)[] = [];
  subscribeAssistantSpeaking(assistant, (u) => {
    messages.push(u.message);
  });
  const clock = createFakeClock();
  const tree = defineDialogueTree({
    wrong: {
      fork: {
        kind: 'sequence',
        steps: [
          { text: 'A', holdMs: 1000 },
          { text: 'B', holdMs: 1000 },
        ],
      },
    },
    start: {
      pin: ['Pin it.'],
    },
  });
  const renderer = createAssistantDialogueTreeRenderer({
    getAssistant: () => assistant,
    tree,
    clock,
    contextFromAction: () => ({}),
  });
  renderer.render({
    kind: 'speak',
    intent: INTENT.encourage,
    payloadRef: 'ref',
    dialogueKey: { bucket: 'wrong', theme: 'fork' },
    tags: [],
    ttlMs: 1,
  });
  renderer.render({
    kind: 'speak',
    intent: INTENT.nudge,
    payloadRef: 'ref2',
    dialogueKey: { bucket: 'start', theme: 'pin' },
    tags: [],
    ttlMs: 1,
  });
  clock.advance(2000);
  expect(messages).toEqual(['A', 'Pin it.']);
}

function silenceClearsTheBubble(): void {
  const assistant = createFakeAssistant();
  let last: string | null | undefined = 'x';
  subscribeAssistantSpeaking(assistant, (u) => {
    last = u.message;
  });
  const renderer = createAssistantDialogueTreeRenderer({
    getAssistant: () => assistant,
    tree: defineDialogueTree({}),
    clock: createFakeClock(),
    contextFromAction: () => ({}),
  });
  renderer.render({ kind: 'silence', reason: 'budget', ttlMs: 1 });
  expect(last).toBeNull();
}

describe('createAssistantDialogueTreeRenderer', () => {
  it(
    'emits a single line for single-node lookup',
    emitsSingleLineForSingleNodeLookup
  );
  it('plays sequence steps with hold delays', playsSequenceStepsWithHoldDelays);
  it(
    'cancels pending sequence when a new speak arrives',
    cancelsPendingSequenceWhenNewSpeakArrives
  );
  it('silence clears the bubble', silenceClearsTheBubble);
});
