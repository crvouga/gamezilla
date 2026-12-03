import { Given, Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { openSettings } from '@libs/harness-ts/shell-actions';
import {
  setVolumeInSettings,
  volumeOfferedInSettings,
  volumeShownInSettings,
} from '@libs/runtime-harness-ts/app-settings';

Given(
  '{actor} has set the volume to {int} percent in Settings',
  async (w, actor: Actor, percent: number) => {
    await w.s.apply(setVolumeInSettings, actor, percent);
  }
);

Then('{actor} is offered a volume in Settings', async (w, actor: Actor) => {
  await w.s.until((harness) => volumeOfferedInSettings(harness, actor), {
    pred: (offered) => offered === true,
  });
});

Then('{actor} is not offered a volume in Settings', async (w, actor: Actor) => {
  await w.s.until((harness) => volumeOfferedInSettings(harness, actor), {
    pred: (offered) => offered === false,
  });
});

Then(
  "{actor}'s volume is {int} percent",
  async (w, actor: Actor, percent: number) => {
    await w.s.apply(openSettings, actor);
    await w.s.until((harness) => volumeShownInSettings(harness, actor), {
      pred: (shown) => shown === `${String(percent)} percent`,
    });
  }
);
