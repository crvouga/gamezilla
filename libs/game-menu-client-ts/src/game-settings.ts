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

const MAX_SETTINGS_SCREENS = 10_000;

function childNodes(node: GameSettingsNode): readonly GameSettingsNode[] {
  return node.opens.rows.map((row) => ({
    place: gameSettingsChild(node.place, row.key),
    parent: node.place,
    row,
    opens: row.opens,
  }));
}

/** Depth-first, in declaration order, over at most MAX_SETTINGS_SCREENS nodes; false when the limit stops it first. */
function walkSettings<Node>(
  roots: readonly Node[],
  children: (node: Node) => readonly Node[],
  visit: (node: Node) => void
): boolean {
  const pending = [...roots].reverse();
  for (
    let visited = 0;
    visited < MAX_SETTINGS_SCREENS && pending.length > 0;
    visited += 1
  ) {
    const next = pending.pop();
    if (next !== undefined) {
      visit(next);
      pending.push(...[...children(next)].reverse());
    }
  }
  return pending.length === 0;
}

function collect(
  node: GameSettingsNode,
  nodes: Map<string, GameSettingsNode>
): void {
  const complete = walkSettings([node], childNodes, (visited) => {
    nodes.set(visited.place.screen, visited);
  });
  if (!complete)
    throw new RangeError(
      `game settings declare more than ${String(MAX_SETTINGS_SCREENS)} screens`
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
    isPlace: (value): value is GameSettingsPlace =>
      typeof value === 'object' &&
      value !== null &&
      'screen' in value &&
      typeof value.screen === 'string' &&
      nodes.has(value.screen),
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

function gameSettingsChain(
  tree: GameSettingsTree,
  place: GameSettingsPlace
): GameSettingsNode[] {
  const chain: GameSettingsNode[] = [];
  let at = tree.nodes.get(place.screen) ?? tree.root;
  // A chain of parents never has more nodes than the tree, so the bound is exact.
  for (let hops = 0; at.parent !== null && hops < tree.nodes.size; hops += 1) {
    chain.unshift(at);
    at = tree.nodes.get(at.parent.screen) ?? tree.root;
  }
  return chain;
}

export function gameSettingsNodeShown(
  tree: GameSettingsTree,
  place: GameSettingsPlace,
  can: (permission: AppGrantKey) => boolean
): GameSettingsNode {
  const chain = gameSettingsChain(tree, place);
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

/** A settings row being checked, with the rows declared before it in its group. */
type RowCheck = {
  readonly group: GameSettingsPlace;
  readonly row: GameSettingsRow;
  readonly earlier: readonly GameSettingsRow[];
};

function rowChecks(
  group: GameSettingsPlace,
  rows: readonly GameSettingsRow[]
): readonly RowCheck[] {
  return rows.map((row, index) => ({
    group,
    row,
    earlier: rows.slice(0, index),
  }));
}

function checkRow(gameId: string, check: RowCheck, handles: Set<string>): void {
  const { group, row, earlier } = check;
  const where = `${gameId}: settings row "${group.screen}/${row.key}"`;
  if (!KEY.test(row.key))
    throw new Error(`${where} needs a lowercase slug for its key`);
  if (earlier.some((other) => other.key === row.key))
    throw new Error(`${where} is declared twice`);
  const handle = gameSettingsHandle(gameId, group, row.key);
  if (handles.has(handle))
    throw new Error(
      `${where} shares its control "${handle}" with another row: rename one`
    );
  handles.add(handle);
  if (typeof row.title !== 'function')
    throw new Error(`${where} needs a title`);
}

function opened(check: RowCheck): readonly RowCheck[] {
  return rowChecks(
    gameSettingsChild(check.group, check.row.key),
    check.row.opens.rows
  );
}

function assertRows(gameId: string, rows: readonly GameSettingsRow[]): void {
  const handles = new Set<string>();
  const complete = walkSettings(
    rowChecks({ screen: GAME_SETTINGS_ROOT }, rows),
    opened,
    (check) => {
      checkRow(gameId, check, handles);
    }
  );
  if (!complete)
    throw new RangeError(
      `${gameId}: settings declare more than ${String(MAX_SETTINGS_SCREENS)} screens`
    );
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
  assertRows(gameId, settings.rows);
}
