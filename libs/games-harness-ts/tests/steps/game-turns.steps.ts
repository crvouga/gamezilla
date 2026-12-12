import { expect } from 'bun:test';
import {
  boardBeforeMove,
  bothBoards,
  inMatchedGame,
  matchedGameOf,
  move,
} from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { makeGameSessionMove } from '@libs/game-session-harness-ts/game-session-moves';
import { gameSessionView } from '@libs/game-session-harness-ts/game-session-probe';
import { partition } from '@libs/harness-ts/actions';
import { Given, Then, When } from '@libs/harness-ts/define';
import { shownText } from '@libs/harness-ts/observations';

import { before, setupGameSession, turnGameOf, view } from './game-world';
import { knownNextMove } from './known-line';
import { nextVictoryMove, told } from './matched-game';
import {
  boardTakesNoMove,
  reviewsEarlierPosition,
} from './matched-game-review-world';

const SECOND_MS = 1000;

Given(
  "{actor} and {actor} have a game session after {actor}'s first move",
  async (w) => {
    await setupGameSession(w, {
      moves: turnGameOf(w).fixtures.firstSideVictory.slice(0, 1),
    });
  }
);
Given('{actor} and {actor} have a new game session', async (w) =>
  setupGameSession(w)
);
Given(
  '{actor} and {actor} have a new game session without a connection',
  async (w, a: string, b: string) => {
    await setupGameSession(w);
    await w.s.apply(partition, a);
    await w.s.apply(partition, b);
  }
);
Given('{actor} has a game session one move from her victory', async (w) => {
  const victory = turnGameOf(w).fixtures.firstSideVictory;
  await setupGameSession(w, { moves: victory.slice(0, -1) });
  w.memo.set('winning-move', victory.at(-1));
});

When('{actor} makes his/her/a move', async (w, actor: string) => {
  if (reviewsEarlierPosition(w, actor)) await boardTakesNoMove(w, actor);
  else if (inMatchedGame(w)) {
    const { revision } = await matchedGameOf(w, actor);
    await move(w, actor, nextVictoryMove(w, revision));
  } else {
    const ply = (await view(w, actor)).current?.moves.length ?? 0;
    const next = knownNextMove(w, ply);
    if (next === undefined)
      await w.s.apply(makeGameSessionMove, actor, turnGameOf(w).shared.id);
    else
      await w.s.apply(
        makeGameSessionMove,
        actor,
        turnGameOf(w).shared.id,
        next
      );
  }
});
When('{actor} makes the winning move', async (w, actor: string) => {
  const winning = String(w.memo.get('winning-move'));
  if (inMatchedGame(w)) await move(w, actor, winning);
  else
    await w.s.apply(
      makeGameSessionMove,
      actor,
      turnGameOf(w).shared.id,
      winning
    );
});

Then(
  "{actor} is told it is the other player's turn",
  async (w, actor: string) => {
    if (inMatchedGame(w)) await told(w, actor, 'CHESS_NOT_YOUR_TURN');
    else
      expect((await view(w, actor)).error).toContain(
        'only the participant to move'
      );
  }
);
Then('the board and turn are unchanged', async (w) => {
  if (inMatchedGame(w)) {
    const earlier = boardBeforeMove(w);
    if (earlier === null) throw new Error('No move was made');
    const now = await bothBoards(w);
    expect({ fen: now.fen, turn: now.turn, revision: now.revision }).toEqual({
      fen: earlier.fen,
      turn: earlier.turn,
      revision: earlier.revision,
    });
    return;
  }
  const now = await view(w);
  expect(now.current).toEqual(before(w).current);
  expect(now.displayFen).toBe(before(w).displayFen);
});
Then(
  "{actor} sees {actor}'s move within {int} seconds",
  async (w, watcher: string, _mover: string, seconds: number) => {
    await w.s.until((s) => gameSessionView(s, watcher), {
      maxMs: seconds * SECOND_MS,
      pred: (seen) => seen.current?.moves.length === 1,
    });
  }
);
Then(
  '{actor} is told the game needs a connection',
  async (w, actor: string) => {
    if (inMatchedGame(w)) await told(w, actor, 'OFFLINE');
    else {
      const game = await view(w, actor);
      if (!game.connected && game.mySide === null) {
        expect(game.gates['move']).toBe(false);
        expect(
          await w.s.read(shownText, actor, ['space-device-notice'])
        ).toContain('Play paused until you reconnect');
      } else expect(game.error).toBe('connection needed');
    }
  }
);
Then('{actor} wins the game session', async (w, actor: string) => {
  expect((await view(w)).current?.outcome).toStartWith(
    `${(await view(w, actor)).mySide} wins`
  );
});
Then('{actor} is told the game is finished', async (w, actor: string) => {
  expect((await view(w, actor)).error).toBe('finished');
});
