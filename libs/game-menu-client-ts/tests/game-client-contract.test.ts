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
import { gameChoices } from '@libs/game-menu-client-ts/game-menu-choices';
import { SHARED_GAME_SCREEN } from '@libs/game-menu-client-ts/shared-game-screens';
import type { GamePuzzlesClient } from '@libs/game-puzzle-client-ts/puzzle-client';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import {
  boardOnly,
  fixedPlayers,
  lookOnlySeats,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { PuzzlesCapability } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type {
  GameRules,
  GameSide,
  GameWinner,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';

const rules: GameRules = {
  id: 'race',
  recognizes: (position) => /^race:\d+$/.test(position),
  initial: () => 'race:0',
  play(position, action) {
    const count = Number(position.slice('race:'.length));
    if (action !== 'step' || count >= 7) return null;
    const next = count + 1;
    return {
      position: `race:${String(next)}`,
      history: '',
      turn: next % 2 === 0 ? 'white' : 'black',
      label: String(next),
      winner: next === 7 ? (next % 2 === 1 ? 'white' : 'black') : null,
      reason: next === 7 ? 'finish line' : null,
    };
  },
  replay: () => 'race:0',
  legal: (position) => (position === 'race:7' ? [] : ['step']),
  canWin: () => true,
  moves: () => [],
};
const turnAutomation = {
  choose: () => 'step',
  perform: async () => {},
};
const history = { record: (position: string) => position };
const puzzles: PuzzlesCapability = {
  namespace: 'race/',
  content: { validate: () => ({ ok: true }) },
  marks: (_position, action) => ({ from: null, to: action }),
  isCell: (cell) => cell.length > 0,
};
const plain = defineGame({ rules, capabilities: { history }, turnAutomation });
const withPuzzles = defineGame({
  rules,
  capabilities: { history, puzzles },
  turnAutomation,
});
const puzzlesPart: GamePuzzlesClient = { Board: () => null };
const contentFrame = { stats: {}, turnStatus: () => null };

const frame = {
  drawOffers: true,
  players: fixedPlayers(2),
  options: [],
  seats: lookOnlySeats((side) => ({ color: side === 'white' ? 1 : 2 })),
  createBoard: boardOnly(() => null),
  turnStatus: () => null,
  result: (_position: string, winner: GameWinner) => ({
    scoreLabel: null,
    standings: standingsFromWinner(winner, ['white', 'black']),
  }),
} as const;

const parts = {
  title: 'Race',
  caption: 'Count to seven first',
  tile: 'paths' as const,
  subtitle: () => 'Take turns counting on.',
  presentation: {
    canFlip: false,
    cues: () => [],
    name: () => 'Race',
    Board: () => null,
    sideLabel: (side: GameSide) => (side === 'white' ? 'Hare' : 'Tortoise'),
    frame,
    endingDescription: () => undefined,
    timeoutDrawDescription: () => 'Drawn on time.',
    endingLabel: () => 'finish line',
  },
};
const client: GameClient = { ...parts, shared: plain };

const content: PuzzleContent = {
  rulesVersion: 1,
  rules: {
    validateDefinition: () => ({ valid: true }),
    initial: () => ({ accepted: true, state: rules.initial() }),
    validateState: (_definition, state) =>
      rules.recognizes(state) ? { valid: true } : { valid: false, issues: [] },
    apply: (_definition, state, action) => {
      const change = rules.play(state, action, '', []);
      return change === null
        ? { accepted: false, issues: [] }
        : { accepted: true, state: change.position };
    },
    complete: (_definition, state) => state === 'race:7',
  },
};

test('a puzzle-only client needs its player and no turn-game presentation', () => {
  const shared = defineGame({ id: 'race-puzzle', puzzleContent: content });
  const Player = () => null;
  const defined = defineGameClient({
    shared,
    title: 'Race puzzle',
    caption: 'Reach seven',
    tile: 'paths',
    subtitle: () => 'Count on.',
    puzzleContent: { cues: () => [], Player, frame: contentFrame },
  });
  expect(defined.presentation).toBeUndefined();
  expect(defined.puzzles).toBeUndefined();
  expect(defined.puzzleContent?.Player).toBe(Player);
  expect(typeof defined.MainMenu).toBe('function');
});

// regression: puzzle-only-menu-reads-turn-rules
test("a puzzle-only game's menu offers playing, building and history apart, without reading turn rules", () => {
  const game: GameClient = {
    shared: defineGame({ id: 'race-puzzle', puzzleContent: content }),
    title: 'Race puzzle',
    caption: 'Reach seven',
    tile: 'paths',
    subtitle: () => 'Count on.',
    puzzleContent: { cues: () => [], Player: () => null, frame: contentFrame },
  };
  expect(gameChoices(game, () => false).map((choice) => choice.screen)).toEqual(
    [
      SHARED_GAME_SCREEN.puzzlePacksHome,
      SHARED_GAME_SCREEN.puzzleBuildHome,
      SHARED_GAME_SCREEN.puzzleHistoryHome,
    ]
  );
});

const settings = {
  caption: () => 'Laps and developer tools',
  rows: [
    {
      key: 'developer',
      title: () => 'Developer',
      opens: { kind: 'group', rows: [] },
    },
  ],
} as const;

test("a game's settings are rows it declares; the menu offers them last", () => {
  const game: GameClient = { ...client, settings };
  expect(() => defineGameClient(game)).not.toThrow();
  const choices = gameChoices(game, () => true);
  expect(choices.at(-1)?.screen).toBe(SHARED_GAME_SCREEN.settings);
  expect(choices.at(-1)?.caption).toBe(settings.caption);
  expect(
    gameChoices(client, () => true).map((choice) => choice.screen)
  ).not.toContain(SHARED_GAME_SCREEN.settings);
});

test('every choice of a game is a template screen of the platform', () => {
  const platform = new Set<string>(Object.values(SHARED_GAME_SCREEN));
  for (const choice of gameChoices({ ...client, settings }, () => true))
    expect(platform.has(choice.screen)).toBe(true);
});

const defineUntypedClient = (input: object) =>
  Reflect.apply(defineGameClient, undefined, [input]);

test('a game cannot hand the platform a screen, at type checking and when defined', () => {
  const Screen = () => null;
  expectTypeOf<NonNullable<GameClient['settings']>>().not.toHaveProperty(
    'Screen'
  );
  expectTypeOf<GameClient>().not.toHaveProperty('choices');
  expectTypeOf<GameClient>().not.toHaveProperty('screens');
  expect(() =>
    defineUntypedClient({
      ...parts,
      shared: plain,
      settings: { caption: () => 'Laps', Screen },
    })
  ).toThrow('race: settings.Screen is not part of the contract');
  for (const part of ['choices', 'screens', 'Frame', 'SessionEffects'])
    expect(() =>
      defineUntypedClient({ ...parts, shared: plain, [part]: [] })
    ).toThrow(`race: ${part} is not part of defineGameClient`);
  expect(() =>
    defineUntypedClient({
      ...parts,
      shared: plain,
      choices: [{ screen: 'laps', title: () => 'Laps', Screen }],
    })
  ).toThrow('race: choices is not part of defineGameClient');
  expect(() =>
    defineUntypedClient({
      ...parts,
      shared: plain,
      screens: [{ screen: 'lap-times', Screen }],
    })
  ).toThrow('race: screens is not part of defineGameClient');
});

test('puzzle rendering agrees with standalone and combined registrations', () => {
  const standalone = defineGame({ id: 'race-puzzle', puzzleContent: content });
  const missingStandalonePlayer = {
    shared: standalone,
    title: 'Race puzzle',
    caption: '',
    tile: 'paths',
    subtitle: () => '',
  } as const;
  expectTypeOf(missingStandalonePlayer).not.toExtend<
    GameClient<typeof standalone>
  >();
  expect(() => defineUntypedClient(missingStandalonePlayer)).toThrow(
    'puzzleContent.Player'
  );
  const combined = defineGame({
    rules,
    capabilities: { history },
    turnAutomation,
    puzzleContent: content,
  });

  const missingCombinedPlayer = { ...parts, shared: combined };
  expectTypeOf(missingCombinedPlayer).not.toExtend<
    GameClient<typeof combined>
  >();
  expect(() => defineUntypedClient(missingCombinedPlayer)).toThrow(
    'puzzleContent.Player'
  );
  const Player = () => null;
  expect(
    defineGameClient({
      ...parts,
      shared: combined,
      puzzleContent: { cues: () => [], Player, frame: contentFrame },
    }).puzzleContent?.Player
  ).toBe(Player);
  const unexpectedPlayer = {
    ...parts,
    shared: plain,
    puzzleContent: { cues: () => [], Player, frame: contentFrame },
  };
  expectTypeOf(unexpectedPlayer).not.toExtend<GameClient<typeof plain>>();
  expect(() => defineUntypedClient(unexpectedPlayer)).toThrow(
    'offers no puzzle content'
  );
});

test('a timed matchmaking presentation needs its timeout description', () => {
  const { timeoutDrawDescription: _dropped, ...presentation } =
    parts.presentation;
  const shared = defineGame({
    rules,
    turnAutomation,
    capabilities: {
      history,
      matchmaking: {
        namespace: 'race/',
        clockChoices: true,
        notice: {
          side: (side) => side,
          ending: () => undefined,
          timeoutDraw: () => 'Drawn on time.',
        },
      },
    },
  });
  expect(() => defineUntypedClient({ ...parts, shared, presentation })).toThrow(
    'clock choices need presentation.timeoutDrawDescription'
  );
});

test('a presentation without turn clocks has no timeout-copy obligation', () => {
  const { timeoutDrawDescription: _dropped, ...presentation } =
    parts.presentation;
  expect(() =>
    defineGameClient({ ...parts, shared: plain, presentation })
  ).not.toThrow();
});

test('a presentation without its ending copy is refused at type checking', () => {
  const { endingDescription: _dropped, ...partial } = client.presentation;

  expectTypeOf({ ...client, presentation: partial }).not.toExtend<GameClient>();
});

test('a client defineGameClient did not make is refused at type checking and by the registry', () => {
  const defined = defineGameClient(client);
  expect(defined.presentation.id).toBe('race');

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
