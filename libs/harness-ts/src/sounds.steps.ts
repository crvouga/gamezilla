import { Given } from './define';
import type { Actor } from './parameter-types';
import { configureSounds } from './sounds-preference';

Given('{actor} has turned sounds on', (w, actor: Actor) =>
  w.s.apply(configureSounds, actor, true)
);
Given('{actor} has turned sounds off', (w, actor: Actor) =>
  w.s.apply(configureSounds, actor, false)
);
