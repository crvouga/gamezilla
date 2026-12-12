import { expect } from 'bun:test';
import { reviewGameSessionMove } from '@libs/game-session-harness-ts/game-history-actions';
import {
  firstLegalMove,
  makeGameSessionMove,
} from '@libs/game-session-harness-ts/game-session-moves';
import { gameSessionView } from '@libs/game-session-harness-ts/game-session-probe';
import { gameSessionShownUnrated } from '@libs/game-session-harness-ts/game-session-reads';
import { restoreNetwork } from '@libs/harness-ts/actions';
import { Given, Then, When } from '@libs/harness-ts/define';
import { cutConnection } from '@libs/harness-ts/platform';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import {
  choose,
  clockChoice,
  current,
  inSpace,
} from './game-session-set-up-world';
import { gameOf, hostOf, setupGameSession, turnGameOf } from './game-world';
import { isMoveList } from './memo-guards';

const SECOND_MS = 1000;
const OFFLINE_MOVES = 'game-session-offline-moves';

Given(
  '{actor} has a game session under way against a bot played at {word}',
  async (w, actor: string, clock: string) =>
    setupGameSession(w, {
      first: actor,
      second: 'bot',
      clock: clockChoice(clock),
    })
);
Given('{actor} has made her move while offline', async (w, actor: string) => {
  await cutConnection(w, actor);
  await w.s.apply(makeGameSessionMove, actor, gameOf(w).shared.id);
  const seen = await w.s.until((s) => gameSessionView(s, actor), {
    pred: (view) => view.current?.moves.length === 2 || view.waiting,
    maxMs: 5 * SECOND_MS,
  });
  w.memo.set(OFFLINE_MOVES, seen.waiting ? [] : seen.current?.moves);
});
Given(
  '{actor} has resigned a game session against a bot while offline',
  async (w, actor: string) => {
    await setupGameSession(w, { first: actor, second: 'bot' });
    await cutConnection(w, actor);
    await choose(w, actor, { operation: 'resign' });
    expect((await current(w)).status).toBe('completed');
  }
);
Given(
  '{actor} is watching the game session while offline',
  async (w, actor: string) => {
    await inSpace(w, actor);
    await cutConnection(w, actor);
  }
);

Then('the game session is finished by resignation', async (w) => {
  const game = await current(w);
  expect(game.status).toBe('completed');
  expect(game.outcome).toMatch(/^(white|black) wins by resignation$/);
});
Then('the game session is unrated', async (w) => {
  await current(w);
  expect(await w.s.read(gameSessionShownUnrated, hostOf(w))).toBe(true);
});
async function expectSavedMoves(w: HarnessWorld): Promise<void> {
  const remembered: unknown = w.memo.get(OFFLINE_MOVES);
  if (!isMoveList(remembered))
    throw new Error('The moves kept while offline were not remembered');
  const kept = remembered;
  const rules = turnGameOf(w).shared.turnGame.rules;
  if (kept.length === 0) {
    const seen = await w.s.until((s) => gameSessionView(s, hostOf(w)), {
      pred: (view) => view.current?.moves.length === 2,
      maxMs: 5 * SECOND_MS,
    });
    expect(
      rules.play(rules.initial(), seen.current?.moves[0]?.uci ?? '', '', [])
    ).not.toBeNull();
    return;
  }
  const game = await current(w);
  expect(game.moves).toHaveLength(2);
  expect(game.moves[0]?.uci).toBe(
    firstLegalMove(turnGameOf(w), rules.initial())
  );
  expect(game.moves).toEqual(kept);
}

Then("the game session keeps her move and the bot's reply", async (w) => {
  await expectSavedMoves(w);
});

When(
  '{actor} reviews the starting position of the saved bot game',
  async (w, actor: string) => {
    await expectSavedMoves(w);
    await w.s.apply(reviewGameSessionMove, actor, 0);
  }
);

Then(
  "the game session keeps her move and the bot's reply through both reconnects",
  async (w) => {
    await w.s.apply(restoreNetwork);
    await expectSavedMoves(w);
    await cutConnection(w, hostOf(w));
    await w.s.apply(restoreNetwork);
    await expectSavedMoves(w);
  }
);
