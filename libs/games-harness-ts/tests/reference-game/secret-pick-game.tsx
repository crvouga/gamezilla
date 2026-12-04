import type { GameClient } from '@libs/game-menu-client-ts/game-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import type {
  GameFixtures,
  ReadGameRecord,
  TurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import {
  assertHarnessGame,
  sameCuesEveryMove,
} from '@libs/game-session-harness-ts/harness-game';
import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import {
  boardOnly,
  fixedPlayers,
  lookOnlySeats,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  GameBoardProps,
  GameSetupBoardProps,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type GameSide,
  type TurnGameCapabilities,
  TWO_PLAYER_SIDES,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';
import {
  SECRET_PICK_BOTS,
  SECRET_PICK_RULES,
  secretPickRecord,
} from './secret-pick-rules';

const SECRETS = ['n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'];

function Board(props: GameBoardProps): JSX.Element {
  return (
    <div
      data-testid={props.testId}
      data-position={props.position}
      data-own-setup={props.setup ?? ''}
    >
      <For each={SECRET_PICK_RULES.legal(props.position)}>
        {(guess) => (
          <Pressable
            type="button"
            testId={`${props.testId}-${guess}`}
            disabled={!props.interactive}
            onPress={() => props.onAction(guess)}
          >
            {guess}
          </Pressable>
        )}
      </For>
    </div>
  );
}

function SetupBoard(props: GameSetupBoardProps): JSX.Element {
  return (
    <div data-testid={props.testId} data-setup={props.setup}>
      <For each={SECRETS}>
        {(secret) => (
          <Pressable
            type="button"
            testId={`${props.testId}-${secret}`}
            disabled={props.locked}
            pressed={props.setup === secret}
            onPress={() => props.onChange(secret)}
          >
            {secret}
          </Pressable>
        )}
      </For>
    </div>
  );
}

const notice = {
  timeoutDraw: () => 'Drawn on time.',
  side: (side: GameSide) => (side === 'white' ? 'Owl' : 'Fox'),
  ending: (reason: string) =>
    reason === 'found' ? 'found the number' : undefined,
};

const CAPABILITIES = {
  'vs-human': {},
  'vs-bot': { bots: SECRET_PICK_BOTS },
  matchmaking: {
    clockChoices: true as const,
    namespace: 'secret-pick/',
    notice,
  },
  history: { record: secretPickRecord },
} satisfies TurnGameCapabilities;

export const SECRET_PICK_TURN_GAME: TurnGame<typeof CAPABILITIES> = {
  rules: SECRET_PICK_RULES,
  capabilities: CAPABILITIES,
  turnAutomation: {
    choose: (position, random) =>
      SECRET_PICK_BOTS.choose(position, 'medium', random, null),
    async perform(ui, board, action) {
      await ui.get(`${board}-${action}`).tap();
    },
    async arrange(ui, board, setup) {
      await ui.get(`${board}-${setup}`).tap();
    },
  },
};

export const SECRET_PICK_SHARED = defineGame(SECRET_PICK_TURN_GAME);

export const SECRET_PICK_CLIENT: GameClient<typeof SECRET_PICK_SHARED> = {
  shared: SECRET_PICK_SHARED,
  title: 'Secret pick',
  caption: 'Find the hidden number first',
  tile: 'cards',
  subtitle: () => 'Hide a number, then guess theirs.',
  presentation: {
    canFlip: false,
    cues: () => ['move'],
    name: () => 'Secret pick',
    Board,
    SetupBoard,
    sideLabel: notice.side,
    frame: {
      drawOffers: true,
      players: fixedPlayers(2),
      options: [],
      seats: lookOnlySeats((side) => ({ color: side === 'white' ? 1 : 2 })),
      createBoard: boardOnly(Board),
      turnStatus: () => null,
      result: (_position, winner) => ({
        scoreLabel: null,
        standings: standingsFromWinner(winner, TWO_PLAYER_SIDES),
      }),
    },
    endingDescription: (reason) =>
      reason === 'found' ? 'Found the hidden number.' : undefined,
    timeoutDrawDescription: () => 'Drawn on time.',
    endingLabel: () => 'found',
  },
};

type JsonObject = Readonly<Record<string, unknown>>;

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fieldOf(value: unknown, key: string): unknown {
  return isJsonObject(value) ? value[key] : undefined;
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function participantName(participant: unknown): string | null {
  return stringOrNull(fieldOf(participant, 'name'));
}

function resultOf(outcome: unknown): ReadGameRecord['result'] {
  return outcome === 'white' || outcome === 'black' || outcome === 'draw'
    ? outcome
    : null;
}

function clockChoiceOf(timeControl: unknown): string | null {
  const minutes = fieldOf(timeControl, 'minutes');
  const incrementSeconds = fieldOf(timeControl, 'incrementSeconds');
  const daysPerMove = fieldOf(timeControl, 'daysPerMove');
  if (
    typeof minutes !== 'number' ||
    typeof incrementSeconds !== 'number' ||
    typeof daysPerMove !== 'number'
  )
    return null;
  return daysPerMove > 0
    ? `${String(daysPerMove)}d`
    : `${String(minutes)}+${String(incrementSeconds)}`;
}

function readSecretPickRecord(record: string): ReadGameRecord {
  const parsed: unknown = JSON.parse(record);
  const metadata = fieldOf(parsed, 'metadata');
  const [first, second] = listOf(fieldOf(metadata, 'participants'));
  return {
    firstSide: participantName(first),
    secondSide: participantName(second),
    result: resultOf(fieldOf(metadata, 'outcome')),
    clockChoice: clockChoiceOf(fieldOf(metadata, 'timeControl')),
    moves: listOf(fieldOf(parsed, 'guesses')).filter(
      (guess): guess is string => typeof guess === 'string'
    ),
  };
}

export const SECRET_PICK_FIXTURES: GameFixtures<typeof CAPABILITIES> = {
  setups: { white: 'n9', black: 'n7' },
  firstSideVictory: ['g1', 'g1', 'g2', 'g2', 'g3', 'g4', 'g7'],
  firstSideVictoryLabels: [
    '1 higher',
    '1 higher',
    '2 higher',
    '2 higher',
    '3 higher',
    '4 higher',
    '7 found',
  ],
  refusedOpenings: ['g0', 'g1:found', 'n7'],
};

export const SECRET_PICK_GAME: TurnHarnessGame = assertHarnessGame({
  label: 'secret pick',
  shared: SECRET_PICK_SHARED,
  client: defineGameClient(SECRET_PICK_CLIENT),
  fixtures: SECRET_PICK_FIXTURES,
  cueExamples: sameCuesEveryMove(SECRET_PICK_FIXTURES.firstSideVictory, [
    'move',
  ]),
  readRecord: readSecretPickRecord,
});
