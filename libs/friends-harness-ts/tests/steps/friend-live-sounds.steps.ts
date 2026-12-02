import { expect } from 'bun:test';
import { Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import {
  cuesHeardSinceBoundary,
  soundsPlayedSinceBoundary,
} from '@libs/harness-ts/sounds-preference';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

type FriendCue = 'friend-online' | 'friend-offline';

const SECOND_MS = 1_000;
const HEARD_WITHIN_MS = 15 * SECOND_MS;
const SILENCE_CONFIRMED_AFTER_MS = 10 * SECOND_MS;

async function hearsWithin(
  w: HarnessWorld,
  actor: Actor,
  cue: FriendCue
): Promise<void> {
  await w.s.until(
    async (harness) =>
      (await cuesHeardSinceBoundary(harness, actor)).includes(cue),
    { pred: (heard) => heard, maxMs: HEARD_WITHIN_MS }
  );
}

Then('{actor} hears {actor} go live', async (w, actor: Actor) => {
  await hearsWithin(w, actor, 'friend-online');
});

Then('{actor} hears {actor} stop being live', async (w, actor: Actor) => {
  await hearsWithin(w, actor, 'friend-offline');
});

Then('{actor} does not hear {actor} go live', async (w, actor: Actor) => {
  await w.s.advanceTime(SILENCE_CONFIRMED_AFTER_MS);
  expect(await w.s.read(cuesHeardSinceBoundary, actor)).not.toContain(
    'friend-online'
  );
});

Then("{actor}'s app stays silent", async (w, actor: Actor) => {
  await w.s.advanceTime(SILENCE_CONFIRMED_AFTER_MS);
  expect(await w.s.read(soundsPlayedSinceBoundary, actor)).toEqual([]);
});
