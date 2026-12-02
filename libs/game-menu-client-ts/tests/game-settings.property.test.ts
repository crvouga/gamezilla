import { describe, expect, test } from 'bun:test';
import {
  assertGameSettings,
  GAME_SETTINGS_ROOT,
  type GameSettings,
  type GameSettingsNode,
  type GameSettingsPlace,
  type GameSettingsRow,
  type GameSettingsTree,
  gameSettingsBehind,
  gameSettingsChild,
  gameSettingsHandle,
  gameSettingsNodeShown,
  gameSettingsPermissions,
  gameSettingsRows,
  gameSettingsTree,
} from '@libs/game-menu-client-ts/game-settings';
import {
  type AppGrantKey,
  PERMISSION,
} from '@libs/permissions-shared-ts/permission-catalog';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { placeIn, stageShows } from '@pkgs/turn-game-client-ts/screen-places';
import fc from 'fast-check';

const PERMISSIONS: readonly AppGrantKey[] = [
  PERMISSION.puzzlesManage,
  PERMISSION.spacesSelectGame,
];

function rowOf(
  key: string,
  nested: fc.Arbitrary<readonly GameSettingsRow[] | undefined>
): fc.Arbitrary<GameSettingsRow> {
  return fc
    .record({
      permission: fc.option(fc.constantFrom(...PERMISSIONS), {
        nil: undefined,
      }),
      rows: nested,
    })
    .map(
      (given): GameSettingsRow => ({
        key,
        title: () => key,
        permission: given.permission,
        opens: { kind: 'group', rows: given.rows ?? [] },
      })
    );
}

function rowsLevel(
  nested: fc.Arbitrary<readonly GameSettingsRow[] | undefined>
): fc.Arbitrary<readonly GameSettingsRow[]> {
  return fc
    .uniqueArray(fc.constantFrom('a', 'b', 'c', 'd'), { maxLength: 3 })
    .chain((keys) => fc.tuple(...keys.map((key) => rowOf(key, nested))));
}

/** Rows nested `depth` groups deep; each level wraps the one below it. */
function rowsOf(depth: number): fc.Arbitrary<readonly GameSettingsRow[]> {
  let rows = rowsLevel(fc.constant(undefined));
  for (let level = 0; level < depth; level += 1)
    rows = rowsLevel(fc.option(rows, { nil: undefined }));
  return rows;
}

const rows = rowsOf(3);
const settings = rows.map(
  (declared): GameSettings => ({ caption: () => 'Laps', rows: declared })
);
const granted = fc.subarray([...PERMISSIONS]);

function expectWayInShown(
  tree: GameSettingsTree,
  shown: GameSettingsNode,
  can: (permission: AppGrantKey) => boolean
): void {
  let at = shown;
  for (let hops = 0; at.parent !== null && hops < tree.nodes.size; hops += 1) {
    const parent = tree.nodes.get(at.parent.screen);
    if (parent === undefined) throw new Error('a parent is missing');
    const row = at.row;
    if (row === null) throw new Error('a screen below the root has a row');
    expect(gameSettingsRows(parent, can)).toContain(row);
    at = parent;
  }
}

function expectBackToRoot(tree: GameSettingsTree, node: GameSettingsNode) {
  let at: GameSettingsPlace | null = node.place;
  let steps = 0;
  for (let hop = 0; at !== null && hop <= tree.nodes.size; hop += 1) {
    const behind: GameSettingsPlace | null = gameSettingsBehind(tree, at);
    if (behind !== null)
      expect(at.screen.startsWith(`${behind.screen}/`)).toBe(true);
    at = behind;
    steps += 1;
  }
  expect(at).toBeNull();
  expect(steps).toBe(node.place.screen.split('/').length);
}

function checkBackToRoot(declared: GameSettings): void {
  const tree = gameSettingsTree(declared);
  expect(placeIn(tree.places, 'open', null)).toEqual({
    screen: GAME_SETTINGS_ROOT,
  });
  for (const node of tree.nodes.values()) {
    expect(stageShows(tree.places, 'open', node.place)).toBe(true);
    expectBackToRoot(tree, node);
  }
}

function checkHiddenRows(
  declared: GameSettings,
  allowed: readonly AppGrantKey[]
): void {
  const tree = gameSettingsTree(declared);
  const can = (permission: AppGrantKey) => allowed.includes(permission);
  for (const node of tree.nodes.values()) {
    const shown = gameSettingsNodeShown(tree, node.place, can);
    expect(
      node.place.screen === shown.place.screen ||
        node.place.screen.startsWith(`${shown.place.screen}/`)
    ).toBe(true);
    expectWayInShown(tree, shown, can);
    for (const row of gameSettingsRows(node, can))
      expect(row.permission === undefined || can(row.permission)).toBe(true);
  }
}

function checkNothingHidden(declared: GameSettings): void {
  const tree = gameSettingsTree(declared);
  for (const node of tree.nodes.values())
    expect(gameSettingsNodeShown(tree, node.place, () => true)).toBe(node);
}

describe("a game's settings places", () => {
  test('every screen of the tree is a place, and Back walks up to the root', () => {
    assertProperty(
      'game settings: back reaches the root from every screen',
      fc.property(settings, checkBackToRoot)
    );
  });

  test('a row hidden by a permission is offered nowhere and opens nothing', () => {
    assertProperty(
      'game settings: a hidden row is never a way in',
      fc.property(settings, granted, checkHiddenRows)
    );
  });

  test('with every permission granted, each screen shows itself', () => {
    assertProperty(
      'game settings: nothing hidden, nothing redirected',
      fc.property(settings, checkNothingHidden)
    );
  });
});

const LAPS: GameSettings = {
  caption: () => 'Preferences and developer tools',
  rows: [
    {
      key: 'developer',
      title: () => 'Developer',
      opens: {
        kind: 'group',
        rows: [
          {
            key: 'laps',
            title: () => 'Load laps',
            permission: PERMISSION.puzzlesManage,
            opens: { kind: 'group', rows: [] },
          },
        ],
      },
    },
  ],
};

const lapsTree = gameSettingsTree(LAPS);
const lapsRoot: GameSettingsPlace = { screen: GAME_SETTINGS_ROOT };
const lapsDeveloper = gameSettingsChild(lapsRoot, 'developer');
const lapsRow = gameSettingsChild(lapsDeveloper, 'laps');

function expectLapsPlaces(): void {
  expect([...lapsTree.nodes.keys()]).toEqual([
    'settings',
    'settings/developer',
    'settings/developer/laps',
  ]);
  expect(lapsTree.nodes.get(lapsRow.screen)?.opens.rows).toEqual([]);
  expect(gameSettingsBehind(lapsTree, lapsRow)).toEqual(lapsDeveloper);
  expect(gameSettingsBehind(lapsTree, lapsDeveloper)).toEqual(lapsRoot);
  expect(gameSettingsBehind(lapsTree, lapsRoot)).toBeNull();
}

function expectLapsHandles(): void {
  expect(gameSettingsHandle('race', lapsRoot, 'developer')).toBe(
    'race-settings-developer'
  );
  expect(gameSettingsHandle('race', lapsDeveloper, 'laps')).toBe(
    'race-developer-laps'
  );
}

function expectDeniedPermission(): void {
  const group = lapsTree.nodes.get(lapsDeveloper.screen);
  if (group === undefined) throw new Error('the developer group is missing');
  expect(gameSettingsPermissions(lapsTree)).toEqual([PERMISSION.puzzlesManage]);
  expect(gameSettingsRows(group, () => true).map((row) => row.key)).toEqual([
    'laps',
  ]);
  expect(gameSettingsRows(group, () => false)).toEqual([]);
  expect(gameSettingsNodeShown(lapsTree, lapsRow, () => false).place).toEqual(
    lapsDeveloper
  );
  expect(gameSettingsNodeShown(lapsTree, lapsRow, () => true).place).toEqual(
    lapsRow
  );
}

function expectSettingsChecked(): void {
  expect(() => assertGameSettings('race', LAPS)).not.toThrow();
  expect(() => assertGameSettings('race', { ...LAPS, rows: [] })).toThrow(
    'race: settings declares no rows'
  );
  const [first] = LAPS.rows;
  if (first === undefined) throw new Error('LAPS has a row');
  expect(() =>
    assertGameSettings('race', { ...LAPS, rows: [first, first] })
  ).toThrow('race: settings row "settings/developer" is declared twice');
  expect(() =>
    assertGameSettings('race', {
      ...LAPS,
      rows: [{ ...first, key: 'Developer Tools' }],
    })
  ).toThrow('needs a lowercase slug for its key');
  expect(() =>
    assertGameSettings('race', {
      ...LAPS,
      rows: [
        {
          key: 'laps',
          title: () => 'Laps',
          opens: { kind: 'group', rows: [] },
        },
        {
          key: 'settings',
          title: () => 'More',
          opens: {
            kind: 'group',
            rows: [
              {
                key: 'laps',
                title: () => 'Laps',
                opens: { kind: 'group', rows: [] },
              },
            ],
          },
        },
      ],
    })
  ).toThrow('shares its control "race-settings-laps" with another row');
}

function expectScreenRefused(): void {
  expect(() =>
    assertGameSettings('race', {
      ...LAPS,
      ...{ Screen: () => null },
    })
  ).toThrow('race: settings.Screen is not part of the contract');
}

describe("a game's settings, declared as data", () => {
  test(
    'one hub place per group, one place per template screen',
    expectLapsPlaces
  );
  test('a row is pressed by <game>-<group>-<row>', expectLapsHandles);
  test(
    'a denied permission hides its row and what the row opened',
    expectDeniedPermission
  );
  test('settings are checked when the game is defined', expectSettingsChecked);
  test(
    'a settings Screen is refused: settings are data only',
    expectScreenRefused
  );
});
