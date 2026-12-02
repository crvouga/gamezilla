import {
  CELLS,
  FLEET_CELL_COUNT,
  SHIP_IDS,
  type ShipId,
} from '@libs/battleship-shared-ts/battleship-board';
import { present } from '@pkgs/assert-root-shared-ts/present';

export type BattleshipMark = 'open' | 'ship' | 'miss' | 'hit' | 'sunk';

export type BattleshipCellShown = {
  readonly mark: BattleshipMark;
  readonly ship: ShipId | null;
  readonly label: string;
  readonly glyph: string;
  readonly enabled: boolean;
};

export type BattleshipBoardShown = Readonly<
  Record<string, BattleshipCellShown>
>;

const MARKS: Readonly<Record<string, BattleshipMark>> = {
  open: 'open',
  occupied: 'ship',
  quiet: 'miss',
  alert: 'hit',
  critical: 'sunk',
};

const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

function unescape(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e] ?? e);
}

function attributes(tag: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const match of tag.matchAll(/([a-z-]+)="([^"]*)"/g))
    found.set(
      present(match[1], 'match[1]'),
      unescape(present(match[2], 'match[2]'))
    );
  return found;
}

function namedShip(label: string): ShipId | null {
  const words = label.toLowerCase();
  return (
    SHIP_IDS.find((ship) => new RegExp(`\\b${ship}\\b`).test(words)) ?? null
  );
}

export function boardShownIn(
  html: string,
  prefix: string
): BattleshipBoardShown {
  const board: Record<string, BattleshipCellShown> = {};
  for (const match of html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
    const attrs = attributes(present(match[1], 'match[1]'));
    const testId = attrs.get('data-testid') ?? '';
    if (!testId.startsWith(prefix)) continue;
    const cell = testId.slice(prefix.length);
    if (!CELLS.includes(cell)) continue;
    const label = attrs.get('aria-label') ?? '';
    board[cell] = {
      mark: MARKS[attrs.get('data-tone') ?? ''] ?? 'open',
      ship: namedShip(label),
      label,
      glyph: unescape(
        present(match[2], 'match[2]').replace(/<[^>]*>/g, '')
      ).trim(),
      enabled: attrs.get('aria-disabled') === 'false',
    };
  }
  return board;
}

export type BattleshipBoardsShown = {
  readonly own: BattleshipBoardShown;
  readonly target: BattleshipBoardShown;
};

export function boardsShownIn(
  html: string,
  board: string
): BattleshipBoardsShown {
  return {
    own: boardShownIn(html, `${board}-own-`),
    target: boardShownIn(html, `${board}-target-`),
  };
}

export function fleetShown(
  own: BattleshipBoardShown
): ReadonlyMap<ShipId, readonly string[]> {
  const fleet = new Map<ShipId, string[]>();
  for (const cell of CELLS) {
    const shown = own[cell];
    if (shown === undefined || shown.ship === null || shown.mark === 'open')
      continue;
    fleet.set(shown.ship, [...(fleet.get(shown.ship) ?? []), cell]);
  }
  return fleet;
}

export function wholeFleetShown(own: BattleshipBoardShown): boolean {
  const fleet = fleetShown(own);
  return (
    fleet.size === SHIP_IDS.length &&
    [...fleet.values()].flat().length === FLEET_CELL_COUNT
  );
}

function placement(ship: ShipId, cells: readonly string[]): string {
  const [bow, next] = cells;
  const across = next === undefined || next.slice(1) === bow?.slice(1);
  return `${ship}@${bow ?? ''}${across ? 'h' : 'v'}`;
}

export function fleetSeenBeyondShots(input: {
  readonly viewerHtml: string;
  readonly viewer: BattleshipBoardsShown;
  readonly rivalOwn: BattleshipBoardShown;
}): number {
  const { target } = input.viewer;
  const drawn = CELLS.filter((cell) => {
    const shown = target[cell];
    if (shown === undefined || shown.mark === 'hit' || shown.mark === 'sunk')
      return false;
    return shown.mark === 'ship' || shown.ship !== null;
  }).length;
  const own = new Set(
    [...fleetShown(input.viewer.own)].map(([ship, cells]) =>
      placement(ship, cells)
    )
  );
  const spelled = [...fleetShown(input.rivalOwn)].filter(([ship, cells]) => {
    const sunk = cells.every((cell) => target[cell]?.mark === 'sunk');
    const spelling = placement(ship, cells);
    return !sunk && !own.has(spelling) && input.viewerHtml.includes(spelling);
  }).length;
  return drawn + spelled;
}
