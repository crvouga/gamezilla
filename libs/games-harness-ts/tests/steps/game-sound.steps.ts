import { expect } from 'bun:test';
import { readGameSoundsHeard } from '@libs/game-session-harness-ts/game-cues-heard';
import { Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { readSoundsOn } from '@libs/harness-ts/sounds-preference';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { turnGameOf } from './game-world';

const SETTLE_MS = 5_000;
const SILENCE_MS = 1_000;

function heardNow(w: HarnessWorld, actor: Actor) {
  const game = turnGameOf(w);
  return (s: Parameters<typeof readGameSoundsHeard>[0]) =>
    readGameSoundsHeard(s, actor, game);
}

function endsWith(
  heard: readonly string[],
  expected: readonly string[]
): boolean {
  return (
    heard.length >= expected.length &&
    heard
      .slice(heard.length - expected.length)
      .toSorted()
      .join() === expected.toSorted().join()
  );
}

function cuesOfMove(w: HarnessWorld, index: number): readonly string[] {
  const examples = turnGameOf(w).cueExamples;
  const named = examples?.[index];
  if (named === undefined)
    throw new Error(
      `${turnGameOf(w).label} names the cues of its known victory (cueExamples)`
    );
  return named;
}

async function hearsEnding(w: HarnessWorld, actor: Actor, cue: string) {
  await w.s.until(heardNow(w, actor), {
    maxMs: SETTLE_MS,
    pred: (heard) => heard.includes(cue),
  });
  expect(await w.s.read(heardNow(w, actor))).toContain(cue);
}

Then(
  '{actor} hears the sounds the game gives his/her first move',
  async (w, actor: Actor) => {
    const expected = cuesOfMove(w, 0);
    await w.s.until(heardNow(w, actor), {
      maxMs: SETTLE_MS,
      pred: (heard) => endsWith(heard, expected),
    });
    expect(endsWith(await w.s.read(heardNow(w, actor)), expected)).toBe(true);
  }
);

Then(
  "{actor} hears the sounds the game gives {actor}'s first move",
  async (w, listener: Actor, _mover: Actor) => {
    const expected = [...cuesOfMove(w, 1), 'your-turn'];
    await w.s.until(heardNow(w, listener), {
      maxMs: SETTLE_MS,
      pred: (heard) => endsWith(heard, expected),
    });
    expect(endsWith(await w.s.read(heardNow(w, listener)), expected)).toBe(
      true
    );
  }
);

Then(
  "{actor} cannot hear the game while the app's sounds are off",
  async (w, actor: Actor) => {
    expect(await w.s.read(readSoundsOn, actor)).toBe(false);
    await w.s.advanceTime(SILENCE_MS);
    expect(await w.s.read(heardNow(w, actor))).toEqual([]);
  }
);

Then('{actor} hears the sound of an opponent found', (w, actor: Actor) =>
  hearsEnding(w, actor, 'match-found')
);
Then('{actor} hears the sound of a victory', (w, actor: Actor) =>
  hearsEnding(w, actor, 'win')
);
Then('{actor} hears the sound of a game lost', (w, actor: Actor) =>
  hearsEnding(w, actor, 'lose')
);
Then('{actor} hears the sound of a resignation', (w, actor: Actor) =>
  hearsEnding(w, actor, 'resign')
);
Then('{actor} hears the sound of a draw', (w, actor: Actor) =>
  hearsEnding(w, actor, 'draw')
);
