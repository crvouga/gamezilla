import { scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { setPlaySetup } from './live-synthetic-users';
import { movesSeenBy } from './moves-seen';
import { syntheticBoardOf } from './synthetic-user-reads';

const SECOND_MS = 1000;

export const givenPreviousThinkingTime = scenarioAction({
  name: 'givenPreviousThinkingTime',
  act: (s, name: string, seconds: number) => {
    setPlaySetup(s, name, {
      persona: {
        thinkingTime: {
          minMs: (seconds - 1) * SECOND_MS,
          maxMs: (seconds + 1) * SECOND_MS + SECOND_MS - 1,
        },
      },
      memory: { previousThinkingMs: seconds * SECOND_MS + 100 },
      random: () => 0.5,
    });
  },
});

export function firstMoveSeen(s: ProductHarness, person: string) {
  return movesSeenBy(s, person)[0] ?? null;
}

export async function syntheticUserToMove(s: ProductHarness, name: string) {
  return (await syntheticBoardOf(s, name)).canMove;
}
