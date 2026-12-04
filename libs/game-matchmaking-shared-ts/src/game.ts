import { MutationError } from '@pkgs/sync-engine-shared-ts/mutations-types';
import {
  type GameRules,
  type GameSetups,
  type GameSide,
  type GameWinner,
  gameSides,
  type PlayedPosition,
  plainWinner,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { MultiplayerGame } from './game-state';
import {
  awaitingSetups,
  endMultiplayerGame,
  requireUnfinished,
} from './game-state';
import {
  settleMultiplayerClock,
  spendMultiplayerClock,
} from './multiplayer-clock';
import {
  multiplayerHandsRules,
  resolveMultiplayerHand,
} from './multiplayer-hands';
import { multiplayerOwner, multiplayerSideOf } from './multiplayer-roster';

function recordedAction(
  game: MultiplayerGame,
  proposal: string,
  held: { readonly setups: GameSetups | null; readonly hidden: string | null },
  rules: TurnGames
): { readonly action: string; readonly hidden: string | null } {
  const hands = multiplayerHandsRules(game, rules);
  if (hands !== undefined)
    return resolveMultiplayerHand(game, proposal, {
      hidden: held.hidden,
      hands,
    });
  const setups = held.setups;
  const setup = rules.forPosition(game.fen).setup;
  if (setup === undefined) return { action: proposal, hidden: null };
  if (awaitingSetups(game) || setups === null)
    throw new MutationError(
      'CHESS_SETUP_UNFINISHED',
      'Both setups must be chosen before the first move.'
    );
  const action = setup.resolve(game.fen, proposal, setups);
  if (action === null)
    throw new MutationError(
      'CHESS_ILLEGAL_MOVE',
      'That multiplayer move is illegal.'
    );
  return { action, hidden: null };
}

function matchedOutcome(
  winner: GameWinner | null,
  sides: readonly GameSide[]
): MultiplayerGame['outcome'] {
  if (winner === null) return 'ongoing';
  const plain = plainWinner(winner, sides);
  if (typeof plain !== 'string')
    throw new Error('matched games record one winner or a draw');
  return plain;
}

export type MultiplayerMove = {
  readonly game: MultiplayerGame;
  readonly hidden: string | null;
};

type MoveInput = {
  readonly actorId: string;
  readonly revision: number;
  readonly uci: string;
  readonly nowMs: number;
  readonly setups?: GameSetups | null;
  readonly hidden?: string | null;
};

function requireMoveTurn(
  game: MultiplayerGame,
  input: Pick<MoveInput, 'actorId' | 'revision'>
): void {
  if (input.revision !== game.revision)
    throw new MutationError(
      'CHESS_BOARD_CHANGED',
      'Your multiplayer board has changed.'
    );
  if (game.turn !== input.actorId)
    throw new MutationError(
      'CHESS_NOT_YOUR_TURN',
      'It is not your multiplayer turn.'
    );
  if (multiplayerSideOf(game, input.actorId) === null)
    throw new MutationError(
      'CHESS_MATCHED_ONLY',
      'Only matched people can play.'
    );
}

function requireTurns(game: MultiplayerGame, rules: TurnGames): GameRules {
  const turns = rules.turnsForPosition(game.fen);
  if (turns === undefined)
    throw new MutationError(
      'GAME_CONTINUOUS_CONTROLS',
      'Use the game controls to play this game.'
    );
  return turns;
}

function movedGame(
  game: MultiplayerGame,
  input: Pick<MoveInput, 'actorId' | 'nowMs'>,
  played: PlayedPosition,
  rules: TurnGames
): MultiplayerGame {
  const offerWasMine = game.draw_offer_by === input.actorId;
  const moved: MultiplayerGame = {
    ...spendMultiplayerClock(game, input.nowMs),
    outcome: matchedOutcome(
      played.winner,
      gameSides(rules.forPosition(game.fen))
    ),
    reason: played.reason,
    fen: played.position,
    pgn: played.history,
    revision: game.revision + 1,
    draw_offer_by: offerWasMine ? input.actorId : '',
    draw_votes: offerWasMine ? (game.draw_votes ?? null) : null,
    turn: multiplayerOwner(game, played.turn),
  };
  return moved.outcome === 'ongoing'
    ? moved
    : endMultiplayerGame(moved, moved.outcome, moved.reason ?? '');
}

export function playMultiplayerMove(
  stored: MultiplayerGame,
  input: MoveInput,
  rules: TurnGames
): MultiplayerMove {
  const game = settleMultiplayerClock(stored, input.nowMs, rules);
  requireUnfinished(game);
  requireMoveTurn(game, input);
  const recorded = recordedAction(
    game,
    input.uci,
    { setups: input.setups ?? null, hidden: input.hidden ?? null },
    rules
  );
  const played = requireTurns(game, rules).play(
    game.fen,
    recorded.action,
    game.pgn,
    []
  );
  if (played === null)
    throw new MutationError(
      'CHESS_ILLEGAL_MOVE',
      'That multiplayer move is illegal.'
    );
  return {
    game: movedGame(game, input, played, rules),
    hidden: recorded.hidden,
  };
}
