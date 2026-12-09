import { expect, expectTypeOf, test } from 'bun:test';
import type { GameClient } from '@libs/game-menu-client-ts/game-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { gameChoices } from '@libs/game-menu-client-ts/game-menu-choices';
import { withPlatformSettings } from '@libs/game-menu-client-ts/platform-game-settings';
import { SHARED_GAME_SCREEN } from '@libs/game-menu-client-ts/shared-game-screens';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  client,
  content,
  contentFrame,
  defineUntypedClient,
  history,
  parts,
  plain,
  rules,
  turnAutomation,
} from './game-client-contract-fixtures';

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
      SHARED_GAME_SCREEN.settings,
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
});

test('every game has settings, the platform drawing them when it declares none', () => {
  const choices = gameChoices(client, () => true);
  expect(choices.at(-1)?.screen).toBe(SHARED_GAME_SCREEN.settings);
  expect(choices.at(-1)?.caption).toBe(withPlatformSettings(undefined).caption);
});

test('every choice of a game is a template screen of the platform', () => {
  const platform = new Set<string>(Object.values(SHARED_GAME_SCREEN));
  for (const choice of gameChoices({ ...client, settings }, () => true))
    expect(platform.has(choice.screen)).toBe(true);
});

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
  const { endingDescription: _dropped, ...partial } = present(
    client.presentation,
    'client.presentation'
  );

  expectTypeOf({ ...client, presentation: partial }).not.toExtend<GameClient>();
});

test('defineGameClient derives actions from capabilities and rejects unsupported quickActions', () => {
  const shared = defineGame({ id: 'race-puzzle', puzzleContent: content });
  const defined = defineGameClient({
    shared,
    title: 'Race puzzle',
    caption: 'Reach seven',
    tile: 'paths',
    subtitle: () => 'Count on.',
    quickActions: ['puzzle-packs'],
    puzzleContent: { cues: () => [], Player: () => null, frame: contentFrame },
  });
  expect(defined.actions).toEqual([
    {
      kind: 'puzzle-packs',
      screen: SHARED_GAME_SCREEN.puzzlePacksHome,
      featured: true,
    },
    { kind: 'puzzle-build', screen: SHARED_GAME_SCREEN.puzzleBuildHome },
  ]);
  expect(() =>
    defineGameClient({
      shared,
      title: 'Race puzzle',
      caption: 'Reach seven',
      tile: 'paths',
      subtitle: () => 'Count on.',
      quickActions: ['matchmaking'],
      puzzleContent: {
        cues: () => [],
        Player: () => null,
        frame: contentFrame,
      },
    })
  ).toThrow('quickActions includes "matchmaking"');
});
