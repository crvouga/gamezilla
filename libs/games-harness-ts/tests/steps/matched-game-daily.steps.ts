import { givenGameSpace } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { Given } from '@libs/harness-ts/define';

Given('{actor} is hosting another space', async (w, actor: string) => {
  await w.s.apply(givenGameSpace, actor);
});
