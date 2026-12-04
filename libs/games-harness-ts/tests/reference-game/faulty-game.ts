import type { GameClient } from '@libs/game-menu-client-ts/game-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { gameBotLaws } from '@libs/game-session-harness-ts/game-bot-laws';
import {
  gameFrameLaws,
  gamePresentationLaws,
  gameRecordLaws,
} from '@libs/game-session-harness-ts/game-capability-laws';
import type { GameLaw } from '@libs/game-session-harness-ts/game-law-framework';
import { gamePuzzleLaws } from '@libs/game-session-harness-ts/game-puzzle-laws';
import { gameRulesLaws } from '@libs/game-session-harness-ts/game-rules-laws';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import type {
  TurnGame,
  TurnGameDefinition,
} from '@libs/game-session-shared-ts/game-definition';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { SETUP_RACE_GAME } from '../probes/setup-race-game';
import { SOLO_COUNT_GAME } from '../probes/solo-count-game';
import { COUNTING_RACE_FIXTURES } from './counting-race-fixtures';
import {
  COUNTING_RACE_CLIENT,
  COUNTING_RACE_GAME,
  COUNTING_RACE_TURN_GAME,
} from './counting-race-game';

export function definedWith(
  turnGame: Partial<TurnGame>,
  client: Partial<GameClient<TurnGameDefinition>> = {},
  adapter: Partial<Pick<TurnHarnessGame, 'readRecord' | 'fixtures'>> = {}
): TurnHarnessGame {
  const shared = defineGame({ ...COUNTING_RACE_TURN_GAME, ...turnGame });
  const offersPuzzles = shared.turnGame.capabilities.puzzles !== undefined;
  const { puzzles, ...withoutPuzzles } = COUNTING_RACE_CLIENT;
  const { puzzles: known, ...rulesFixtures } = COUNTING_RACE_FIXTURES;
  return {
    label: COUNTING_RACE_GAME.label,
    shared,
    client: defineGameClient({
      ...withoutPuzzles,
      ...(offersPuzzles ? { puzzles } : {}),
      shared,
      ...client,
    }),
    ...(adapter.readRecord === undefined
      ? {}
      : { readRecord: adapter.readRecord }),
    fixtures: {
      ...(offersPuzzles ? { ...rulesFixtures, puzzles: known } : rulesFixtures),
      ...adapter.fixtures,
    },
  };
}

const FOREIGN_INPUTS = [SETUP_RACE_GAME, SOLO_COUNT_GAME];

function lawsOf(game: TurnHarnessGame): readonly GameLaw[] {
  const others = FOREIGN_INPUTS.filter(
    (other) => other.shared.id !== game.shared.id
  );
  return [
    ...gameRulesLaws(game, others),
    ...gameBotLaws(game),
    ...gamePresentationLaws(game),
    ...gameFrameLaws(game),
    ...gameRecordLaws(game),
    ...gamePuzzleLaws(game, others),
  ];
}

const CAUSE_CHAIN_LIMIT = 32;

function reasonOf(error: unknown): string {
  const parts: string[] = [];
  let at: unknown = error;
  for (
    let depth = 0;
    depth < CAUSE_CHAIN_LIMIT && at instanceof Error;
    depth++
  ) {
    parts.push(at.message);
    at = at.cause;
  }
  return parts.join('\n');
}

export function refusals(game: TurnHarnessGame): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const law of lawsOf(game))
    try {
      law.check();
    } catch (error) {
      out.set(law.name, reasonOf(error));
    }
  return out;
}

export function lawNames(game: TurnHarnessGame): readonly string[] {
  return lawsOf(game).map((law) => law.name);
}
