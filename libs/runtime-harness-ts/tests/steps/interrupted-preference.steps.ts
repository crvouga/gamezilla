/** An unfinished preference and a stretch of trouble keep what was saved. */

import { When } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { runIntoTrouble } from '@libs/runtime-harness-ts/preference-recovery';

When('{actor} runs into trouble', async (w, actor: Actor) => {
  await w.s.apply(runIntoTrouble, actor);
});
