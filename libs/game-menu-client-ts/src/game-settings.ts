import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import {
  defineScreenPlaces,
  placeBehind,
  type ScreenPlaces,
} from '@pkgs/turn-game-client-ts/screen-places';
import type { JSX } from '@solidjs/web';

export type GameSettingsTarget = {
  readonly kind: 'group';
  readonly subtitle?: (() => JSX.Element) | undefined;
  readonly rows: readonly GameSettingsRow[];
};

export type GameSettingsRow = {
  readonly key: string;
  readonly title: () => JSX.Element;
  readonly caption?: (() => JSX.Element) | undefined;
  readonly permission?: AppGrantKey | undefined;
  readonly opens: GameSettingsTarget;
};

export type GameSettings = {
  readonly caption: () => JSX.Element;
  readonly subtitle?: (() => JSX.Element) | undefined;
  readonly rows: readonly GameSettingsRow[];
};

export const GAME_SETTINGS_ROOT = 'settings';

const KEY = /^[a-z][a-z0-9-]{0,63}$/;

export type GameSettingsStage = 'open';

export type GameSettingsPlace = { readonly screen: string };

export type GameSettingsNode = {
  readonly place: GameSettingsPlace;
  readonly parent: GameSettingsPlace | null;
  readonly row: GameSettingsRow | null;
  readonly opens: GameSettingsTarget;
};

export type GameSettingsTree = {
  readonly root: GameSettingsNode;
  readonly nodes: ReadonlyMap<string, GameSettingsNode>;
  readonly places: ScreenPlaces<GameSettingsStage, GameSettingsPlace>;
};

export function gameSettingsChild(
  group: GameSettingsPlace,
  key: string
): GameSettingsPlace {
  return { screen: `${group.screen}/${key}` };
}

export function gameSettingsHandle(
  gameId: string,
  group: GameSettingsPlace,
  key: string
): string {
  return `${gameId}-${group.screen.split('/').at(-1) ?? ''}-${key}`;
}

function collect(
  node: GameSettingsNode,
  nodes: Map<string, GameSettingsNode>
): void {
  nodes.set(node.place.screen, node);
  for (const row of node.opens.rows)
    collect(
      {
        place: gameSettingsChild(node.place, row.key),
        parent: node.place,
        row,
        opens: row.opens,
      },
      nodes
    );
}

export function gameSettingsTree(settings: GameSettings): GameSettingsTree {
  const root: GameSettingsNode = {
    place: { screen: GAME_SETTINGS_ROOT },
    parent: null,
    row: null,
    opens: { kind: 'group', subtitle: settings.subtitle, rows: settings.rows },
  };
  const nodes = new Map<string, GameSettingsNode>();
  collect(root, nodes);
  const places = defineScreenPlaces<GameSettingsStage, GameSettingsPlace>({
    home: { open: root.place },
    screens: { open: [...nodes.keys()] },
    parent: (place) => nodes.get(place.screen)?.parent ?? null,
  });
  return { root, nodes, places };
}

function rowShown(
  row: GameSettingsRow,
  can: (permission: AppGrantKey) => boolean
): boolean {
  return row.permission === undefined || can(row.permission);
}

export function gameSettingsRows(
  node: GameSettingsNode,
  can: (permission: AppGrantKey) => boolean
): readonly GameSettingsRow[] {
  return node.opens.rows.filter((row) => rowShown(row, can));
}

export function gameSettingsNodeShown(
  tree: GameSettingsTree,
  place: GameSettingsPlace,
  can: (permission: AppGrantKey) => boolean
): GameSettingsNode {
  const chain: GameSettingsNode[] = [];
  let at = tree.nodes.get(place.screen) ?? tree.root;
  while (at.parent !== null) {
    chain.unshift(at);
    at = tree.nodes.get(at.parent.screen) ?? tree.root;
  }
  let shown = tree.root;
  for (const node of chain) {
    if (node.row !== null && !rowShown(node.row, can)) break;
    shown = node;
  }
  return shown;
}

export function gameSettingsBehind(
  tree: GameSettingsTree,
  place: GameSettingsPlace
): GameSettingsPlace | null {
  return placeBehind(tree.places, 'open', place);
}

export function gameSettingsPermissions(
  tree: GameSettingsTree
): readonly AppGrantKey[] {
  const seen = new Set<AppGrantKey>();
  for (const node of tree.nodes.values())
    if (node.row?.permission !== undefined) seen.add(node.row.permission);
  return [...seen];
}

function assertRows(
  gameId: string,
  group: GameSettingsPlace,
  rows: readonly GameSettingsRow[],
  handles: Set<string>
): void {
  const keys = new Set<string>();
  for (const row of rows) {
    const where = `${gameId}: settings row "${group.screen}/${row.key}"`;
    if (!KEY.test(row.key))
      throw new Error(`${where} needs a lowercase slug for its key`);
    if (keys.has(row.key)) throw new Error(`${where} is declared twice`);
    keys.add(row.key);
    const handle = gameSettingsHandle(gameId, group, row.key);
    if (handles.has(handle))
      throw new Error(
        `${where} shares its control "${handle}" with another row: rename one`
      );
    handles.add(handle);
    if (typeof row.title !== 'function')
      throw new Error(`${where} needs a title`);
    assertRows(
      gameId,
      gameSettingsChild(group, row.key),
      row.opens.rows,
      handles
    );
  }
}

export function assertGameSettings(
  gameId: string,
  settings: GameSettings
): void {
  if ('Screen' in settings)
    throw new Error(
      `${gameId}: settings.Screen is not part of the contract — declare settings.rows; the platform draws every settings screen`
    );
  if (typeof settings.caption !== 'function')
    throw new Error(`${gameId}: settings needs a caption for the game's menu`);
  if (settings.rows.length === 0)
    throw new Error(
      `${gameId}: settings declares no rows — leave settings out, or declare one`
    );
  assertRows(
    gameId,
    { screen: GAME_SETTINGS_ROOT },
    settings.rows,
    new Set<string>()
  );
}
