import {
  PATH_ART,
  pathColor,
} from '@pkgs/game-ui-client-ts/game-tile/board-art';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import type { PathGridBoardProps as Board } from '../path-grid-pointer';
import { center } from './geometry';
import styles from './path-grid-board.module.css';

function wall(board: Board, [a, b]: readonly [number, number]): string {
  const start = center(board, a),
    end = center(board, b);
  const x = (start.x + end.x) / 2,
    y = (start.y + end.y) / 2;
  const length = board.terrain?.hex ? 0.29 : 0.46;
  const dx = (end.y - start.y) * length,
    dy = (start.x - end.x) * length;
  return `M${x - dx} ${y - dy}L${x + dx} ${y + dy}`;
}

function bridgeTracks(board: Board, cell: number) {
  const at = center(board, cell);
  return board.lines.flatMap((line) => {
    const index = line.cells.indexOf(cell);
    const prev = line.cells[index - 1];
    if (line.ghost || prev === undefined) return [];
    const p = center(board, prev);
    const dx = (p.x - at.x) * 0.44,
      dy = (p.y - at.y) * 0.44;
    const through = index < line.cells.length - 1;
    return [
      {
        tone: line.tone,
        d: `M${dx} ${dy}L${through ? -dx : 0} ${through ? -dy : 0}`,
      },
    ];
  });
}

function translate(board: Board, cell: number): string {
  const p = center(board, cell);
  return `translate(${p.x} ${p.y})`;
}

export function TerrainMarks(props: { board: Board }): JSX.Element {
  return (
    <>
      <For each={props.board.terrain?.walls}>
        {(link) => <path class={styles['wall']} d={wall(props.board, link)} />}
      </For>
      <For each={Array.from(props.board.terrain?.bridges ?? [])}>
        {(cell) => (
          <g data-bridge={cell} transform={translate(props.board, cell)}>
            <circle r="39" class={styles['crossing']} />
            <path
              class={styles['lanes']}
              d={
                props.board.terrain?.hex
                  ? 'M-40 0H40M-20 -34.64L20 34.64M20 -34.64L-20 34.64'
                  : 'M-40 0H40M0 -40V40'
              }
            />
            <For each={bridgeTracks(props.board, cell)}>
              {(route) => (
                <>
                  <path
                    d={route.d}
                    stroke="var(--path-canvas)"
                    stroke-width={PATH_ART.width + 12}
                  />
                  <path
                    d={route.d}
                    stroke={pathColor(route.tone)}
                    stroke-width={PATH_ART.width}
                  />
                </>
              )}
            </For>
          </g>
        )}
      </For>
    </>
  );
}

export function PortalMark(props: { board: Board; cell: number }): JSX.Element {
  const ink = () => {
    const path = props.board.lines.find(
      (line) => !line.ghost && line.cells.includes(props.cell)
    );
    return path ? pathColor(path.tone) : undefined;
  };
  const number = () =>
    props.board.terrain?.portals.findIndex((link) =>
      link.includes(props.cell)
    ) ?? -1;
  return (
    <Show when={number() >= 0}>
      <span
        aria-hidden="true"
        class={styles['portal']}
        data-portal={number()}
        style={{ '--portal-ink': ink() }}
      >
        {portalName(number())}
      </span>
    </Show>
  );
}
function portalName(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : `P${index + 1}`;
}
