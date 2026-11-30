import { expect } from 'bun:test';
import { inMatchedGame } from '@libs/game-matchmaking-harness-ts/matched-game-world';
import { joinMultiplayerSpace } from '@libs/game-matchmaking-harness-ts/multiplayer-board';
import { openFindingAnOpponent } from '@libs/game-matchmaking-harness-ts/opponent-seeking';
import { readGameSessionProbe } from '@libs/game-session-harness-ts/game-session-probe';
import type { GameSessionSide } from '@libs/game-session-shared-ts/game-session-state';
import { sharedSpecificationNeeds } from '@libs/games-harness-ts/game-conformance';
import { Given, Then } from '@libs/harness-ts/define';
import { focusActor } from '@libs/harness-ts/shell-actions';
import {
  chosen,
  current,
  identityOf,
  inSpace,
  readySidesOf,
  seatOf,
  settingUp,
  settingUpAgainstBots,
  toldOf,
} from './game-session-set-up-world';
import {
  gameOf,
  hostOf,
  joinHostsSpace,
  rememberGameSession,
  setupGameSession,
  view,
} from './game-world';

Given('{actor} is setting up a game session', async (w, host: string) =>
  setupGameSession(w, settingUp(host))
);
Given(
  '{actor} is setting up a game session against a bot',
  async (w, host: string) => setupGameSession(w, settingUpAgainstBots(host))
);
Given(
  '{actor} is setting up a game session with {actor} on the second side',
  async (w, host: string, second: string) =>
    setupGameSession(w, settingUp(host, second))
);
Given('{actor} has a cancelled game session', async (w, host: string) => {
  await setupGameSession(w, settingUp(host));
  await chosen(w, host, { operation: 'cancel' });
  await rememberGameSession(w);
});
// In a matched game, the person watches it from its host's space.
Given(
  "{actor} is in {actor}'s space",
  async (w, person: string, host: string) => {
    if (!inMatchedGame(w)) return inSpace(w, person);
    await w.s.apply(openFindingAnOpponent, host, gameOf(w).shared.id);
    await w.s.apply(joinMultiplayerSpace, person, host);
  }
);
// In a feature without game sessions, the people simply join the host's
// space from its link (the host starting one if they have none).
Given(
  "{actor} and {actor} are in {actor}'s space",
  async (w, first: string, second: string, host: string) => {
    if (!sharedSpecificationNeeds(w.ctx.featureUri).includes('vs-human')) {
      for (const person of [first, second])
        await joinHostsSpace(w, host, person);
      return;
    }
    await inSpace(w, first);
    await inSpace(w, second);
  }
);
Given("{actor} is outside {actor}'s space", async (w, person: string) => {
  await w.s.apply(focusActor, person);
  expect(await w.s.read(readGameSessionProbe, person)).toBeNull();
});

Given(
  '{actor} has opened the {gameSide}',
  async (w, host: string, side: GameSessionSide) =>
    chosen(w, host, { operation: 'open', side })
);
Given(
  '{actor} has closed the {gameSide}',
  async (w, host: string, side: GameSessionSide) =>
    chosen(w, host, { operation: 'close', side })
);
Given('{actor} has swapped the sides', async (w, host: string) =>
  chosen(w, host, { operation: 'swap' })
);
Given(
  '{actor} has invited {actor} to the {gameSide}',
  async (w, host: string, person: string, side: GameSessionSide) => {
    await inSpace(w, person);
    await chosen(w, host, {
      operation: 'invite',
      side,
      person: await identityOf(w, person),
    });
  }
);
Given(
  "{actor} has revoked {actor}'s invitation to the {gameSide}",
  async (w, host: string, person: string, side: GameSessionSide) => {
    await inSpace(w, person);
    await chosen(w, host, {
      operation: 'invite',
      side,
      person: await identityOf(w, person),
    });
    await chosen(w, host, { operation: 'revoke', side });
  }
);
Given(
  '{actor} has released the {gameSide}',
  async (w, person: string, side: GameSessionSide) => {
    await inSpace(w, person);
    await chosen(w, person, { operation: 'claim', side });
    await chosen(w, person, { operation: 'release', side });
  }
);
Given('{actor} is ready for the game session', async (w, actor: string) =>
  chosen(w, actor, { operation: 'ready' })
);
Given(
  '{actor} and {actor} are ready for the game session',
  async (w, first: string, second: string) => {
    await chosen(w, first, { operation: 'ready' });
    await chosen(w, second, { operation: 'ready' });
  }
);
Given(
  '{actor} is no longer ready for the game session',
  async (w, actor: string) => chosen(w, actor, { operation: 'unready' })
);

Then('the {gameSide} is a bot', async (w, side: GameSessionSide) => {
  expect((await current(w))[side].kind).toBe('bot');
});
Then('the {gameSide} is open', async (w, side: GameSessionSide) => {
  await current(w);
  // regression: game-session-open-seat-read-before-delivery
  const seat = await w.s.until(
    async () => (await view(w, hostOf(w))).current?.[side],
    { pred: (seen) => seen?.kind === 'open' && seen.person === '' }
  );
  expect(seat).toEqual({ kind: 'open', person: '' });
});
Then('the {gameSide} is closed', async (w, side: GameSessionSide) => {
  expect((await current(w))[side].kind).toBe('closed');
});
Then(
  'the {gameSide} is {actor}',
  async (w, side: GameSessionSide, person: string) => {
    expect((await current(w))[side]).toEqual(await seatOf(w, person));
  }
);
Then(
  'the {gameSide} is reserved for {actor}',
  async (w, side: GameSessionSide, person: string) => {
    expect((await current(w))[side]).toEqual({
      kind: 'invitation',
      person: await identityOf(w, person),
    });
  }
);
Then(
  'the first side is {actor} and the second side is {actor}',
  async (w, first: string, second: string) => {
    const game = await current(w);
    expect(game.white).toEqual(await seatOf(w, first));
    expect(game.black).toEqual(await seatOf(w, second));
  }
);
Then(
  'the first side is {actor} and the second side is open',
  async (w, first: string) => {
    const game = await current(w);
    expect(game.white).toEqual(await seatOf(w, first));
    expect(game.black).toEqual({ kind: 'open', person: '' });
  }
);
Then('neither person is ready for the game session', async (w) => {
  expect((await current(w)).ready).toEqual([]);
});
Then('{actor} is not ready for the game session', async (w, actor: string) => {
  expect(await readySidesOf(w, actor)).toEqual([]);
});

Then(
  '{actor} is told the game session has already started',
  async (w, actor: string) => toldOf(w, actor, 'already started')
);
Then(
  '{actor} is told the game session was cancelled',
  async (w, actor: string) => toldOf(w, actor, 'cancelled')
);
Then(
  '{actor} is told a person cannot take both sides',
  async (w, actor: string) => toldOf(w, actor, 'one side per person')
);
Then('{actor} is told that side is not open', async (w, actor: string) =>
  toldOf(w, actor, 'not an open place')
);
Then(
  '{actor} is told only that participant may release the side',
  async (w, actor: string) => toldOf(w, actor, 'not your side')
);
