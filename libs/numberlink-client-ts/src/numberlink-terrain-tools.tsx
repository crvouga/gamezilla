import {
  reserved,
  terrainIssues,
  touching,
} from '@libs/numberlink-shared-ts/numberlink-terrain';
import {
  type Cell,
  type NumberlinkDefinition,
  sameCell,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { Select } from '@pkgs/ui-root-client-ts/select';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';

type Tool = 'new' | 'pair' | 'hole' | 'wall' | 'bridge' | 'portal' | 'erase';
type Change = (next: NumberlinkDefinition | null, refusal: string) => boolean;
function erase(board: NumberlinkDefinition, cell: Cell): NumberlinkDefinition {
  const other = (c: Cell) => !sameCell(c, cell);
  return {
    ...board,
    holes: board.holes?.filter(other),
    bridges: board.bridges?.filter(other),
    walls: board.walls?.filter((link) => link.every(other)),
    portals: board.portals?.filter((link) => link.every(other)),
  };
}

function feature(
  board: NumberlinkDefinition,
  tool: Tool,
  cell: Cell,
  start: Cell | undefined
): NumberlinkDefinition | null {
  if (tool === 'erase') return erase(board, cell);
  if (tool === 'hole')
    return { ...board, holes: [...(board.holes ?? []), cell] };
  if (tool === 'bridge')
    return { ...board, bridges: [...(board.bridges ?? []), cell] };
  if (!start) return null;
  if (tool === 'portal')
    return { ...board, portals: [...(board.portals ?? []), [start, cell]] };
  return toggleWall(board, start, cell);
}

function toggleWall(
  board: NumberlinkDefinition,
  start: Cell,
  cell: Cell
): NumberlinkDefinition | null {
  if (!touching(board, start, cell)) return null;
  const walls = board.walls ?? [];
  const remaining = walls.filter(
    (link) =>
      !link.some((c) => sameCell(c, start)) ||
      !link.some((c) => sameCell(c, cell))
  );
  return {
    ...board,
    walls:
      remaining.length === walls.length ? [...walls, [start, cell]] : remaining,
  };
}

function shapeControl(
  board: () => NumberlinkDefinition | null,
  change: Change,
  reset: () => void
) {
  const { t } = useLingui();
  const shape = (value: string) => {
    const current = board();
    if (!current) return;
    const next = { ...current, hex: value === 'hex' };
    reset();
    change(
      terrainIssues(next).length ? null : next,
      t`Remove diagonal walls before switching grids.`
    );
  };
  return shape;
}

function checked(next: NumberlinkDefinition | null) {
  return next && terrainIssues(next).length === 0 ? next : null;
}

function taken(board: NumberlinkDefinition, cell: Cell) {
  return (
    reserved(board, cell) ||
    board.pairs.some((pair) => pair.endpoints.some((c) => sameCell(c, cell)))
  );
}

function invalidPair(tool: Tool, board: NumberlinkDefinition, cell: Cell) {
  return ['new', 'portal'].includes(tool) && taken(board, cell);
}
function needsAnchor(tool: Tool, first: number | undefined) {
  return first === undefined && ['new', 'wall', 'portal'].includes(tool);
}
function createToolSelection(board: () => NumberlinkDefinition | null) {
  const [tool, setTool] = createSignal<Tool>('pair');
  const [anchor, setAnchor] = createSignal<{
    board: NumberlinkDefinition;
    index: number;
  } | null>(null);
  const pending = () => {
    const first = anchor();
    return first?.board === board() ? first.index : undefined;
  };
  const select = (value: Tool) => {
    setAnchor(null);
    setTool(value);
  };
  return { tool, pending, select, setAnchor };
}
export function createTerrainTools(
  board: () => NumberlinkDefinition | null,
  change: Change,
  placePair: (index: number) => void,
  add: (first: Cell, second: Cell) => void
) {
  const { t } = useLingui();
  const { tool, pending, select, setAnchor } = createToolSelection(board);
  const shape = shapeControl(board, change, () => setAnchor(null));
  const place = (index: number) => {
    const current = board();
    if (!current) return;
    if (tool() === 'pair') {
      placePair(index);
      return;
    }
    const cell = (i: number) => ({
      x: i % current.width,
      y: Math.floor(i / current.width),
    });
    const first = pending();
    if (invalidPair(tool(), current, cell(index))) {
      change(null, t`Choose a free tile.`);
      return;
    }
    if (needsAnchor(tool(), first)) {
      setAnchor({ board: current, index });
      return;
    }
    setAnchor(null);
    if (first === index) return;
    if (first !== undefined && tool() === 'new') {
      add(cell(first), cell(index));
      select('pair');
      return;
    }
    const next = feature(
      current,
      tool(),
      cell(index),
      first === undefined ? undefined : cell(first)
    );
    change(
      checked(next),
      tool() === 'wall'
        ? t`Choose two neighboring playable cells.`
        : t`Choose an empty cell away from endpoints and other features.`
    );
  };
  return { tool, pending, select, shape, place };
}

function toolHint(props: {
  controls: ReturnType<typeof createTerrainTools>;
  board: NumberlinkDefinition;
}) {
  const { t } = useLingui();
  const pairedHint = (tool: Tool) => {
    const first = props.controls.pending() === undefined;
    if (tool === 'new')
      return first
        ? t`Choose two free tiles for the new pair.`
        : t`Choose its partner or tap again to cancel.`;
    if (tool === 'portal')
      return first
        ? t`Choose the first portal.`
        : t`Choose its exit or tap the first portal to cancel.`;
    return first
      ? t`Tap two neighbors to add or remove their wall.`
      : t`Choose a neighbor or tap the same cell to cancel.`;
  };
  const hint = () => {
    const tool = props.controls.tool();
    if (tool === 'new' || tool === 'portal' || tool === 'wall')
      return pairedHint(tool);
    if (tool === 'hole')
      return t`Tap empty cells to cut them out of the board.`;
    if (tool === 'bridge')
      return props.board.hex
        ? t`Cross each bridge with three straight paths.`
        : t`Cross each bridge with two straight paths.`;
    if (tool === 'erase')
      return t`Tap a number to remove its pair, or a tile to erase its features and adjoining walls.`;
    return t`Drag a number or tap it, then tap a free tile to move it.`;
  };
  return hint;
}
export function TerrainTools(props: {
  controls: ReturnType<typeof createTerrainTools>;
  board: NumberlinkDefinition;
  disabled: boolean;
}): JSX.Element {
  const { t } = useLingui();
  const hint = toolHint(props);
  return (
    <>
      <SegmentedControl
        aria-label={t`Cell shape`}
        segments={[
          { key: 'square' as const, label: t`Squares` },
          { key: 'hex' as const, label: t`Hexagons` },
        ]}
        selected={props.board.hex ? 'hex' : 'square'}
        disabled={props.disabled}
        onSelect={props.controls.shape}
      />
      <Select
        label={t`Board tool`}
        options={[
          { value: 'pair', label: t`Endpoints` },
          { value: 'new', label: t`New pair` },
          { value: 'hole', label: t`Cutout` },
          { value: 'bridge', label: t`Bridge` },
          { value: 'portal', label: t`Portal pair` },
          { value: 'wall', label: t`Wall` },
          { value: 'erase', label: t`Erase features` },
        ]}
        value={props.controls.tool()}
        disabled={props.disabled}
        onValueChange={props.controls.select}
      />
      <Show when={hint()}>
        {(message) => <Notice tone="info">{message()}</Notice>}
      </Show>
    </>
  );
}
