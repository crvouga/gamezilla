import { expect, expectTypeOf, test } from 'bun:test';
import type {
  GameClient,
  GameClientRegistration,
} from '@libs/game-menu-client-ts/game-client';
import {
  assertGameClientDefinitions,
  defineGameClient,
} from '@libs/game-menu-client-ts/game-client';
import { assertGameModes } from '@libs/game-menu-client-ts/game-frame-contract';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  fixedPlayers,
  lookOnlySeats,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  client,
  content,
  defineUntypedClient,
  frame,
  history,
  parts,
  plain,
  puzzlesPart,
  rules,
  turnAutomation,
  withPuzzles,
} from './game-client-contract-fixtures';

test('a client defineGameClient did not make is refused at type checking and by the registry', () => {
  const defined = defineGameClient(client);
  expect(present(defined.presentation, 'defined.presentation').id).toBe('race');

  const copy = { ...defined };
  expectTypeOf(copy).not.toExtend<GameClientRegistration>();
  const handBuilt = {
    id: 'race',
    title: 'Race',
    MainMenu: () => null,
    presentation: defined.presentation,
  };

  expectTypeOf(handBuilt).not.toExtend<GameClientRegistration>();
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [defined])
  ).not.toThrow();
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [defined, copy])
  ).toThrow(
    "GAME_CLIENT_DEFINITIONS[1] (race) was not made by defineGameClient — register the game's defineGameClient(...) value itself, never a copy or a hand-built client"
  );
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [handBuilt])
  ).toThrow(
    'GAME_CLIENT_DEFINITIONS[0] (race) was not made by defineGameClient'
  );
});

test('a game offering puzzles supplies its puzzles part, at type checking and when defined', () => {
  const defined = defineGameClient({
    ...parts,
    shared: withPuzzles,
    puzzles: puzzlesPart,
  });
  expect(defined.puzzles).toBe(puzzlesPart);

  const missing = { ...parts, shared: withPuzzles };
  expectTypeOf(missing).not.toExtend<GameClient<typeof withPuzzles>>();
  expect(() => defineUntypedClient(missing)).toThrow(
    'race: the game offers puzzles (capabilities.puzzles) but its client has no puzzles part — give defineGameClient puzzles: { Board, … }'
  );
});

test('a game offering no puzzles has no puzzles part, at type checking and when defined', () => {
  const extra = { ...parts, shared: plain, puzzles: puzzlesPart };
  expectTypeOf(extra).not.toExtend<GameClient<typeof plain>>();
  expect(() => defineUntypedClient(extra)).toThrow(
    'race: the client has a puzzles part but the game offers no puzzles — add capabilities.puzzles to its defineGame, or leave the part out'
  );
  expect(defineGameClient({ ...parts, shared: plain }).puzzles).toBeUndefined();
});

test('a presentation or puzzle content without its frame is refused at type checking and when defined', () => {
  const { frame: _dropped, ...partial } = parts.presentation;
  const missingPresentationFrame = {
    ...parts,
    shared: plain,
    presentation: partial,
  };
  expectTypeOf(missingPresentationFrame).not.toExtend<
    GameClient<typeof plain>
  >();
  expect(() => defineUntypedClient(missingPresentationFrame)).toThrow(
    'race: its presentation has no frame'
  );
  const shared = defineGame({ id: 'race-puzzle', puzzleContent: content });
  const missingContentFrame = {
    shared,
    title: 'Race puzzle',
    caption: '',
    tile: 'paths',
    subtitle: () => '',
    puzzleContent: { cues: () => [], Player: () => null },
  } as const;
  expectTypeOf(missingContentFrame).not.toExtend<GameClient<typeof shared>>();
  expect(() => defineUntypedClient(missingContentFrame)).toThrow(
    'race-puzzle: puzzleContent.frame needs its turnStatus'
  );
});

const withFrame = (change: Partial<typeof frame> | Record<string, unknown>) =>
  defineUntypedClient({
    ...parts,
    shared: plain,
    presentation: { ...parts.presentation, frame: { ...frame, ...change } },
  });

test('a frame seats exactly as many as its rules', () => {
  expect(() => withFrame({ players: fixedPlayers(3) })).toThrow(
    'race: frame.players.default is 3, but its rules seat 2'
  );
  expect(() => withFrame({ players: { min: 2, max: 5, default: 2 } })).toThrow(
    'race: frame.players.max is 5, but a game seats at most 4'
  );
  expect(() => withFrame({ players: { min: 3, max: 4, default: 2 } })).toThrow(
    'race: frame.players needs min ≤ default ≤ max'
  );
});

test('a frame offering other player counts names a mode for each', () => {
  expect(() => withFrame({ players: { min: 2, max: 3, default: 2 } })).toThrow(
    'race: frame.players offers 3 players but names no mode for them'
  );
  expect(() =>
    withFrame({
      players: { min: 2, max: 3, default: 2, modes: { 2: 'other', 3: 'x' } },
    })
  ).toThrow('race: frame.players.modes names other for its own count, 2');
  expect(() =>
    withFrame({
      players: { min: 2, max: 3, default: 2, modes: { 2: 'race', 3: 'x' } },
    })
  ).not.toThrow();
});

test('the registry lists every mode a frame names, of the same family', () => {
  const defined = withFrame({
    players: { min: 2, max: 3, default: 2, modes: { 2: 'race', 3: 'race-3' } },
  });
  expect(() => assertGameModes('GAME_CLIENT_DEFINITIONS', [defined])).toThrow(
    'GAME_CLIENT_DEFINITIONS: race names race-3 for 3 players, which is not listed'
  );
  expect(() =>
    assertGameModes('GAME_CLIENT_DEFINITIONS', [defineGameClient(client)])
  ).not.toThrow();
});

test('a game with several modes is offered once, each mode named among its choices', () => {
  const modeOf = (id: string, mode?: { game: string; name: string }) =>
    defineGameClient({
      ...parts,
      ...(mode === undefined ? {} : { mode }),
      shared: defineGame({
        rules: { ...rules, id, family: 'race' },
        capabilities: { history },
        turnAutomation,
      }),
    });
  const race = modeOf('race', { game: 'Race', name: 'Two' });
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [
      race,
      modeOf('race-3'),
    ])
  ).toThrow('race has 2 modes, so each needs mode: { game, name }');
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [
      race,
      modeOf('race-3', { game: 'Relay', name: 'Three' }),
    ])
  ).toThrow('the modes of race name the game differently');
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [
      race,
      modeOf('race-3', { game: 'Race', name: 'Two' }),
    ])
  ).toThrow('two modes of race share a name');
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [
      race,
      modeOf('relay', { game: 'Race', name: 'Three' }),
    ])
  ).toThrow('relay is a mode of race, so its id starts race-');
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [
      modeOf('race-2', { game: 'Race', name: 'Two' }),
      modeOf('race-3', { game: 'Race', name: 'Three' }),
    ])
  ).toThrow('no mode of race has the id race');
  expect(() =>
    assertGameClientDefinitions('GAME_CLIENT_DEFINITIONS', [
      race,
      modeOf('race-3', { game: 'Race', name: 'Three' }),
    ])
  ).not.toThrow();
});

test("a frame's options are ones its rules apply, and its seats look apart", () => {
  const option = {
    kind: 'count',
    id: 'target',
    label: () => 'Target',
    min: 1,
    max: 9,
    default: 7,
    read: () => 7,
    encode: String,
  } as const;
  expect(() => withFrame({ options: [option] })).toThrow(
    'race: frame option target needs rules.configuration to apply it before play'
  );
  expect(() => withFrame({ options: [{ ...option, default: 10 }] })).toThrow(
    'race: frame option target needs whole numbers min ≤ default ≤ max'
  );
  expect(() =>
    withFrame({ seats: lookOnlySeats(() => ({ color: 1 })) })
  ).toThrow('race: two seats share one look');
});

test("a frame's seats may take a board's own paint, never an unknown one", () => {
  expect(() =>
    withFrame({
      seats: lookOnlySeats((side) => ({
        color: side === 'white' ? 'disc-one' : 'disc-two',
      })),
    })
  ).not.toThrow();
  expect(() =>
    withFrame({
      seats: Reflect.apply(lookOnlySeats, undefined, [
        (side: GameSide) => ({
          color: side === 'white' ? 'disc-one' : 'disc-three',
        }),
      ]),
    })
  ).toThrow("race: the black seat's color is player1 to player8");
});

test('a game declares its cues as a function or as owned by its board, nothing else', () => {
  const cues = () => ['move' as const];
  expect(() =>
    defineGameClient({
      ...parts,
      presentation: { ...parts.presentation, cues },
      shared: plain,
    })
  ).not.toThrow();
  expect(() =>
    defineGameClient({
      ...parts,
      presentation: { ...parts.presentation, cues: 'board-owned' },
      shared: plain,
    })
  ).not.toThrow();
  expect(() =>
    defineUntypedClient({
      ...parts,
      presentation: { ...parts.presentation, cues: 'move' },
      shared: plain,
    })
  ).toThrow('race: presentation.cues must be a function');
});

test('a game that declares no cues is refused', () => {
  const { cues: _declared, ...withoutCues } = parts.presentation;
  expect(() =>
    defineUntypedClient({
      ...parts,
      presentation: withoutCues,
      shared: plain,
    })
  ).toThrow('race: presentation.cues must be a function');
});
