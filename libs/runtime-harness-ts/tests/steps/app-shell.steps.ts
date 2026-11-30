import { spawnActor } from '@libs/harness-ts/actions';
import { Then, When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { focusActor } from '@libs/harness-ts/shell-actions';
import { onScreen, tabsVisible } from '@libs/harness-ts/ui-reads';
import { openSettingsAs } from '../keyboard-actions';

const SETTINGS = 'more';
const SPACES = 'spaces';
const PROFILE = 'profile';

When('{actor} opens the app', async (w, actor: Actor) => {
  await w.s.apply(spawnActor, actor);
});

Then('{actor} sees the tabs', async (w, actor: Actor) => {
  await w.s.until((harness) => tabsVisible(harness, actor));
});

When('{actor} opens Settings', async (w, actor: Actor) => {
  await w.s.apply(openSettingsAs, actor);
});

Then('{actor} is (still )on Settings', async (w, actor: Actor) => {
  await w.s.apply(focusActor, actor);
  await w.s.until((harness) => onScreen(harness, actor, SETTINGS));
});

Then('{actor} is (still )on Spaces', async (w, actor: Actor) => {
  await w.s.apply(focusActor, actor);
  await w.s.until((harness) => onScreen(harness, actor, SPACES));
});

Then('{actor} is (still )on Profile', async (w, actor: Actor) => {
  await w.s.apply(focusActor, actor);
  await w.s.until((harness) => onScreen(harness, actor, PROFILE));
});
