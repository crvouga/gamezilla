import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { PuzzlesCapability } from '@pkgs/turn-game-shared-ts/game-puzzles';
import {
  createTurnGames,
  type GameRules,
  gameFamily,
  gameSides,
  offeredCapabilities,
  plainWinner,
  type RegisteredTurnGame,
  requireTurnGames,
  requireTwoPlayerSide,
  type TurnGameCapabilities,
  winningSides,
} from '@pkgs/turn-game-shared-ts/game-rules';

const rulesOf = (id: string): GameRules => ({
  id,
  recognizes: (position) => position.startsWith(`${id}:`),
  initial: () => `${id}:0`,
  play: () => null,
  replay: () => `${id}:0`,
  legal: () => [],
  canWin: () => false,
  moves: () => [],
});
const game = rulesOf('counter');
const notice = {
  timeoutDraw: () => 'drawn on time',
  side: (side: string) => side,
  ending: () => undefined,
};
const history = { record: String };
const matchmaking = (namespace: string) => ({
  clockChoices: true as const,
  namespace,
  notice,
});
const registration = (
  capabilities: TurnGameCapabilities,
  rules: GameRules = game
): RegisteredTurnGame => ({ rules, capabilities });

test('rules are explicit and unknown, duplicate or ambiguous registrations fail closed', () => {
  expect(() => requireTurnGames({})).toThrow('inject');
  expect(() => createTurnGames([registration({}), registration({})])).toThrow(
    'Duplicate'
  );
  const rules = createTurnGames([
    registration({ matchmaking: matchmaking('counter/'), history }),
  ]);
  expect(rules.byId('counter')).toBe(game);
  expect(rules.forPosition('counter:0')).toBe(game);
  expect(rules.forControl('counter/5+0')).toBe(game);
  expect(() => rules.forPosition('unknown:0')).toThrow();
  expect(() => rules.forControl('unregistered/5+0')).toThrow();
});

test('a capability is offered only by a game that supplies it', () => {
  const bots = { difficulties: [], choose: () => null };
  const rules = createTurnGames([
    registration({ 'vs-human': {}, 'vs-bot': { bots } }),
  ]);
  expect(rules.offers('counter', 'vs-bot')).toBe(true);
  expect(rules.capability('counter', 'vs-bot')?.bots).toBe(bots);
  expect(rules.offers('counter', 'matchmaking')).toBe(false);
  expect(rules.capability('counter', 'matchmaking')).toBeUndefined();
  expect(rules.offers('unregistered', 'vs-bot')).toBe(false);
  expect(
    offeredCapabilities(present(rules.games[0], 'rules.games[0]'))
  ).toEqual(['vs-human', 'vs-bot']);
});

test('a clock choice belongs only to a game offering matchmaking', () => {
  const rules = createTurnGames([registration({ history })]);
  expect(() => rules.forControl('counter/5+0')).toThrow();
});

test('matchmaking namespaces are the game id and never shared', () => {
  expect(() =>
    createTurnGames([
      registration({ matchmaking: matchmaking('other/'), history }),
    ])
  ).toThrow('matchmaking namespace "other/" is not "counter/"');
  const unprefixed = (rules: GameRules): RegisteredTurnGame => ({
    ...registration({ matchmaking: matchmaking(''), history }, rules),
    unprefixedNamespace: true,
  });
  expect(() =>
    createTurnGames([unprefixed(game), unprefixed(rulesOf('second'))])
  ).toThrow('second: matchmaking namespace "" is taken');
});

test('only the game granted it keeps the unprefixed matchmaking namespace', () => {
  expect(() =>
    createTurnGames([registration({ matchmaking: matchmaking(''), history })])
  ).toThrow(
    `counter: the unprefixed matchmaking namespace "" belongs to the platform's durable game alone — use "counter/"`
  );
  const granted = createTurnGames([
    {
      ...registration({ matchmaking: matchmaking(''), history }),
      unprefixedNamespace: true,
    },
  ]);
  expect(granted.forControl('5+0')).toBe(game);
});

test('finding an opponent is refused without history, whose record every matched game offers', () => {
  const capabilities: TurnGameCapabilities = {
    matchmaking: matchmaking('counter/'),
    history,
  };
  // The type rules out matchmaking without history, so the test removes it at
  // runtime, the way an untyped stored registration would arrive.
  Reflect.deleteProperty(capabilities, 'history');
  expect(() => createTurnGames([registration(capabilities)])).toThrow(
    'counter: offering matchmaking needs history too (every finished matched game offers its game record) — add capabilities.history'
  );
});

test('a game whose starting position another game claims is refused', () => {
  const greedy: GameRules = { ...rulesOf('greedy'), recognizes: () => true };
  expect(() =>
    createTurnGames([registration({}), registration({}, greedy)])
  ).toThrow('recognized by it alone');
});

const puzzles = (namespace: string): PuzzlesCapability => ({
  namespace,
  content: { validate: () => ({ ok: true }) },
  marks: (_position, action) => ({ from: null, to: action }),
  isCell: (cell) => cell.length > 0,
});

test('puzzles need no other capability, and their namespace is the game id', () => {
  const rules = createTurnGames([
    registration({ puzzles: puzzles('counter/') }),
  ]);
  expect(rules.offers('counter', 'puzzles')).toBe(true);
  expect(
    offeredCapabilities(present(rules.games[0], 'rules.games[0]'))
  ).toEqual(['puzzles']);
  expect(() =>
    createTurnGames([registration({ puzzles: puzzles('other/') })])
  ).toThrow('counter: puzzle namespace "other/" is not "counter/"');
});

test('only the game granted it keeps the unprefixed puzzle namespace, and no two games share one', () => {
  expect(() =>
    createTurnGames([registration({ puzzles: puzzles('') })])
  ).toThrow(
    `counter: the unprefixed puzzle namespace "" belongs to the platform's durable game alone — use "counter/"`
  );
  const unprefixed = (rules: GameRules): RegisteredTurnGame => ({
    ...registration({ puzzles: puzzles('') }, rules),
    unprefixedNamespace: true,
  });
  expect(createTurnGames([unprefixed(game)]).offers('counter', 'puzzles')).toBe(
    true
  );
  expect(() =>
    createTurnGames([unprefixed(game), unprefixed(rulesOf('second'))])
  ).toThrow('second: puzzle namespace "" is taken');
});

test('game rosters preserve the two-seat default and validate declared two-, three- and four-seat order', () => {
  expect(gameSides(game)).toEqual(['white', 'black']);
  const four: GameRules = { ...game, sides: ['white', 'black', 'red', 'blue'] };
  expect(
    gameSides(createTurnGames([registration({}, four)]).byId('counter'))
  ).toEqual(['white', 'black', 'red', 'blue']);
  const three: GameRules = { ...game, sides: ['white', 'black', 'red'] };
  expect(
    gameSides(createTurnGames([registration({}, three)]).byId('counter'))
  ).toEqual(['white', 'black', 'red']);
  for (const sides of [
    [],
    ['white'],
    ['white', 'black', 'blue', 'red'],
    ['white', 'black', 'red', 'red'],
    ['white', 'black', 'blue'],
    ['white', 'white'],
    ['black', 'white'],
  ] as const)
    expect(() =>
      createTurnGames([registration({}, { ...game, sides })])
    ).toThrow('ordered seats');
});

test('a two-seat adapter refuses extra seats instead of substituting a participant', () => {
  expect(requireTwoPlayerSide('white')).toBe('white');
  expect(requireTwoPlayerSide('black')).toBe('black');
  expect(() => requireTwoPlayerSide('red')).toThrow('does not include red');
  expect(() => requireTwoPlayerSide('blue')).toThrow('does not include blue');
});

test('unsupported multi-seat private setups or puzzle capabilities fail at registration', () => {
  const four: GameRules = { ...game, sides: ['white', 'black', 'red', 'blue'] };
  expect(() =>
    createTurnGames([registration({ puzzles: puzzles('counter/') }, four)])
  ).toThrow('require two declared seats');
  expect(() =>
    createTurnGames([
      registration(
        {},
        {
          ...four,
          setup: {
            accept: String,
            random: () => 'hidden',
            resolve: () => null,
          },
        }
      ),
    ])
  ).toThrow('require two declared seats');
});

test('a result names one side, every side or joint winners in seat order', () => {
  const four = ['white', 'black', 'red', 'blue'] as const;
  expect(plainWinner('red', four)).toBe('red');
  expect(plainWinner('draw', four)).toBe('draw');
  expect(plainWinner(['blue'], four)).toBe('blue');
  expect(plainWinner(['blue', 'white'], four)).toEqual(['white', 'blue']);
  expect(plainWinner(['blue', 'red', 'black', 'white'], four)).toBe('draw');
  expect(winningSides('draw', four)).toEqual(four);
  expect(winningSides(['red', 'white'], four)).toEqual(['white', 'red']);
  expect(winningSides('black', four)).toEqual(['black']);
  expect(() => plainWinner([], four)).toThrow('at least one');
  expect(() => plainWinner(['red', 'red'], four)).toThrow('only seats');
  expect(() => plainWinner(['red'], ['white', 'black'])).toThrow('only seats');
});

test('matched games refuse turns the rules name', () => {
  const byRules: GameRules = { ...game, turnOrder: 'rules' };
  expect(() =>
    createTurnGames([
      registration({ matchmaking: matchmaking('counter/'), history }, byRules),
    ])
  ).toThrow('matched games rotate turns');
  expect(
    createTurnGames([registration({ history }, byRules)]).games
  ).toHaveLength(1);
});

test('matched games refuse private commitments', () => {
  const committing: GameRules = {
    ...game,
    hands: {
      deal: () => 'hidden',
      hand: () => '',
      resolve: () => ({ refusal: 'no' }),
      proposals: () => [],
      commit: {
        sides: () => [],
        accept: () => ({ refusal: 'no' }),
        resolve: () => ({ action: 'a', hidden: 'hidden' }),
      },
    },
  };
  expect(() =>
    createTurnGames([
      registration(
        { matchmaking: matchmaking('counter/'), history },
        committing
      ),
    ])
  ).toThrow('private commitments are offered in game sessions');
  expect(createTurnGames([registration({}, committing)]).games).toHaveLength(1);
});

test('modes have distinct registrations and may share one declared game family', () => {
  const classic = { ...rulesOf('counter'), family: 'counting' };
  const four = {
    ...rulesOf('counter-four'),
    family: 'counting',
    sides: ['white', 'black', 'red', 'blue'] as const,
  };
  const games = createTurnGames([
    registration({}, classic),
    registration({}, four),
  ]);
  expect(games.games.map((game) => gameFamily(game.rules))).toEqual([
    'counting',
    'counting',
  ]);
  expect(games.byId('counter-four')).toBe(four);
  expect(gameFamily(game)).toBe('counter');
  expect(() =>
    createTurnGames([registration({}, { ...game, family: 'not a slug' })])
  ).toThrow('family must be a lowercase slug');
});
