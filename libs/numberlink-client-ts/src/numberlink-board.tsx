import { connectedPairs } from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  NumberlinkDefinition,
  NumberlinkPath,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import {
  PathGridBoard,
  type PathGridBoardProps,
  type PathGridLine,
} from '@pkgs/game-board-ui-client-ts/path-grid-board';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { createLayout } from './numberlink-layout';

type NumberlinkBoardProps = Pick<
  PathGridBoardProps,
  | 'editing'
  | 'disabled'
  | 'selectedCell'
  | 'rejected'
  | 'onActivate'
  | 'onNavigate'
  | 'traceFocus'
  | 'onCellKey'
  | 'onTraceStart'
  | 'onTraceMove'
  | 'onTraceEnd'
  | 'onTraceCancel'
> & {
  readonly definition: NumberlinkDefinition;
  readonly state: NumberlinkState;
  readonly drawingPair?: string | undefined;
  readonly severed?: readonly NumberlinkPath[] | undefined;
};

function sameMembers(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  return a.size === b.size && [...a].every((id) => b.has(id));
}

type CellOwner = {
  readonly pair: NumberlinkDefinition['pairs'][number];
  readonly endpoint: boolean;
};

function createCellLabels(
  props: NumberlinkBoardProps,
  connected: () => ReadonlySet<string>
) {
  const { t } = useLingui();
  const owners = createMemo(() => {
    const width = props.definition.width;
    const byId = new Map(props.definition.pairs.map((pair) => [pair.id, pair]));
    const result = new Map<number, CellOwner>();
    for (const path of props.state.paths) {
      const pair = byId.get(path.pairId);
      if (pair === undefined) continue;
      for (const cell of path.cells)
        result.set(cell.y * width + cell.x, { pair, endpoint: false });
    }
    for (const pair of props.definition.pairs)
      for (const end of pair.endpoints)
        result.set(end.y * width + end.x, { pair, endpoint: true });
    return result;
  });
  const labels = createMemo(() =>
    Array.from(
      { length: props.definition.width * props.definition.height },
      (_, index) => {
        const coordinate = `${String.fromCharCode(65 + (index % props.definition.width))}${Math.floor(index / props.definition.width) + 1}`;
        const owner = createMemo(() => owners().get(index), {
          equals: (a, b) => a?.pair === b?.pair && a?.endpoint === b?.endpoint,
        });
        const joined = createMemo(() => {
          const item = owner();
          return item !== undefined && connected().has(item.pair.id);
        });
        return createMemo(() => {
          const item = owner();
          if (!item) return t`${coordinate}: empty`;
          const pair = item.pair;
          const status = joined() ? t`connected` : t`unfinished`;
          return item.endpoint
            ? t`${coordinate}: endpoint ${pair.label}, ${status}`
            : t`${coordinate}: path ${pair.label}, ${status}`;
        });
      }
    )
  );
  return (index: number): string => {
    const label = labels()[index];
    if (!label) throw new RangeError('Cell lies outside the board');
    return label();
  };
}

function createLines(
  props: NumberlinkBoardProps,
  connected: () => ReadonlySet<string>
) {
  const pairStyles = createMemo(
    () =>
      new Map(
        props.definition.pairs.map((pair, index) => [
          pair.id,
          { tone: pair.color, stitch: index % 6 },
        ])
      )
  );
  const ghostLines = createMemo(() =>
    (props.severed ?? []).map((path) => {
      const style = pairStyles().get(path.pairId);
      if (!style) throw new Error('A severed path must name an endpoint pair');
      return {
        id: `${path.pairId}-severed`,
        ...style,
        connected: false,
        ghost: true,
        cells: path.cells.map(
          (cell) => cell.y * props.definition.width + cell.x
        ),
      };
    })
  );
  const cache = createMemo(() => {
    const initialStyles = pairStyles();
    const width = props.definition.width;
    const paths = new WeakMap<NumberlinkPath, PathGridLine>();
    return (path: NumberlinkPath): PathGridLine => {
      const joined = connected().has(path.pairId);
      const active = path.pairId === props.drawingPair;
      const previous = paths.get(path);
      if (previous?.connected === joined && previous.provisional === active)
        return previous;
      const style = initialStyles.get(path.pairId);
      if (!style)
        throw new Error('A validated path must name an endpoint pair');
      const line = {
        id: path.pairId,
        ...style,
        connected: joined,
        provisional: active,
        cells:
          previous?.cells ?? path.cells.map((cell) => cell.y * width + cell.x),
      };
      paths.set(path, line);
      return line;
    };
  });
  return createMemo(() => [...ghostLines(), ...props.state.paths.map(cache())]);
}

export function NumberlinkBoard(props: NumberlinkBoardProps): JSX.Element {
  const { t } = useLingui();
  const connected = createMemo(
    () => new Set(connectedPairs(props.definition, props.state)),
    { equals: sameMembers }
  );
  const tracing = createMemo(() => props.drawingPair);
  const endpoints = createMemo(() =>
    props.definition.pairs.flatMap((pair) =>
      pair.endpoints.map((cell) => ({
        cell: cell.y * props.definition.width + cell.x,
        label: pair.label,
        tracing: tracing() === pair.id,
        tone: pair.color,
        connected: connected().has(pair.id),
      }))
    )
  );
  const lines = createLines(props, connected);
  const layout = createLayout(
    () => props.definition,
    createCellLabels(props, connected)
  );
  return (
    <PathGridBoard
      editing={props.editing}
      columns={props.definition.width}
      rows={props.definition.height}
      label={t`Numberlink board`}
      navigationHint={
        props.editing
          ? t`Pinch or hold still and release to zoom. Drag with two fingers to pan. Scroll while focused or use + and − to zoom, or 0 to fit.`
          : t`Drag to trace. Tap a number to clear its pipe. Delete clears the focused pipe. Pinch, hold and release, or double-tap empty space to zoom. Drag with two fingers to pan. Scroll while focused or use + and − to zoom, or 0 to fit.`
      }
      testId="numberlink-board"
      endpoints={endpoints()}
      lines={lines()}
      cellLabel={layout.cellLabel}
      terrain={layout.terrain()}
      traceFocus={props.traceFocus}
      disabled={props.disabled}
      selectedCell={props.selectedCell}
      rejected={props.rejected}
      onActivate={props.onActivate}
      onNavigate={props.onNavigate}
      onCellKey={props.onCellKey}
      onTraceStart={props.onTraceStart}
      onTraceMove={props.onTraceMove}
      onTraceEnd={props.onTraceEnd}
      onTraceCancel={props.onTraceCancel}
    />
  );
}
