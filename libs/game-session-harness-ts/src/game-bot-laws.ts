import { DEFAULT_BOT_DIFFICULTY } from '@libs/game-session-shared-ts/game-session-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  type AssertPropertyParams,
  assertProperty,
} from '@pkgs/property-shared-ts/assert-property';
import type {
  BotDifficulty,
  GameBots,
  GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import fc from 'fast-check';
import { type GameLaw, law, must, mustBe } from './game-law-framework';
import { committingAt, offered, seatsProposal } from './game-rules-hands';
import { draw, type PlayedMove } from './game-rules-walks';
import type { TurnHarnessGame } from './harness-game';
import { playedRulesOf } from './played-rules';

const BOT_PLIES = 30;

type BotChoose = GameBots['choose'];

type BotSeating = {
  readonly game: TurnHarnessGame;
  readonly rules: GameRules;
  readonly choose: BotChoose;
};

type PlayState = {
  position: string;
  history: string;
  readonly actions: string[];
};

function botAccepted(
  seating: BotSeating,
  state: PlayState,
  action: string
): PlayedMove {
  const { game, rules } = seating;
  const played = rules.play(
    state.position,
    action,
    state.history,
    state.actions
  );
  must(
    committingAt(game, state.position) ||
      offered(
        game,
        { rules, position: state.position },
        action,
        () => played !== null
      ),
    `a bot chose ${action} at ${state.position}`
  );
  return mustBe(played, `the bot's ${action} was refused`);
}

function botPlayout(
  seating: BotSeating,
  difficulties: readonly BotDifficulty[],
  draws: readonly number[]
): void {
  const { game, rules, choose } = seating;
  const state: PlayState = {
    position: rules.initial(),
    history: '',
    actions: [],
  };
  for (let ply = 0; ply < BOT_PLIES; ply++) {
    const legal = rules.legal(state.position);
    const chosen = seatsProposal(game, state.position, (at, hand) =>
      choose(
        at,
        present(difficulties[ply % difficulties.length], 'a bot difficulty'),
        () => present(draws[ply % draws.length], 'a bot draw'),
        hand
      )
    );
    if (legal.length === 0) {
      must(chosen === null, 'a bot moved in a finished game');
      return;
    }
    const action = mustBe(
      chosen,
      `a bot chose ${String(chosen)} at ${state.position}`
    );
    const played = botAccepted(seating, state, action);
    state.actions.push(action);
    state.position = played.position;
    state.history = played.history;
    if (played.winner !== null) return;
  }
}

export function gameBotLaws(
  game: TurnHarnessGame,
  params?: AssertPropertyParams
): readonly GameLaw[] {
  const rules = playedRulesOf(game);
  const gameSessions = game.shared.turnGame.capabilities['vs-bot'];
  if (gameSessions === undefined) return [];
  const { bots } = gameSessions;
  const choose = bots.choose;
  if (choose === undefined)
    throw new Error('turn-game bot laws require turn choices');
  const strengths: readonly BotDifficulty[] =
    bots.difficulties.length === 0
      ? [DEFAULT_BOT_DIFFICULTY]
      : bots.difficulties;
  const seats = gameSides(rules).length;
  return [
    law(game, 'each strength is offered once', () =>
      must(
        new Set(bots.difficulties).size === bots.difficulties.length,
        'a strength is offered twice'
      )
    ),
    law(
      game,
      'bots in every declared seat play only legal actions until the game finishes',
      () =>
        assertProperty(
          `${game.label}: bots`,
          fc.property(
            fc.array(fc.constantFrom(...strengths), {
              minLength: seats,
              maxLength: seats,
            }),
            fc.array(draw, { minLength: 1, maxLength: 8 }),
            (difficulties, draws) =>
              botPlayout({ game, rules, choose }, difficulties, draws)
          ),
          params
        )
    ),
  ];
}
