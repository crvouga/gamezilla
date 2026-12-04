import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { MultiplayerGame } from './game-state';
import { isFinished } from './game-state';
import { matchChoiceOf } from './match-choice';
import { rateMultiplayerRound } from './multiplayer-rating';
import { multiplayerOwner, multiplayerSides } from './multiplayer-roster';
import { MultiplayerRatingRepository } from './rating-repository';

type Score = 0 | 0.5 | 1;

function scoreOf(
  outcome: MultiplayerGame['outcome'],
  side: GameSide,
  opponent: GameSide
): Score {
  if (outcome === 'draw') return 0.5;
  if (outcome === side) return 1;
  return outcome === opponent ? 0 : 0.5;
}

export async function rateFinishedGame(
  tx: SqlTx,
  game: MultiplayerGame,
  nowMs: number
): Promise<MultiplayerGame> {
  const control = matchChoiceOf(game.time_control);
  if (control === null || !isFinished(game.outcome)) return game;
  const ratings = new MultiplayerRatingRepository(tx);
  const sides = multiplayerSides(game);
  const prior = await Promise.all(
    sides.map((side) =>
      ratings.read(multiplayerOwner(game, side), control.ratingPool)
    )
  );
  const deltas: Partial<MultiplayerGame> = {};
  for (const [index, side] of sides.entries()) {
    const player = present(prior[index], 'prior[index]');
    const results = sides.flatMap((opponent, other) => {
      if (other === index) return [];
      return [
        {
          opponent: present(prior[other], 'prior[other]'),
          score: scoreOf(game.outcome, side, opponent),
        },
      ];
    });
    const next = rateMultiplayerRound(player, results);
    await ratings.write(
      multiplayerOwner(game, side),
      control.ratingPool,
      next,
      nowMs
    );
    Object.assign(deltas, {
      [`${side}_rating_diff`]: next.rating - player.rating,
    });
  }
  return { ...game, ...deltas };
}
