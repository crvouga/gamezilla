import { expect } from 'bun:test';
import { ownerOf } from '@libs/game-matchmaking-harness-ts/matched-game-world';
import {
  shownEmptyMatchLeaderboard,
  shownLeaderboardChoice,
  shownMatchStanding,
} from '@libs/game-matchmaking-harness-ts/profile-match-leaderboard';
import { Then } from '@libs/harness-ts/define';

Then(
  '{actor} sees {actor} in place {int} with {int} win(s) on the matched game leaderboard',
  async (
    w,
    ...[viewer, player, rank, wins]: [string, string, number, number]
  ) => {
    const person = await ownerOf(w, player);
    const shown = await w.s.until(
      (s) => shownMatchStanding(s, viewer, person),
      {
        pred: (text) => text !== null,
      }
    );
    expect(shown).toStartWith(`#${rank}`);
    expect(shown).toEndWith(`${wins} ${wins === 1 ? 'win' : 'wins'}`);
  }
);

Then(
  '{actor} sees no places on the matched game leaderboard',
  async (w, viewer: string) => {
    const empty = await w.s.until(
      (s) => shownEmptyMatchLeaderboard(s, viewer),
      {
        pred: (text) => text !== null,
      }
    );
    expect(empty).toContain('Finish a matched game');
  }
);

Then(
  '{actor} sees no choice of game on the matched game leaderboard',
  async (w, viewer: string) => {
    expect(await w.s.read(shownLeaderboardChoice, viewer)).toBeNull();
  }
);
