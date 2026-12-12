import type {
  Cell,
  CellLink,
  NumberlinkDefinition,
} from '@libs/numberlink-shared-ts/numberlink-types';
import type { PathTerrain } from '@pkgs/game-board-ui-client-ts/path-grid-board/geometry';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createMemo } from 'solid-js';

function layout(board: NumberlinkDefinition): PathTerrain | undefined {
  if (
    !board.hex &&
    !board.holes?.length &&
    !board.bridges?.length &&
    !board.walls?.length &&
    !board.portals?.length
  )
    return undefined;
  const index = (c: Cell) => c.y * board.width + c.x;
  const pair = ([a, b]: CellLink) => [index(a), index(b)] as const;
  return {
    hex: board.hex === true,
    holes: new Set(board.holes?.map(index)),
    bridges: new Set(board.bridges?.map(index)),
    portals: board.portals?.map(pair) ?? [],
    walls: board.walls?.map(pair) ?? [],
  };
}

export function createLayout(
  board: () => NumberlinkDefinition,
  label: (index: number) => string
) {
  const { t } = useLingui();
  const terrain = createMemo(() => layout(board()));
  const coordinate = (index: number) =>
    `${String.fromCharCode(65 + (index % board().width))}${Math.floor(index / board().width) + 1}`;
  const links = (index: number, edges: PathTerrain['walls']) =>
    edges.flatMap(([a, b]) =>
      index === a ? [coordinate(b)] : index === b ? [coordinate(a)] : []
    );
  const cellLabel = (index: number) => {
    const shape = terrain();
    if (!shape) return label(index);
    const cell = coordinate(index);
    if (shape.holes.has(index)) return t`${cell}: cutout`;
    const features = [label(index)];
    if (shape.bridges.has(index)) features.push(t`Bridge, cross straight`);
    for (const target of links(index, shape.portals))
      features.push(t`Portal to ${target}`);
    for (const target of links(index, shape.walls))
      features.push(t`Wall toward ${target}`);
    return features.join('. ');
  };
  return { terrain, cellLabel };
}
