import { expect } from 'bun:test';
import { Given, Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import {
  configureSounds,
  soundsPlayedSinceBoundary,
} from '@libs/harness-ts/sounds-preference';
import { pressAboutAfterSettingsSettles } from '@libs/runtime-harness-ts/app-settings';

const SETTLE_MS = 1000;

Given('{actor} has turned sounds on', async (w, actor: Actor) => {
  await w.s.apply(configureSounds, actor, true);
});

When('{actor} presses About after Settings opens', async (w, actor: Actor) => {
  await w.s.apply(pressAboutAfterSettingsSettles, actor);
});

Then("{actor}'s app plays its sounds", async (w, actor: Actor) => {
  await w.s.until((harness) => soundsPlayedSinceBoundary(harness, actor), {
    pred: (played) => played.length > 0,
  });
});

Then("{actor}'s app stays silent", async (w, actor: Actor) => {
  await w.s.advanceTime(SETTLE_MS);
  expect(await w.s.read(soundsPlayedSinceBoundary, actor)).toEqual([]);
});
